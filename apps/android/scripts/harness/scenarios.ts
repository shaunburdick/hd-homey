import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
    AndroidDriver,
    errorMessage,
    findNode,
    findNodeByDesc,
    findNodeByText,
} from './adb';
import type { UiNode, UiSnapshot } from './adb';
import {
    authorizeDevice,
    connectExternalBackend,
    fetchChannelPreferences,
    signIn,
    startLocalBackend,
} from './server';
import type { BackendContext, BackendFixture, ChannelPreference } from './server';
import {
    activateAppNode,
    replaceTextField,
    waitForAppNode,
} from './tv-input';

const SERVER_NAME = 'harness';
const ADD_SERVER_ERROR_PATTERN = /(cannot reach server|connection timed out|server responded but health check failed|failed to connect|unable to resolve host|network error|failed to connect)/i;
const PAIRING_ERROR_PATTERN = /(could not generate device code|failed to generate device code|failed to start pairing|cannot reach server|polling error|failed to connect|unable to resolve host|network error)/i;
const CHANNEL_LIST_ERROR_PATTERN = /(no server selected|no tuners available|failed to discover|failed to load channels|network error|server unreachable|failed to connect)/i;
const FAVORITE_DESC_PATTERN = /^(Add|Remove) (.+) (?:to|from) favorites$/;
const HIDE_DESC_PATTERN = /^(Hide|Unhide) /;
const OFFLINE_NOTICE_TEXT = 'Offline - showing cached channels';
const OFFLINE_RELOAD_TIMEOUT_MS = 45_000;
const PLAYBACK_FRAME_GAP_MS = 1_200;
const PLAYBACK_CONTROLS_HIDE_TIMEOUT_MS = 45_000;
const PLAYBACK_FAKE_TIMEOUT_MS = 20_000;
const PLAYBACK_REAL_TIMEOUT_MS = 75_000;
const API_POLL_MS = 500;
const API_WAIT_MS = 10_000;

export interface StepContext {
    dir: string;
    capture: (label?: string) => Promise<void>;
}

export interface StepRecorder {
    step(name: string, run: (context: StepContext) => Promise<void>): Promise<void>;
}

export interface ScenarioRunOptions {
    harness: StepRecorder;
    driver: AndroidDriver;
    component: string;
    runDir: string;
    packageName: string;
    serverMode: 'local' | 'external' | 'real-tuner';
    external?: { appUrl: string; username: string; password: string };
    realTunerAddress?: string;
    signedApkMode: boolean;
}

export interface ScenarioRunResult {
    primaryBackend: BackendContext | null;
    primaryServerLogs: string;
    skippedScenarios: string[];
}

interface ScenarioState {
    pairingCode: string;
    sessionCookie: string;
    favoriteChannelName: string;
}

interface ScenarioSession {
    driver: AndroidDriver;
    backend: BackendContext;
    component: string;
    step: (name: string, run: (context: StepContext) => Promise<void>) => Promise<void>;
    state: ScenarioState;
}

type NodePredicate = (nodes: UiNode[], snapshot: UiSnapshot) => UiNode | null;

function byText(text: string): NodePredicate {
    return (nodes) => findNodeByText(nodes, text);
}

function byDesc(desc: string): NodePredicate {
    return (nodes) => findNodeByDesc(nodes, desc);
}

function byTextOrDesc(value: string): NodePredicate {
    return (nodes) => findNodeByText(nodes, value) ?? findNodeByDesc(nodes, value);
}

const addServerButton = byTextOrDesc('Add Server');

function serverCardNode(nodes: UiNode[]): UiNode | null {
    return findNode(
        nodes,
        (node) => node.text === SERVER_NAME && !node.className.endsWith('EditText')
    );
}

function channelCardFavoriteNode(nodes: UiNode[], channelName: string): UiNode | null {
    return findNode(
        nodes,
        (node) => node.desc === `Add ${channelName} to favorites`
            || node.desc === `Remove ${channelName} from favorites`
    );
}

function waitForNode(
    driver: AndroidDriver,
    predicate: NodePredicate,
    description: string,
    timeoutMs = 15_000
): Promise<UiNode> {
    return waitForAppNode(driver, predicate, description, timeoutMs);
}

async function activate(
    driver: AndroidDriver,
    predicate: NodePredicate,
    description: string,
    timeoutMs = 15_000
): Promise<void> {
    await activateAppNode(driver, predicate, description, timeoutMs);
}

function sleep(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function findPlayerError(nodes: UiNode[]): UiNode | null {
    return findNode(nodes, (node) => {
        const text = node.text.trim();
        if (text === 'Retry') {
            return true;
        }
        if (/^(Playback error|Failed to load stream|Unable to load stream|Channel not found|No tuners available|No server configured|Invalid channel ID)/i.test(text)) {
            return true;
        }
        return /playback exception|decoder init|source error|error code|failed to connect|server unreachable|unable to resolve host/i.test(text) && text.length < 400;
    });
}

async function waitForControlsToHide(driver: AndroidDriver): Promise<void> {
    const deadline = Date.now() + PLAYBACK_CONTROLS_HIDE_TIMEOUT_MS;
    while (Date.now() < deadline) {
        let snapshot: UiSnapshot | null = null;
        try {
            snapshot = await driver.dumpUi();
        } catch {
            snapshot = null;
        }
        if (snapshot !== null) {
            const errorNode = findPlayerError(snapshot.nodes);
            if (errorNode !== null) {
                throw new Error(`Playback failed: ${errorNode.text}`);
            }
            if (findNodeByDesc(snapshot.nodes, 'Exit player') === null) {
                return;
            }
        }
        await sleep(500);
    }
}

async function waitForVideoAdvance(driver: AndroidDriver, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    let lastFrame = driver.rawScreencap();
    while (Date.now() < deadline) {
        await sleep(PLAYBACK_FRAME_GAP_MS);
        const nextFrame = driver.rawScreencap();
        if (!lastFrame.equals(nextFrame)) {
            return;
        }
        lastFrame = nextFrame;
        if (driver.getPid() === null) {
            throw new Error('App process exited while playing the channel');
        }
        let snapshot: UiSnapshot | null = null;
        try {
            snapshot = await driver.dumpUi();
        } catch {
            snapshot = null;
        }
        if (snapshot !== null) {
            const errorNode = findPlayerError(snapshot.nodes);
            if (errorNode !== null) {
                throw new Error(`Playback failed: ${errorNode.text}`);
            }
        }
    }
    throw new Error(`Playback did not advance: the player surface was unchanged for ${timeoutMs}ms`);
}

async function waitForServerPreferences({
    hostUrl,
    cookie,
    channelName,
    expectedFavorite,
    expectedHidden,
    timeoutMs = API_WAIT_MS,
}: {
    hostUrl: string;
    cookie: string;
    channelName: string;
    expectedFavorite?: boolean;
    expectedHidden?: boolean;
    timeoutMs?: number;
}): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    let lastPreferences: ChannelPreference[] = [];
    while (Date.now() < deadline) {
        lastPreferences = await fetchChannelPreferences({ hostUrl, cookie });
        const preference = lastPreferences.find((item) => item.guideName === channelName);
        const favoriteMatches = expectedFavorite === undefined
            || (expectedFavorite ? preference?.isFavorite === true : preference?.isFavorite !== true);
        const hiddenMatches = expectedHidden === undefined
            || (expectedHidden ? preference?.isHidden === true : preference?.isHidden !== true);
        if (favoriteMatches && hiddenMatches) {
            return;
        }
        await sleep(API_POLL_MS);
    }
    const summary = lastPreferences
        .map((item) => `${item.guideName}:favorite=${String(item.isFavorite)},hidden=${String(item.isHidden)}`)
        .join(', ') || 'none';
    const expected = [
        ...(expectedFavorite === undefined ? [] : [`favorite=${String(expectedFavorite)}`]),
        ...(expectedHidden === undefined ? [] : [`hidden=${String(expectedHidden)}`]),
    ].join(' ');
    throw new Error(
        `Server preferences did not persist ${expected} for "${channelName}" (preferences: ${summary})`
    );
}

function visibleChannelNames(nodes: UiNode[]): string[] {
    const names: string[] = [];
    for (const node of nodes) {
        const match = /^Hide (.+)$/.exec(node.desc);
        if (match !== null && !names.includes(match[1])) {
            names.push(match[1]);
        }
    }
    return names;
}

interface DumpElement {
    attributes: Record<string, string>;
    children: DumpElement[];
    parent: DumpElement | null;
}

function decodeXmlEntities(value: string): string {
    return value
        .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_match, decimal: string) => String.fromCodePoint(Number.parseInt(decimal, 10)))
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

function parseDumpElements(xml: string): DumpElement[] {
    const roots: DumpElement[] = [];
    const stack: DumpElement[] = [];
    const tokenPattern = /<node\b([^>]*?)(\/?)>|<\/node>/g;
    let token = tokenPattern.exec(xml);
    while (token !== null) {
        if (token[0] === '</node>') {
            stack.pop();
        } else {
            const attributes: Record<string, string> = {};
            const attributePattern = /([\w-]+)="([^"]*)"/g;
            let attribute = attributePattern.exec(token[1]);
            while (attribute !== null) {
                attributes[attribute[1]] = decodeXmlEntities(attribute[2]);
                attribute = attributePattern.exec(token[1]);
            }
            const parent = stack[stack.length - 1] ?? null;
            const element: DumpElement = { attributes, children: [], parent };
            if (parent === null) {
                roots.push(element);
            } else {
                parent.children.push(element);
            }
            if (token[2] !== '/') {
                stack.push(element);
            }
        }
        token = tokenPattern.exec(xml);
    }
    return roots;
}

function controlMarkedDisabled(xml: string, desc: string): boolean {
    const matches: DumpElement[] = [];
    const visit = (element: DumpElement): void => {
        if (element.attributes['content-desc'] === desc) {
            matches.push(element);
        }
        for (const child of element.children) {
            visit(child);
        }
    };
    for (const root of parseDumpElements(xml)) {
        visit(root);
    }
    if (matches.length === 0) {
        return false;
    }
    return matches.every((element) => {
        let current: DumpElement | null = element;
        while (current !== null) {
            if (current.attributes.enabled === 'false') {
                return true;
            }
            current = current.parent;
        }
        return false;
    });
}

function preferenceControlNodes(nodes: UiNode[]): UiNode[] {
    return nodes.filter((node) => FAVORITE_DESC_PATTERN.test(node.desc) || HIDE_DESC_PATTERN.test(node.desc));
}

function preferenceControlSignature(nodes: UiNode[]): string {
    return preferenceControlNodes(nodes).map((node) => node.desc).join('|');
}

function assertNoRefreshIndicator(snapshot: UiSnapshot, description: string): void {
    const indicator = findNode(snapshot.nodes, (node) => node.className.endsWith('ProgressBar'));
    if (indicator !== null) {
        throw new Error(
            `Unexpected progress/refresh indicator ${description} at bounds `
            + `[${indicator.bounds.left},${indicator.bounds.top}][${indicator.bounds.right},${indicator.bounds.bottom}]`
        );
    }
}

function assertChannelListFocusWithoutIme(
    driver: AndroidDriver,
    snapshot: UiSnapshot,
    description: string
): void {
    const focused = findNode(snapshot.nodes, (node) => node.focused);
    if (focused === null) {
        throw new Error(`No TV Remote focus ${description}`);
    }
    if (focused.className.endsWith('EditText')) {
        throw new Error(`TV Remote focus moved to the search field ${description}`);
    }
    const searchField = findNode(snapshot.nodes, (node) => node.className.endsWith('EditText'));
    if (searchField !== null && focused.bounds.top < searchField.bounds.bottom) {
        throw new Error(`TV Remote focus left the channel list controls ${description}`);
    }
    if (driver.inputMethodShown()) {
        throw new Error(`TV on-screen keyboard opened ${description}`);
    }
}

async function launchScenario(
    session: ScenarioSession,
    extras: string[] = [],
    expectedTitle = 'Your Servers'
): Promise<void> {
    await session.step('launch-app', async (ctx) => {
        const { driver } = session;
        driver.clearAppData();
        driver.clearLogcat();
        driver.wakeAndUnlock();
        const launchOutput = driver.launch(session.component, extras);
        await writeFile(join(ctx.dir, 'launch-output.txt'), launchOutput);
        await waitForNode(driver, byText(expectedTitle), `screen title "${expectedTitle}"`, 20_000);
    });
}

async function openAddServer(session: ScenarioSession): Promise<void> {
    await session.step('open-add-server', async () => {
        const { driver } = session;
        await activate(driver, addServerButton, 'Add Server button');
        await driver.waitFor(
            (nodes) => {
                const title = findNodeByText(nodes, 'Add Server');
                const fields = nodes.filter((node) => node.className.endsWith('EditText'));
                return title !== null && fields.length >= 2 ? title : null;
            },
            { description: 'Add Server form with name and URL fields', timeoutMs: 10_000 }
        );
    });
}

async function submitServer(
    session: ScenarioSession,
    { validateError = true, holdConnecting = false }: { validateError?: boolean; holdConnecting?: boolean } = {}
): Promise<void> {
    await session.step('submit-server', async (ctx) => {
        const { driver, backend } = session;
        if (validateError) {
            await activate(driver, byText('Connect'), 'Connect button');
            await waitForNode(driver, byText('Server name is required'), 'server name validation error', 10_000);
            await ctx.capture('validation-error');
        }
        await replaceTextField(driver, 0, SERVER_NAME, 'Server Name');
        await replaceTextField(driver, 1, backend.appUrl, 'Server URL');
        await ctx.capture('filled-form');

        if (holdConnecting) {
            backend.pause();
            await activate(driver, byText('Connect'), 'Connect button');
            await waitForNode(
                driver,
                (nodes) => findNode(nodes, (node) => node.text.includes('Testing connection')),
                'connecting/loading state',
                10_000
            );
            await ctx.capture('connecting');
            backend.resume();
        } else {
            await activate(driver, byText('Connect'), 'Connect button');
        }

        await driver.waitFor(
            (nodes) => {
                const errorNode = findNode(
                    nodes,
                    (node) => node.text !== '' && ADD_SERVER_ERROR_PATTERN.test(node.text)
                );
                if (errorNode !== null) {
                    throw new Error(`Adding server failed: ${errorNode.text}`);
                }
                const pairingTitle = findNodeByText(nodes, `Pair with ${SERVER_NAME}`);
                if (pairingTitle !== null) {
                    return pairingTitle;
                }
                const onServerList = findNodeByText(nodes, 'Your Servers') !== null;
                const serverCard = serverCardNode(nodes);
                return onServerList && serverCard !== null ? serverCard : null;
            },
            { description: `pairing screen or server list card for "${SERVER_NAME}"`, timeoutMs: 30_000 }
        );
    });
}

async function openPairing(
    session: ScenarioSession,
    { holdLoading = false }: { holdLoading?: boolean } = {}
): Promise<void> {
    await session.step('open-pairing', async (ctx) => {
        const { driver, backend } = session;
        // Adding a server now lands directly on its pairing screen; only tap
        // the server card when that navigation did not happen.
        let pairingAlreadyOpen = true;
        try {
            await waitForNode(driver, byText(`Pair with ${SERVER_NAME}`), 'pairing screen already open', 3_000);
        } catch {
            pairingAlreadyOpen = false;
        }
        if (!pairingAlreadyOpen) {
            if (holdLoading) {
                backend.pause();
            }
            await activate(driver, serverCardNode, `server card "${SERVER_NAME}"`);
            await waitForNode(
                driver,
                byText(`Pair with ${SERVER_NAME}`),
                `pairing screen title "Pair with ${SERVER_NAME}"`,
                15_000
            );
        }
        if (holdLoading) {
            await ctx.capture('pairing-loading');
            backend.resume();
        }
        const { node: codeNode } = await driver.waitFor(
            (nodes) => {
                const title = findNodeByText(nodes, `Pair with ${SERVER_NAME}`);
                const errorNode = findNode(
                    nodes,
                    (node) => node.text !== '' && PAIRING_ERROR_PATTERN.test(node.text)
                );
                if (errorNode !== null) {
                    throw new Error(`Pairing failed: ${errorNode.text}`);
                }
                const code = findNode(
                    nodes,
                    (node) => title !== null && node.text.length === 6 && /^[A-Z0-9]{6}$/.test(node.text)
                );
                return code;
            },
            { description: 'device pairing code shown on screen', timeoutMs: 15_000 }
        );
        session.state.pairingCode = codeNode.text;
        await ctx.capture('pairing-code');
    });
}

async function authorizePairing(session: ScenarioSession): Promise<void> {
    await session.step('authorize-pairing', async (ctx) => {
        const { driver, backend, state } = session;
        if (state.pairingCode === '') {
            throw new Error('No pairing code was captured from the previous step');
        }
        state.sessionCookie = await signIn({
            hostUrl: backend.hostUrl,
            username: backend.username,
            password: backend.password,
        });
        await authorizeDevice({
            hostUrl: backend.hostUrl,
            cookie: state.sessionCookie,
            code: state.pairingCode,
        });
        await waitForNode(driver, byText("You're Connected!"), 'authentication success screen', 20_000);
        const connected = waitForNode(
            driver,
            (nodes) => findNode(nodes, (node) => node.text.includes(`Connected to ${SERVER_NAME}`)),
            `success screen mentioning "Connected to ${SERVER_NAME}"`,
            10_000
        );
        await connected;
        await ctx.capture('success');
    });
}

async function openChannels(
    session: ScenarioSession,
    { holdLoading = false, expectEmpty = false, expectError = false }: {
        holdLoading?: boolean;
        expectEmpty?: boolean;
        expectError?: boolean;
    } = {}
): Promise<void> {
    await session.step('open-channels', async (ctx) => {
        const { driver, backend } = session;
        if (expectError) {
            await activate(driver, byText('View Channels'), 'View Channels button');
            await waitForNode(driver, byText('Try Again'), 'channel list error with Try Again', 30_000);
            const errorText = await waitForNode(
                driver,
                (nodes) => findNode(nodes, (node) => node.text !== '' && CHANNEL_LIST_ERROR_PATTERN.test(node.text)),
                'channel list error message',
                10_000
            );
            await ctx.capture('channel-list-error');
            await activate(driver, byText('Try Again'), 'Try Again button');
            await waitForNode(driver, byText('Try Again'), 'channel list error after retry', 30_000);
            await ctx.capture('channel-list-error-retry');
            if (errorText.text === '') {
                throw new Error('Channel list error message was empty');
            }
            return;
        }
        if (holdLoading) {
            backend.pause();
            await activate(driver, byText('View Channels'), 'View Channels button');
            await waitForNode(driver, byText('Channels'), 'channel list loading screen', 10_000);
            await ctx.capture('channel-list-loading');
            backend.resume();
        } else {
            await activate(driver, byText('View Channels'), 'View Channels button');
        }
        if (expectEmpty) {
            await waitForNode(driver, byText('No channels found'), 'empty channel list', 20_000);
            await ctx.capture('channel-list-empty');
            return;
        }
        await driver.waitFor(
            (nodes) => {
                const errorNode = findNode(
                    nodes,
                    (node) => node.text !== '' && CHANNEL_LIST_ERROR_PATTERN.test(node.text)
                );
                if (errorNode !== null) {
                    throw new Error(`Channel list failed: ${errorNode.text}`);
                }
                const empty = findNodeByText(nodes, 'No channels found');
                if (empty !== null) {
                    throw new Error('Channel list is empty: "No channels found"');
                }
                return findNode(
                    nodes,
                    (node) => FAVORITE_DESC_PATTERN.test(node.desc) && /^(Add|Remove) /.test(node.desc)
                );
            },
            { description: 'channel list with channel cards', timeoutMs: 25_000 }
        );
    });
}

async function addServerAndPair(
    session: ScenarioSession,
    options: { holdPairingLoading?: boolean; validateError?: boolean } = {}
): Promise<void> {
    await openAddServer(session);
    await submitServer(session, { validateError: options.validateError ?? false });
    await openPairing(session, { holdLoading: options.holdPairingLoading ?? false });
    await authorizePairing(session);
}

async function mainScenario(session: ScenarioSession): Promise<void> {
    await launchScenario(session);
    await openAddServer(session);
    await submitServer(session, { validateError: true, holdConnecting: true });
    await openPairing(session, { holdLoading: true });
    await authorizePairing(session);
    await openChannels(session, { holdLoading: true });

    await session.step('toggle-favorite', async (ctx) => {
        const { driver, backend, state } = session;
        const preferred = backend.preferredChannel;
        const { node: star } = await driver.waitFor(
            (nodes) => {
                if (preferred !== null) {
                    return findNode(
                        nodes,
                        (node) => node.desc === `Add ${preferred} to favorites`
                            || node.desc === `Remove ${preferred} from favorites`
                    );
                }
                return findNode(
                    nodes,
                    (node) => FAVORITE_DESC_PATTERN.test(node.desc) && node.desc.startsWith('Add ')
                ) ?? findNode(nodes, (node) => FAVORITE_DESC_PATTERN.test(node.desc));
            },
            {
                description: preferred === null
                    ? 'channel favorite star button'
                    : `favorite star for "${preferred}"`,
            }
        );
        const match = FAVORITE_DESC_PATTERN.exec(star.desc);
        if (match === null) {
            throw new Error(`Unexpected favorite button description: ${star.desc}`);
        }
        const wasFavorite = match[1] === 'Remove';
        const channelName = match[2];
        const expectedFavorite = !wasFavorite;
        const expectedDesc = expectedFavorite
            ? `Remove ${channelName} from favorites`
            : `Add ${channelName} to favorites`;

        await activate(driver, byDesc(star.desc), `favorite star "${star.desc}"`);
        await waitForNode(driver, byDesc(expectedDesc), `favorite star to change to "${expectedDesc}"`, 10_000);
        await waitForServerPreferences({
            hostUrl: backend.hostUrl,
            cookie: state.sessionCookie,
            channelName,
            expectedFavorite,
        });
        const snapshot = await driver.dumpUi();
        if (findNodeByDesc(snapshot.nodes, expectedDesc) === null) {
            throw new Error(`Favorite star for "${channelName}" did not stay toggled after saving`);
        }
        state.favoriteChannelName = channelName;
        assertNoRefreshIndicator(snapshot, 'after toggling a favorite');
        await ctx.capture('favorite-toggled');
    });

    await session.step('play-channel', async (ctx) => {
        const { driver, backend, state } = session;
        const channelName = state.favoriteChannelName;
        if (channelName === '') {
            throw new Error('No channel was selected in the favorite toggle step');
        }
        await activate(
            driver,
            (nodes) => findNodeByText(nodes, channelName),
            `channel "${channelName}" in the channel list`,
            10_000
        );
        await driver.waitFor(
            (nodes) => {
                const errorNode = findPlayerError(nodes);
                if (errorNode !== null) {
                    throw new Error(`Playback failed: ${errorNode.text}`);
                }
                const exitNode = findNodeByDesc(nodes, 'Exit player');
                const channelLabel = findNodeByText(nodes, channelName);
                return exitNode !== null && channelLabel !== null ? exitNode : null;
            },
            { description: `player screen for "${channelName}"`, timeoutMs: 30_000 }
        );
        await ctx.capture('playing');
        await waitForNode(driver, byDesc('Pause playback'), 'TV Remote player controls', 5_000);
        await activate(driver, byDesc('Pause playback'), 'Pause playback button');
        await waitForNode(driver, byDesc('Resume playback'), 'player paused via TV Remote', 5_000);
        await ctx.capture('paused');
        await activate(driver, byDesc('Resume playback'), 'Resume playback button');
        await waitForNode(driver, byDesc('Pause playback'), 'player resumed via TV Remote', 5_000);

        const frameTimeoutMs = backend.mode === 'local-fake-tuner'
            ? PLAYBACK_FAKE_TIMEOUT_MS
            : PLAYBACK_REAL_TIMEOUT_MS;
        await waitForVideoAdvance(driver, frameTimeoutMs);
        await sleep(2_000);
        const snapshot = await driver.dumpUi();
        const errorAfter = findPlayerError(snapshot.nodes);
        if (errorAfter !== null) {
            throw new Error(`Playback failed after starting: ${errorAfter.text}`);
        }
        if (driver.getPid() === null) {
            throw new Error('App process exited while playing the channel');
        }
        const playbackLog = driver.captureLogcat();
        if (/ExoPlaybackException|Playback error/.test(playbackLog)) {
            throw new Error('Playback error was reported in logcat during playback');
        }
        if (backend.fakeTuner) {
            const channel = backend.channels.find((item) => item.guideName === channelName);
            if (channel === undefined) {
                throw new Error(`Channel "${channelName}" was not in the seeded fixture`);
            }
            const expectedPath = `/auto/v${channel.guideNumber}`;
            if (!backend.tunerRequests.includes(expectedPath)) {
                throw new Error(
                    `Fake tuner did not receive stream request ${expectedPath}; requests: ${backend.tunerRequests.join(', ') || 'none'}`
                );
            }
        }
        await waitForControlsToHide(driver);
        await ctx.capture('controls-hidden');
    });

    await session.step('return-to-channel-list', async (ctx) => {
        const { driver, state } = session;
        const channelName = state.favoriteChannelName;
        if (channelName === '') {
            throw new Error('No channel name was captured in the favorite toggle step');
        }
        await driver.keyevent('KEYCODE_BACK');
        await waitForNode(driver, byText('Stop watching?'), 'exit confirmation dialog', 10_000);
        await ctx.capture('exit-dialog');
        await activate(driver, byText('Keep Watching'), 'Keep Watching button');
        await driver.waitFor(
            (nodes) => findNodeByText(nodes, 'Stop watching?') === null && nodes.length > 0 ? nodes[0] : null,
            { description: 'exit dialog dismissed after Keep Watching', timeoutMs: 10_000 }
        );

        await driver.keyevent('KEYCODE_BACK');
        await waitForNode(driver, byText('Stop watching?'), 'exit confirmation dialog again', 10_000);
        await activate(driver, byText('Stop'), 'Stop button');
        await waitForNode(driver, byText('Show hidden'), 'channel list after leaving player', 15_000);
        const snapshot = await driver.dumpUi();
        if (findNodeByDesc(snapshot.nodes, `Hide ${channelName}`) === null) {
            throw new Error(`Channel list did not restore "${channelName}" after leaving the player`);
        }
        await ctx.capture('returned-channel-list');
    });

    await session.step('hide-channel', async (ctx) => {
        const { driver, backend, state } = session;
        const channelName = state.favoriteChannelName;
        if (channelName === '') {
            throw new Error('No channel name was captured in the favorite toggle step');
        }
        await activate(driver, byDesc(`Hide ${channelName}`), `hide button for "${channelName}"`, 10_000);
        await waitForNode(
            driver,
            (nodes) => {
                if (findNodeByDesc(nodes, `Hide ${channelName}`) !== null
                    || findNodeByDesc(nodes, `Unhide ${channelName}`) !== null
                    || findNode(nodes, (node) => node.text === channelName) !== null) {
                    return null;
                }
                return findNodeByText(nodes, 'Show hidden');
            },
            `"${channelName}" to leave the visible channel list`,
            10_000
        );
        await waitForServerPreferences({
            hostUrl: backend.hostUrl,
            cookie: state.sessionCookie,
            channelName,
            expectedHidden: true,
        });
        const snapshot = await driver.dumpUi();
        if (findNodeByDesc(snapshot.nodes, `Unhide ${channelName}`) !== null
            || findNode(snapshot.nodes, (node) => node.text === channelName) !== null) {
            throw new Error(`Hidden channel "${channelName}" stayed in the visible list`);
        }
        assertNoRefreshIndicator(snapshot, 'after hiding a channel');
        assertChannelListFocusWithoutIme(driver, snapshot, 'after hiding a channel');
        await ctx.capture('hidden-channel');
    });

    await session.step('reveal-hidden-channel', async (ctx) => {
        const { driver, state } = session;
        const channelName = state.favoriteChannelName;
        await activate(driver, byText('Show hidden'), 'Show hidden toggle');
        await waitForNode(
            driver,
            (nodes) => {
                if (findNodeByDesc(nodes, `Unhide ${channelName}`) === null
                    || findNodeByText(nodes, 'Hidden channels') === null) {
                    return null;
                }
                return findNode(nodes, (node) => node.text === channelName);
            },
            `hidden channels section to show "${channelName}"`,
            10_000
        );
        assertNoRefreshIndicator(await driver.dumpUi(), 'after revealing hidden channels');
        await ctx.capture('hidden-section');
    });

    await session.step('unhide-channel', async (ctx) => {
        const { driver, backend, state } = session;
        const channelName = state.favoriteChannelName;
        await activate(driver, byDesc(`Unhide ${channelName}`), `unhide button for "${channelName}"`, 10_000);
        await waitForNode(
            driver,
            (nodes) => {
                if (findNodeByDesc(nodes, `Unhide ${channelName}`) !== null
                    || findNodeByDesc(nodes, `Hide ${channelName}`) === null) {
                    return null;
                }
                return findNode(nodes, (node) => node.text === channelName);
            },
            `"${channelName}" to return to the visible channel list`,
            10_000
        );
        await waitForServerPreferences({
            hostUrl: backend.hostUrl,
            cookie: state.sessionCookie,
            channelName,
            expectedHidden: false,
        });
        const snapshot = await driver.dumpUi();
        if (findNodeByDesc(snapshot.nodes, `Hide ${channelName}`) === null) {
            throw new Error(`Unhidden channel "${channelName}" did not stay in the visible list`);
        }
        assertNoRefreshIndicator(snapshot, 'after unhiding a channel');
        assertChannelListFocusWithoutIme(driver, snapshot, 'after unhiding a channel');
        await ctx.capture('restored-visible-list');
    });

    await session.step('search-channel-by-number', async (ctx) => {
        const { driver, backend, state } = session;
        const channelName = state.favoriteChannelName;
        const before = await driver.dumpUi();
        const channelNames = visibleChannelNames(before.nodes);
        if (channelNames.length === 0) {
            throw new Error('No visible channel rows were found before searching by number');
        }
        const fixture = backend.channels.find((channel) => channel.guideName === channelName);
        const searchNumber = fixture?.guideNumber
            ?? findChannelNumberInNodes(before.nodes, channelName);
        if (searchNumber === '') {
            throw new Error(`Could not determine the channel number for "${channelName}"`);
        }
        await replaceTextField(driver, 0, searchNumber, 'Search channels', false);
        await waitForNode(driver, byDesc(`Hide ${channelName}`), `search result for "${channelName}" by number`, 10_000);
        assertNoRefreshIndicator(await driver.dumpUi(), 'after searching channels by number');
        await ctx.capture('search-by-number');
        await replaceTextField(driver, 0, '', 'Search channels');
        await waitForNode(
            driver,
            (nodes) => channelNames.every((name) => findNodeByDesc(nodes, `Hide ${name}`) !== null)
                ? findNodeByText(nodes, 'Show hidden')
                : null,
            'full channel list after clearing the number search',
            10_000
        );
        assertNoRefreshIndicator(await driver.dumpUi(), 'after clearing the number search');
        await ctx.capture('restored-after-number-search');
    });

    await session.step('search-channel-by-name', async (ctx) => {
        const { driver, state } = session;
        const channelName = state.favoriteChannelName;
        const before = await driver.dumpUi();
        const channelNames = visibleChannelNames(before.nodes);
        if (channelNames.length === 0) {
            throw new Error('No visible channel rows were found before searching by name');
        }
        const query = channelName.toLowerCase();
        await replaceTextField(driver, 0, query, 'Search channels', false);
        await waitForNode(driver, byDesc(`Hide ${channelName}`), `search result for "${channelName}" by name`, 10_000);
        assertNoRefreshIndicator(await driver.dumpUi(), 'after searching channels by name');
        await ctx.capture('search-by-name');
        await replaceTextField(driver, 0, '', 'Search channels');
        await waitForNode(
            driver,
            (nodes) => channelNames.every((name) => findNodeByDesc(nodes, `Hide ${name}`) !== null)
                ? findNodeByText(nodes, 'Show hidden')
                : null,
            'full channel list after clearing the name search',
            10_000
        );
        assertNoRefreshIndicator(await driver.dumpUi(), 'after clearing the name search');
        await ctx.capture('restored-after-name-search');
    });

    await session.step('account-display', async (ctx) => {
        const { driver, backend, state } = session;
        await activate(driver, byDesc('Account'), 'Account toolbar action');
        await waitForNode(
            driver,
            (nodes) => {
                const serverName = findNodeByText(nodes, SERVER_NAME);
                const serverUrl = findNodeByText(nodes, backend.appUrl);
                const username = findNodeByText(nodes, backend.username);
                return serverName !== null && serverUrl !== null && username !== null;
            },
            `account screen showing "${SERVER_NAME}", "${backend.appUrl}", and "${backend.username}"`,
            10_000
        );
        await ctx.capture('account-screen');
        await activate(driver, byDesc('Navigate back'), 'account screen back button');
        await waitForNode(driver, byDesc(`Hide ${state.favoriteChannelName}`), 'channel list after returning from account', 10_000);
        await ctx.capture('back-to-channel-list');
    });

    if (session.backend.mode === 'external-server') {
        process.stdout.write(
            'Skipping offline cache and final sign-out steps: the harness cannot stop an external '
            + '--server-url server to trigger the offline reload.\n'
        );
        return;
    }

    await session.step('offline-cache-reload', async (ctx) => {
        const { driver, backend, state } = session;
        const channelName = state.favoriteChannelName;
        if (channelName === '') {
            throw new Error('No channel name was captured in the favorite toggle step');
        }
        const before = await driver.dumpUi();
        const cachedChannelNames = visibleChannelNames(before.nodes);
        if (cachedChannelNames.length === 0) {
            throw new Error('No channel rows were visible before stopping the server');
        }
        const favoriteControlDesc = channelCardFavoriteNode(before.nodes, channelName)?.desc;
        if (favoriteControlDesc === undefined) {
            throw new Error(`Favorite control for "${channelName}" was not visible before going offline`);
        }
        const hideControlDesc = `Hide ${channelName}`;
        if (findNodeByDesc(before.nodes, hideControlDesc) === null) {
            throw new Error(`Hide control for "${channelName}" was not visible before going offline`);
        }

        await backend.stop();
        await activate(driver, byDesc('Refresh channels'), 'Refresh channels action');
        const { snapshot: offlineSnapshot } = await driver.waitFor(
            (nodes) => {
                const notice = findNodeByText(nodes, OFFLINE_NOTICE_TEXT);
                if (notice === null) {
                    return null;
                }
                return cachedChannelNames.every(
                    (name) => findNode(nodes, (node) => node.text === name) !== null
                )
                    ? notice
                    : null;
            },
            {
                description: `offline notice with cached channels (${cachedChannelNames.join(', ')})`,
                timeoutMs: OFFLINE_RELOAD_TIMEOUT_MS,
            }
        );
        const controlDescs = [
            ...new Set(preferenceControlNodes(offlineSnapshot.nodes).map((node) => node.desc)),
        ];
        if (!controlDescs.includes(favoriteControlDesc) || !controlDescs.includes(hideControlDesc)) {
            throw new Error(
                `Offline channel list did not show the expected controls for "${channelName}" `
                + `(found: ${controlDescs.join(', ') || 'none'})`
            );
        }
        const enabledControls = controlDescs.filter(
            (desc) => !controlMarkedDisabled(offlineSnapshot.xml, desc)
        );
        if (enabledControls.length > 0) {
            throw new Error(
                `Offline preference controls were not marked disabled: ${enabledControls.join(', ')}`
            );
        }
        await ctx.capture('offline-cached-channels');
        if (visibleChannelNames(offlineSnapshot.nodes).length === 0 ||
            preferenceControlSignature(offlineSnapshot.nodes) === '') {
            throw new Error('Offline channel list did not retain cached rows and read-only controls');
        }
        await ctx.capture('offline-controls-read-only');
    });

    await session.step('final-sign-out-navigation', async (ctx) => {
        const { driver, backend } = session;
        await activate(driver, byDesc('Account'), 'Account toolbar action on the offline channel list');
        await waitForNode(
            driver,
            (nodes) => {
                const serverName = findNodeByText(nodes, SERVER_NAME);
                const serverUrl = findNodeByText(nodes, backend.appUrl);
                const username = findNodeByText(nodes, backend.username);
                const signOut = findNodeByText(nodes, 'Sign out');
                return serverName !== null && serverUrl !== null && username !== null && signOut !== null;
            },
            `account screen showing "${SERVER_NAME}", "${backend.appUrl}", and "${backend.username}" with Sign out`,
            10_000
        );
        await ctx.capture('offline-account-screen');
        await activate(driver, byText('Sign out'), 'Sign out button');
        const { snapshot: serverListSnapshot } = await driver.waitFor(
            (nodes) => {
                if (findNodeByText(nodes, 'Your Servers') === null) {
                    return null;
                }
                if (findNodeByText(nodes, OFFLINE_NOTICE_TEXT) !== null
                    || findNodeByText(nodes, 'Show hidden') !== null) {
                    return null;
                }
                const serverCard = findNode(nodes, (node) => node.text === SERVER_NAME);
                const serverUrl = findNodeByText(nodes, backend.appUrl);
                const pending = findNodeByText(nodes, 'Pending');
                if (serverCard === null || serverUrl === null || pending === null) {
                    return null;
                }
                if (findNodeByText(nodes, 'Authenticated') !== null) {
                    return null;
                }
                if (findNode(nodes, (node) => node.text.includes(backend.username)) !== null) {
                    return null;
                }
                return pending;
            },
            { description: `server list showing "${SERVER_NAME}" as Pending after Sign out`, timeoutMs: 15_000 }
        );
        await ctx.capture('post-sign-out-server-list');
        if (findNodeByText(serverListSnapshot.nodes, 'Pending') === null) {
            throw new Error(`Server "${SERVER_NAME}" was not shown as Pending after Sign out`);
        }
    });
}

async function addServerConnectionErrorScenario(session: ScenarioSession): Promise<void> {
    await launchScenario(session);
    await openAddServer(session);
    await session.step('submit-unreachable-server', async (ctx) => {
        const { driver } = session;
        await replaceTextField(driver, 0, SERVER_NAME, 'Server Name');
        await replaceTextField(driver, 1, 'http://10.0.2.2:1', 'Server URL');
        await activate(driver, byText('Connect'), 'Connect button');
        await waitForNode(
            driver,
            (nodes) => findNode(nodes, (node) => node.text !== '' && ADD_SERVER_ERROR_PATTERN.test(node.text)),
            'Add Server connection error',
            20_000
        );
        await ctx.capture('connection-error');
        await activate(driver, byText('Connect'), 'Connect retry button');
        await waitForNode(
            driver,
            (nodes) => findNode(nodes, (node) => node.text !== '' && ADD_SERVER_ERROR_PATTERN.test(node.text)),
            'Add Server connection error after retry',
            20_000
        );
        await ctx.capture('connection-error-retry');
        await activate(driver, byText('Cancel'), 'Cancel button');
        await waitForNode(driver, byText('Your Servers'), 'server list after cancelling Add Server', 10_000);
        await ctx.capture('cancelled-to-server-list');
    });
}

async function emptyTunerScenario(session: ScenarioSession): Promise<void> {
    await launchScenario(session);
    await addServerAndPair(session);
    await openChannels(session, { expectEmpty: true });
}

async function authenticationExpiredScenario(session: ScenarioSession): Promise<void> {
    await launchScenario(session);
    await openAddServer(session);
    await submitServer(session, { validateError: false });
    await openPairing(session);
    await session.step('expire-pairing-code', async (ctx) => {
        const { driver, backend, state } = session;
        if (state.pairingCode === '') {
            throw new Error('No pairing code was captured');
        }
        backend.expireDeviceCode(state.pairingCode);
        await waitForNode(driver, byText('Code expired'), 'Code expired state', 15_000);
        await ctx.capture('code-expired');
        await activate(driver, byText('Try Again'), 'Try Again button');
        await waitForNode(driver, byText('Code expired'), 'Code expired after Try Again', 15_000);
        await ctx.capture('code-expired-retry');
        await activate(driver, byText('Cancel'), 'Cancel button');
        await waitForNode(driver, byText('Your Servers'), 'server list after cancelling expired pairing', 10_000);
        await ctx.capture('cancelled-to-server-list');
    });
}

async function pairingErrorScenario(session: ScenarioSession): Promise<void> {
    await launchScenario(session);
    await openAddServer(session);
    await submitServer(session, { validateError: false });
    await session.step('pairing-error', async (ctx) => {
        const { driver, backend } = session;
        // Adding a server lands directly on pairing, so stopping the backend
        // here fails the pairing requests already in flight.
        await backend.stop();
        await waitForNode(
            driver,
            (nodes) => {
                const errorNode = findNode(
                    nodes,
                    (node) => node.text !== '' && PAIRING_ERROR_PATTERN.test(node.text)
                );
                const retry = findNodeByText(nodes, 'Try Again');
                const cancel = findNodeByText(nodes, 'Cancel');
                if (retry !== null && cancel !== null && errorNode !== null) {
                    return errorNode;
                }
                // Some network error messages are wrapped differently; require both buttons plus the error text.
                return retry !== null && cancel !== null && findNode(nodes, (node) => node.text !== ''
                    && /(failed|error|cannot|unable)/i.test(node.text) && node.text.length > 10) !== null
                    ? findNodeByText(nodes, 'Try Again')
                    : null;
            },
            'pairing error screen with Try Again and Cancel',
            25_000
        );
        await ctx.capture('pairing-error');
        await activate(driver, byText('Try Again'), 'Try Again button');
        await waitForNode(driver, byText('Cancel'), 'pairing error after Try Again', 15_000);
        await ctx.capture('pairing-error-retry');
        await activate(driver, byText('Cancel'), 'Cancel button');
        await waitForNode(driver, byText('Your Servers'), 'server list after cancelling pairing error', 10_000);
        await ctx.capture('cancelled-to-server-list');
    });
}

async function channelListErrorScenario(session: ScenarioSession): Promise<void> {
    await launchScenario(session);
    await addServerAndPair(session);
    await session.step('stop-server-before-channels', async () => {
        await session.backend.stop();
    });
    await openChannels(session, { expectError: true });
}

async function failingStreamScenario(session: ScenarioSession): Promise<void> {
    await launchScenario(session);
    await addServerAndPair(session);
    await openChannels(session);
    await session.step('player-stream-error', async (ctx) => {
        const { driver } = session;
        const before = await driver.dumpUi();
        const channelName = visibleChannelNames(before.nodes)[0];
        if (channelName === undefined) {
            throw new Error('No channel row was visible for failing-stream playback');
        }
        await activate(driver, (nodes) => findNodeByText(nodes, channelName), `channel "${channelName}"`);
        await waitForNode(driver, byText('Retry'), 'player error with Retry button', 30_000);
        await ctx.capture('player-error');
        await activate(driver, byText('Retry'), 'Retry button');
        await waitForNode(driver, byText('Retry'), 'player error after Retry', 30_000);
        await ctx.capture('player-error-retry');
        await driver.keyevent('KEYCODE_BACK');
        await waitForNode(driver, byText('Show hidden'), 'channel list after leaving player error', 15_000);
        await ctx.capture('returned-channel-list');
    });
}

async function playerResolutionErrorScenario(session: ScenarioSession): Promise<void> {
    await launchScenario(session);
    await addServerAndPair(session);
    await openChannels(session);
    await session.step('player-resolution-error', async (ctx) => {
        const { driver, backend } = session;
        const before = await driver.dumpUi();
        const channelName = visibleChannelNames(before.nodes)[0];
        if (channelName === undefined) {
            throw new Error('No channel row was visible for player resolution error');
        }
        await backend.stop();
        await activate(driver, (nodes) => findNodeByText(nodes, channelName), `channel "${channelName}"`);
        await waitForNode(
            driver,
            (nodes) => {
                if (findNodeByDesc(nodes, 'Exit player') !== null) {
                    return null;
                }
                return findNode(
                    nodes,
                    (node) => node.text.trim() !== ''
                        && /(failed|error|cannot|unable|unreachable|unknown)/i.test(node.text)
                        && !node.text.includes('Channel')
                        && node.text.length < 300
                );
            },
            'player resolution error',
            30_000
        );
        await ctx.capture('player-resolution-error');
        await driver.keyevent('KEYCODE_BACK');
        await waitForNode(driver, byText('Show hidden'), 'channel list after leaving resolution error', 15_000);
        await ctx.capture('returned-channel-list');
    });
}

async function serverListLoadingFixtureScenario(session: ScenarioSession): Promise<void> {
    await launchScenario(session, ['--es', 'harnessScenario', 'server_list_loading']);
    await session.step('server-list-loading-controls', async (ctx) => {
        const { driver } = session;
        await sleep(500);
        const snapshot = await driver.dumpUi();
        if (findNodeByText(snapshot.nodes, 'Welcome to HD Homey') !== null) {
            throw new Error('ServerList loading fixture showed the empty success state');
        }
        if (findNodeByText(snapshot.nodes, 'Failed to load servers') !== null) {
            throw new Error('ServerList loading fixture showed the error state');
        }
        await ctx.capture('server-list-loading');
        await activate(driver, byDesc('Add Server'), 'Add Server FAB during loading');
        await waitForNode(driver, byText('Add Server'), 'Add Server form from loading fixture', 10_000);
        await ctx.capture('add-server-from-loading');
        if (driver.inputMethodShown()) {
            await driver.keyevent('KEYCODE_BACK');
            await sleep(400);
        }
        await driver.keyevent('KEYCODE_BACK');
        await waitForNode(driver, byText('Your Servers'), 'server list title after leaving Add Server', 10_000);
        await sleep(400);
        const returned = await driver.dumpUi();
        if (findNodeByText(returned.nodes, 'Welcome to HD Homey') !== null) {
            throw new Error('ServerList loading fixture did not remain in loading after returning');
        }
        await ctx.capture('server-list-still-loading');
    });
}

async function serverListErrorFixtureScenario(session: ScenarioSession): Promise<void> {
    await launchScenario(session, ['--es', 'harnessScenario', 'server_list_error']);
    await session.step('server-list-error-retry', async (ctx) => {
        const { driver } = session;
        await waitForNode(driver, byText('Failed to load servers'), 'server list error state', 10_000);
        await waitForNode(driver, byText('Try Again'), 'Try Again button on server list error', 10_000);
        await ctx.capture('server-list-error');
        await activate(driver, byText('Try Again'), 'Try Again button on server list error');
        await waitForNode(driver, byText('Welcome to HD Homey'), 'normal server list after Try Again', 15_000);
        const after = await driver.dumpUi();
        if (findNodeByText(after.nodes, 'Failed to load servers') !== null
            || findNodeByText(after.nodes, 'Try Again') !== null) {
            throw new Error('ServerList error fixture did not recover after Try Again');
        }
        await ctx.capture('server-list-recovered');
    });
}

async function releaseFixtureAbsentScenario(session: ScenarioSession): Promise<void> {
    await launchScenario(session, ['--es', 'harnessScenario', 'server_list_error']);
    await session.step('debug-fixture-absent', async (ctx) => {
        const { driver } = session;
        await waitForNode(driver, byText('Welcome to HD Homey'), 'normal empty server list in release build', 15_000);
        const snapshot = await driver.dumpUi();
        if (findNodeByText(snapshot.nodes, 'Failed to load servers') !== null
            || findNodeByText(snapshot.nodes, 'Try Again') !== null) {
            throw new Error('Signed release build responded to the debug-only ServerList fixture extra');
        }
        await ctx.capture('release-no-debug-fixture');
    });
}

interface ScenarioDefinition {
    name: string;
    fixture?: BackendFixture;
    needsBackend: boolean;
    debugOnly: boolean;
    releaseOnly: boolean;
    run: (session: ScenarioSession) => Promise<void>;
}

const SCENARIOS: ScenarioDefinition[] = [
    {
        name: 'main',
        fixture: 'default',
        needsBackend: true,
        debugOnly: false,
        releaseOnly: false,
        run: mainScenario,
    },
    {
        name: 'add-server-connection-error',
        needsBackend: false,
        debugOnly: false,
        releaseOnly: false,
        run: addServerConnectionErrorScenario,
    },
    {
        name: 'empty-tuner',
        fixture: 'empty-lineup',
        needsBackend: true,
        debugOnly: false,
        releaseOnly: false,
        run: emptyTunerScenario,
    },
    {
        name: 'authentication-expired',
        fixture: 'default',
        needsBackend: true,
        debugOnly: false,
        releaseOnly: false,
        run: authenticationExpiredScenario,
    },
    {
        name: 'pairing-error',
        fixture: 'default',
        needsBackend: true,
        debugOnly: false,
        releaseOnly: false,
        run: pairingErrorScenario,
    },
    {
        name: 'channel-list-error',
        fixture: 'default',
        needsBackend: true,
        debugOnly: false,
        releaseOnly: false,
        run: channelListErrorScenario,
    },
    {
        name: 'failing-stream',
        fixture: 'failing-stream',
        needsBackend: true,
        debugOnly: false,
        releaseOnly: false,
        run: failingStreamScenario,
    },
    {
        name: 'player-resolution-error',
        fixture: 'default',
        needsBackend: true,
        debugOnly: false,
        releaseOnly: false,
        run: playerResolutionErrorScenario,
    },
    {
        name: 'server-list-loading-fixture',
        needsBackend: false,
        debugOnly: true,
        releaseOnly: false,
        run: serverListLoadingFixtureScenario,
    },
    {
        name: 'server-list-error-fixture',
        needsBackend: false,
        debugOnly: true,
        releaseOnly: false,
        run: serverListErrorFixtureScenario,
    },
    {
        name: 'release-fixture-absent',
        needsBackend: false,
        debugOnly: false,
        releaseOnly: true,
        run: releaseFixtureAbsentScenario,
    },
];

function selectScenarios(options: ScenarioRunOptions): { run: ScenarioDefinition[]; skipped: string[] } {
    const selected: ScenarioDefinition[] = [];
    const skipped: string[] = [];
    for (const scenario of SCENARIOS) {
        if (options.serverMode !== 'local' && scenario.name !== 'main') {
            skipped.push(scenario.name);
            continue;
        }
        if (options.signedApkMode) {
            if (scenario.debugOnly) {
                skipped.push(scenario.name);
                continue;
            }
        } else if (scenario.releaseOnly) {
            skipped.push(scenario.name);
            continue;
        }
        selected.push(scenario);
    }
    return { run: selected, skipped };
}

export async function runTvScenarios(options: ScenarioRunOptions): Promise<ScenarioRunResult> {
    const { harness, driver, component, runDir } = options;
    const { run: selected, skipped } = selectScenarios(options);
    if (skipped.length > 0) {
        process.stdout.write(`Skipping scenarios for this mode: ${skipped.join(', ')}\n`);
    }
    let primaryBackend: BackendContext | null = null;
    let primaryServerLogs = '';

    for (const scenario of selected) {
        let backend: BackendContext | null = null;
        try {
            if (scenario.needsBackend) {
                if (options.serverMode === 'external') {
                    if (options.external === undefined) {
                        throw new Error('External server mode requires --server-url credentials');
                    }
                    backend = await connectExternalBackend(options.external);
                } else if (options.serverMode === 'real-tuner') {
                    backend = await startLocalBackend({
                        realTunerAddress: options.realTunerAddress,
                    });
                } else {
                    backend = await startLocalBackend({
                        fixture: scenario.fixture ?? 'default',
                    });
                }
                if (scenario.name === 'main') {
                    primaryBackend = backend;
                }
                process.stdout.write(
                    `Scenario ${scenario.name}: backend ready at ${backend.appUrl}\n`
                );
            }

            const session: ScenarioSession = {
                driver,
                backend: backend ?? ({
                    mode: 'local-fake-tuner',
                    hostUrl: '',
                    appUrl: '',
                    username: '',
                    password: '',
                    channels: [],
                    tunerRequests: [],
                    fakeTuner: false,
                    preferredChannel: null,
                    transcodingEnabled: false,
                    pause: () => undefined,
                    resume: () => undefined,
                    expireDeviceCode: () => undefined,
                    logs: () => '',
                    stop: async () => undefined,
                } satisfies BackendContext),
                component,
                state: { pairingCode: '', sessionCookie: '', favoriteChannelName: '' },
                step: async (name, run) => {
                    await harness.step(`${scenario.name}/${name}`, run);
                },
            };
            await scenario.run(session);
        } finally {
            if (backend !== null) {
                const logs = `${backend.logs()}\n`;
                await writeFile(join(runDir, `server-${scenario.name}.log`), logs)
                    .catch(() => undefined);
                if (scenario.name === 'main') {
                    primaryServerLogs = logs;
                }
                try {
                    await backend.stop();
                } catch (error) {
                    process.stdout.write(
                        `Warning: backend cleanup failed for ${scenario.name} — ${errorMessage(error)}\n`
                    );
                }
                if (primaryBackend === backend) {
                    // Preserve primary backend metadata after stopping; logs were already written.
                    primaryBackend = backend;
                }
            }
        }
    }

    return { primaryBackend, primaryServerLogs, skippedScenarios: skipped };
}

function findChannelNumberInNodes(nodes: UiNode[], channelName: string): string {
    const nameIndex = nodes.findIndex((node) => node.text === channelName);
    if (nameIndex === -1) {
        return '';
    }
    for (let index = nameIndex - 1; index >= 0; index -= 1) {
        const text = nodes[index].text.trim();
        if (/^\d+(?:\.\d+)?$/.test(text)) {
            return text;
        }
    }
    return '';
}
