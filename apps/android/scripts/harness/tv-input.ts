import sharp from 'sharp';
import { AndroidDriver, findNode } from './adb';
import type { UiNode, UiSnapshot } from './adb';

export type KeyboardPage = 'letters' | 'symbols';

export interface FocusablePredicate {
    (nodes: UiNode[], snapshot: UiSnapshot): UiNode | null;
}

interface KeyDef {
    id: string;
    left: number;
    top: number;
    right: number;
    bottom: number;
}

interface KeyLayout {
    keys: KeyDef[];
    charKeys: Map<string, string>;
    toggleKeyId: string;
}

interface FocusRect {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

const KEYBOARD_MIN_X = 540;
const KEYBOARD_MAX_X = 1390;
const KEYBOARD_MIN_Y = 700;
const KEYBOARD_MAX_Y = 1060;
const FOCUSED_KEY_MIN_WIDTH = 55;
const FOCUSED_KEY_MIN_HEIGHT = 60;
const FOCUSED_PIXEL_THRESHOLD = 230;
const DpadDirections = ['UP', 'DOWN', 'LEFT', 'RIGHT'] as const;
type DpadDirection = (typeof DpadDirections)[number];

const ROW_X: [number, number][] = [
    [570, 636],
    [649, 715],
    [728, 794],
    [807, 873],
    [886, 952],
    [965, 1031],
    [1044, 1110],
    [1123, 1189],
    [1202, 1269],
    [1282, 1349],
];
const ROW_Y: [number, number][] = [
    [718, 791],
    [804, 877],
    [890, 963],
];
const BOTTOM_Y: [number, number] = [976, 1049];

const LETTER_ROW_LABELS = [
    ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
    ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ','],
    ['shift', 'z', 'x', 'c', 'v', 'b', 'n', 'm', '.', 'backspace'],
];
const SYMBOL_ROW_LABELS = [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['@', '#', '$', '_', '&', '-', '+', '(', ')', '/'],
    ['mode', '*', '"', '\'', ':', ';', '!', '?', '%', 'backspace'],
];

function standardKeyId(row: number, col: number): string {
    return `r${row}c${col}`;
}

function buildKeys(rowLabels: string[][]): KeyDef[] {
    const keys: KeyDef[] = [];
    for (let row = 0; row < rowLabels.length; row += 1) {
        for (let col = 0; col < rowLabels[row].length; col += 1) {
            const [left, right] = ROW_X[col];
            const [top, bottom] = ROW_Y[row];
            keys.push({
                id: standardKeyId(row, col),
                left,
                top,
                right,
                bottom,
            });
        }
    }
    keys.push(
        { id: 'bottom0', left: 570, top: BOTTOM_Y[0], right: 636, bottom: BOTTOM_Y[1] },
        { id: 'cursor_left', left: 649, top: BOTTOM_Y[0], right: 715, bottom: BOTTOM_Y[1] },
        { id: 'cursor_right', left: 728, top: BOTTOM_Y[0], right: 794, bottom: BOTTOM_Y[1] },
        { id: 'space', left: 807, top: BOTTOM_Y[0], right: 1031, bottom: BOTTOM_Y[1] },
        { id: 'bottom_period', left: 1044, top: BOTTOM_Y[0], right: 1110, bottom: BOTTOM_Y[1] },
        { id: 'bottom7', left: 1123, top: BOTTOM_Y[0], right: 1189, bottom: BOTTOM_Y[1] },
        { id: 'check', left: 1202, top: BOTTOM_Y[0], right: 1349, bottom: BOTTOM_Y[1] },
    );
    return keys;
}

function buildLayout(rowLabels: string[][], toggleKeyId: string): KeyLayout {
    const keys = buildKeys(rowLabels);
    const charKeys = new Map<string, string>();
    for (let row = 0; row < rowLabels.length; row += 1) {
        for (let col = 0; col < rowLabels[row].length; col += 1) {
            const label = rowLabels[row][col];
            if (label.length === 1) {
                charKeys.set(label, standardKeyId(row, col));
            }
        }
    }
    charKeys.set(' ', 'space');
    if (rowLabels === SYMBOL_ROW_LABELS) {
        charKeys.set('.', 'bottom_period');
        charKeys.set(',', 'bottom7');
    } else {
        charKeys.set('-', 'bottom_period');
        charKeys.set('_', 'bottom7');
    }
    return { keys, charKeys, toggleKeyId };
}

const LETTER_LAYOUT = buildLayout(LETTER_ROW_LABELS, '?123');
const SYMBOL_LAYOUT = buildLayout(SYMBOL_ROW_LABELS, 'ABC');

function layoutForPage(page: KeyboardPage): KeyLayout {
    return page === 'letters' ? LETTER_LAYOUT : SYMBOL_LAYOUT;
}

function keyBounds(key: KeyDef): FocusRect {
    return { left: key.left, top: key.top, right: key.right, bottom: key.bottom };
}

function centerOf(rect: FocusRect): { x: number; y: number } {
    return {
        x: Math.round((rect.left + rect.right) / 2),
        y: Math.round((rect.top + rect.bottom) / 2),
    };
}

function overlapsVertically(left: FocusRect, right: FocusRect): boolean {
    return Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top) > 20;
}

function keyFromRect(page: KeyboardPage, rect: FocusRect): KeyDef | null {
    const layout = layoutForPage(page);
    const center = centerOf(rect);
    let best: KeyDef | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const key of layout.keys) {
        const keyCenter = centerOf(keyBounds(key));
        const distance = Math.abs(keyCenter.x - center.x) + Math.abs(keyCenter.y - center.y);
        if (distance < bestDistance) {
            bestDistance = distance;
            best = key;
        }
    }
    return bestDistance <= 45 ? best : null;
}

function keyById(page: KeyboardPage, id: string): KeyDef {
    const key = layoutForPage(page).keys.find((candidate) => candidate.id === id);
    if (key === undefined) {
        throw new Error(`Unknown keyboard key ${id} on ${page} page`);
    }
    return key;
}

function keyAtLabel(page: KeyboardPage, label: string): KeyDef {
    const layout = layoutForPage(page);
    for (let row = 0; row < (page === 'letters' ? LETTER_ROW_LABELS.length : SYMBOL_ROW_LABELS.length); row += 1) {
        const rowLabels = page === 'letters' ? LETTER_ROW_LABELS[row] : SYMBOL_ROW_LABELS[row];
        const col = rowLabels.indexOf(label);
        if (col !== -1) {
            return keyById(page, standardKeyId(row, col));
        }
    }
    throw new Error(`No key labeled "${label}" on ${page} page`);
}

function neighborKey(page: KeyboardPage, from: KeyDef, direction: DpadDirection): KeyDef | null {
    const keys = layoutForPage(page).keys;
    const fromCenter = centerOf(keyBounds(from));
    const fromRect = keyBounds(from);
    let best: KeyDef | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const candidate of keys) {
        if (candidate.id === from.id) {
            continue;
        }
        const candidateRect = keyBounds(candidate);
        const candidateCenter = centerOf(candidateRect);
        const dx = candidateCenter.x - fromCenter.x;
        const dy = candidateCenter.y - fromCenter.y;

        if (direction === 'LEFT' || direction === 'RIGHT') {
            if (!overlapsVertically(fromRect, candidateRect)) {
                continue;
            }
            if (direction === 'LEFT' ? dx >= -8 : dx <= 8) {
                continue;
            }
            const score = Math.abs(dx);
            if (score < bestScore) {
                bestScore = score;
                best = candidate;
            }
        } else {
            if (direction === 'UP' ? dy >= -8 : dy <= 8) {
                continue;
            }
            const containsX = fromCenter.x >= candidateRect.left && fromCenter.x <= candidateRect.right;
            const score = Math.abs(dy) * 10 + Math.abs(dx) - (containsX ? 5 : 0);
            if (score < bestScore) {
                bestScore = score;
                best = candidate;
            }
        }
    }
    return best;
}

function pathBetweenKeys(page: KeyboardPage, fromId: string, toId: string): DpadDirection[] | null {
    if (fromId === toId) {
        return [];
    }
    const start = keyById(page, fromId);
    const queue: { key: KeyDef; path: DpadDirection[] }[] = [{ key: start, path: [] }];
    const visited = new Set<string>([start.id]);
    while (queue.length > 0) {
        const current = queue.shift();
        if (current === undefined) {
            break;
        }
        for (const direction of DpadDirections) {
            const next = neighborKey(page, current.key, direction);
            if (next === null || visited.has(next.id)) {
                continue;
            }
            const path = [...current.path, direction];
            if (next.id === toId) {
                return path;
            }
            visited.add(next.id);
            queue.push({ key: next, path });
        }
    }
    return null;
}

async function detectFocusedKeyRect(png: Buffer): Promise<FocusRect | null> {
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    const channels = info.channels;
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = -1;
    let maxY = -1;
    let count = 0;
    const startX = Math.max(KEYBOARD_MIN_X, 0);
    const endX = Math.min(KEYBOARD_MAX_X, info.width);
    const startY = Math.max(KEYBOARD_MIN_Y, 0);
    const endY = Math.min(KEYBOARD_MAX_Y, info.height);
    for (let y = startY; y < endY; y += 2) {
        for (let x = startX; x < endX; x += 2) {
            const offset = (y * info.width + x) * channels;
            const red = data[offset];
            const green = data[offset + 1];
            const blue = data[offset + 2];
            if (red >= FOCUSED_PIXEL_THRESHOLD && green >= FOCUSED_PIXEL_THRESHOLD
                && blue >= FOCUSED_PIXEL_THRESHOLD) {
                count += 1;
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, y);
            }
        }
    }
    if (count === 0 || maxX < minX || maxY < minY) {
        return null;
    }
    if (maxX - minX < FOCUSED_KEY_MIN_WIDTH || maxY - minY < FOCUSED_KEY_MIN_HEIGHT) {
        return null;
    }
    return { left: minX, top: minY, right: maxX, bottom: maxY };
}

const PAGE_SIGNATURE_KEYS: { id: string; threshold: number }[] = [
    { id: 'r2c8', threshold: 80 },
    { id: 'r1c0', threshold: 260 },
];

async function detectKeyboardPage(png: Buffer): Promise<KeyboardPage | null> {
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    const channels = info.channels;
    for (const candidate of PAGE_SIGNATURE_KEYS) {
        const key = keyById('letters', candidate.id);
        let count = 0;
        for (let y = key.top + 5; y < key.bottom - 5; y += 1) {
            for (let x = key.left + 5; x < key.right - 5; x += 1) {
                const offset = (y * info.width + x) * channels;
                if (data[offset] >= 150 && data[offset + 1] >= 150 && data[offset + 2] >= 150) {
                    count += 1;
                }
            }
        }
        if (count > 700) {
            continue;
        }
        return count >= candidate.threshold ? 'symbols' : 'letters';
    }
    return null;
}

async function focusedKey(
    driver: AndroidDriver,
    page: KeyboardPage
): Promise<{ page: KeyboardPage; key: KeyDef } | null> {
    const png = driver.screenshotBuffer();
    const detectedPage = await detectKeyboardPage(png);
    const activePage = detectedPage ?? page;
    const rect = await detectFocusedKeyRect(png);
    if (rect === null) {
        return null;
    }
    const key = keyFromRect(activePage, rect);
    return key === null ? null : { page: activePage, key };
}

class KeyboardController {
    page: KeyboardPage = 'letters';
    currentKeyId: string | null = null;

    constructor(private readonly driver: AndroidDriver, initialPage: KeyboardPage = 'letters') {
        this.page = initialPage;
    }

    async resync(): Promise<void> {
        for (let attempt = 0; attempt < 8; attempt += 1) {
            const state = await focusedKey(this.driver, this.page);
            if (state !== null) {
                this.page = state.page;
                this.currentKeyId = state.key.id;
                return;
            }
            this.driver.pressTvKey(attempt % 2 === 0 ? 'KEYCODE_DPAD_DOWN' : 'KEYCODE_DPAD_RIGHT');
            await this.driver.sleep(80);
        }
        throw new Error(`TV on-screen keyboard (${this.page}) is not visible or no keyboard key has focus`);
    }

    async ensurePage(targetPage: KeyboardPage): Promise<void> {
        if (this.page === targetPage) {
            return;
        }
        await this.moveToKey('bottom0');
        this.driver.pressTvKey('KEYCODE_DPAD_CENTER');
        await this.driver.sleep(220);
        this.page = targetPage;
        this.currentKeyId = null;
        await this.resync();
    }

    async moveToKey(targetId: string): Promise<void> {
        if (this.currentKeyId === null) {
            await this.resync();
        }
        if (this.currentKeyId === targetId) {
            return;
        }
        const path = pathBetweenKeys(this.page, this.currentKeyId, targetId);
        if (path === null) {
            throw new Error(`No D-pad path from ${this.currentKeyId} to ${targetId} on ${this.page} keyboard`);
        }
        this.driver.pressTvKeys(path.map((direction) => `KEYCODE_DPAD_${direction}`));
        this.currentKeyId = targetId;
        await this.driver.sleep(35);
    }

    async selectKey(targetId: string): Promise<void> {
        if (this.currentKeyId === null) {
            await this.resync();
        }
        const path = this.currentKeyId === targetId
            ? []
            : pathBetweenKeys(this.page, this.currentKeyId, targetId);
        if (path === null) {
            throw new Error(`No D-pad path from ${this.currentKeyId} to ${targetId} on ${this.page} keyboard`);
        }
        this.driver.pressTvKeys([
            ...path.map((direction) => `KEYCODE_DPAD_${direction}`),
            'KEYCODE_DPAD_CENTER',
        ]);
        this.currentKeyId = targetId;
        await this.driver.sleep(40);
    }

    async pressFocusedCenter(count: number): Promise<void> {
        this.driver.pressTvKeys(Array.from({ length: count }, () => 'KEYCODE_DPAD_CENTER'));
        await this.driver.sleep(60);
    }

    async type(text: string): Promise<void> {
        if (this.currentKeyId === null) {
            await this.resync();
        }
        let pending: string[] = [];
        const flush = async (): Promise<void> => {
            if (pending.length === 0) {
                return;
            }
            this.driver.pressTvKeys(pending);
            pending = [];
            await this.driver.sleep(120);
        };
        for (const character of text) {
            if (/[A-Z]/.test(character)) {
                await flush();
                await this.ensurePage('letters');
                await this.selectKey('r2c0');
                this.currentKeyId = null;
                await this.resync();
                const lowerId = keyForChar('letters', character.toLowerCase());
                await this.moveToKey(lowerId);
                const path = pathBetweenKeys(this.page, this.currentKeyId ?? lowerId, lowerId);
                // selectKey flushes path+center; use it directly after resync.
                await this.selectKey(lowerId);
                continue;
            }
            const targetPage: KeyboardPage = /[a-z]/.test(character) ? 'letters' : 'symbols';
            if (this.page !== targetPage) {
                await flush();
                await this.ensurePage(targetPage);
            }
            const targetId = keyForChar(targetPage, character);
            if (this.currentKeyId === null) {
                await this.resync();
            }
            const path = this.currentKeyId === targetId
                ? []
                : pathBetweenKeys(this.page, this.currentKeyId, targetId);
            if (path === null) {
                throw new Error(`No D-pad path from ${this.currentKeyId} to ${targetId} on ${this.page} keyboard`);
            }
            pending.push(...path.map((direction) => `KEYCODE_DPAD_${direction}`));
            pending.push('KEYCODE_DPAD_CENTER');
            this.currentKeyId = targetId;
        }
        await flush();
        this.currentKeyId = null;
    }
}

function keyForChar(page: KeyboardPage, character: string): string {
    const layout = layoutForPage(page);
    const id = layout.charKeys.get(character);
    if (id === undefined) {
        throw new Error(`Character "${character}" is not mapped on the ${page} keyboard page`);
    }
    return id;
}

function boundsCenterInside(node: UiNode, container: UiNode): boolean {
    const center = centerOf(node.bounds);
    return center.x >= container.bounds.left
        && center.x <= container.bounds.right
        && center.y >= container.bounds.top
        && center.y <= container.bounds.bottom;
}

function focusableOwner(nodes: UiNode[], target: UiNode): UiNode {
    if (target.focusable || target.clickable) {
        return target;
    }
    let best: UiNode | null = null;
    let bestArea = Number.POSITIVE_INFINITY;
    for (const node of nodes) {
        if (!node.focusable && !node.clickable) {
            continue;
        }
        if (!boundsCenterInside(target, node)) {
            continue;
        }
        const area = (node.bounds.right - node.bounds.left) * (node.bounds.bottom - node.bounds.top);
        if (area < bestArea) {
            bestArea = area;
            best = node;
        }
    }
    return best ?? target;
}

function sameBounds(left: UiNode, right: UiNode): boolean {
    return Math.abs(left.bounds.left - right.bounds.left) <= 3
        && Math.abs(left.bounds.top - right.bounds.top) <= 3
        && Math.abs(left.bounds.right - right.bounds.right) <= 3
        && Math.abs(left.bounds.bottom - right.bounds.bottom) <= 3;
}

export function isNodeFocused(nodes: UiNode[], target: UiNode): boolean {
    if (target.focused) {
        return true;
    }
    const owner = focusableOwner(nodes, target);
    return nodes.some((node) => node.focused && sameBounds(node, owner));
}

export async function waitForAppNode(
    driver: AndroidDriver,
    predicate: FocusablePredicate,
    description: string,
    timeoutMs = 15_000
): Promise<UiNode> {
    const result = await driver.waitFor(
        (nodes, snapshot) => predicate(nodes, snapshot),
        { description, timeoutMs }
    );
    return result.node;
}

function orderedDirections(focused: UiNode, target: UiNode): DpadDirection[] {
    const focusedCenter = centerOf(focused.bounds);
    const targetCenter = centerOf(target.bounds);
    const dx = targetCenter.x - focusedCenter.x;
    const dy = targetCenter.y - focusedCenter.y;
    const vertical: DpadDirection = dy >= 0 ? 'DOWN' : 'UP';
    const horizontal: DpadDirection = dx >= 0 ? 'RIGHT' : 'LEFT';
    const oppositeVertical: DpadDirection = dy >= 0 ? 'UP' : 'DOWN';
    const oppositeHorizontal: DpadDirection = dx >= 0 ? 'LEFT' : 'RIGHT';
    if (Math.abs(dy) > 30) {
        return [vertical, horizontal, oppositeHorizontal, oppositeVertical];
    }
    return [horizontal, vertical, oppositeVertical, oppositeHorizontal];
}

export async function focusAppNode(
    driver: AndroidDriver,
    predicate: FocusablePredicate,
    description: string,
    timeoutMs = 15_000
): Promise<UiNode> {
    if (!driver.isTvMode) {
        return waitForAppNode(driver, predicate, description, timeoutMs);
    }
    const initial = await driver.waitFor(
        (nodes, snapshot) => predicate(nodes, snapshot),
        { description, timeoutMs }
    );
    if (isNodeFocused(initial.snapshot.nodes, initial.node)) {
        return initial.node;
    }
    let blockedDirections = new Set<DpadDirection>();
    let snapshot: UiSnapshot = initial.snapshot;
    for (let step = 0; step < 80; step += 1) {
        const target = predicate(snapshot.nodes, snapshot);
        if (target === null) {
            throw new Error(`Target "${description}" disappeared while moving TV Remote focus`);
        }
        if (isNodeFocused(snapshot.nodes, target)) {
            return target;
        }
        if (driver.inputMethodShown()) {
            driver.pressTvKey('KEYCODE_BACK');
            for (let attempt = 0; attempt < 20; attempt += 1) {
                await driver.sleep(100);
                if (!driver.inputMethodShown()) {
                    break;
                }
            }
            snapshot = await driver.dumpUi();
            continue;
        }
        const targetOwner = focusableOwner(snapshot.nodes, target);
        const focused = findNode(snapshot.nodes, (node) => node.focused);
        if (focused === null) {
            driver.pressTvKey('KEYCODE_DPAD_DOWN');
            await driver.sleep(80);
            snapshot = await driver.dumpUi();
            continue;
        }
        const signature = `${focused.bounds.left},${focused.bounds.top},${focused.bounds.right},${focused.bounds.bottom}`;
        const directions = orderedDirections(focused, targetOwner);
        const direction = directions.find((candidate) => !blockedDirections.has(candidate)) ?? directions[0];
        driver.pressTvKey(`KEYCODE_DPAD_${direction}`);
        await driver.sleep(80);
        snapshot = await driver.dumpUi();
        const afterFocused = findNode(snapshot.nodes, (node) => node.focused);
        if (afterFocused === null) {
            continue;
        }
        const afterSignature = `${afterFocused.bounds.left},${afterFocused.bounds.top},${afterFocused.bounds.right},${afterFocused.bounds.bottom}`;
        if (afterSignature === signature) {
            blockedDirections.add(direction);
            if (blockedDirections.size >= DpadDirections.length) {
                blockedDirections = new Set();
            }
        } else {
            blockedDirections = new Set();
        }
    }
    throw new Error(`Could not focus "${description}" with TV Remote D-pad keys after 80 steps`);
}

export async function activateAppNode(
    driver: AndroidDriver,
    predicate: FocusablePredicate,
    description: string,
    timeoutMs = 15_000
): Promise<void> {
    if (!driver.isTvMode) {
        const node = await waitForAppNode(driver, predicate, description, timeoutMs);
        driver.tapNode(node);
        await driver.sleep(200);
        return;
    }
    await focusAppNode(driver, predicate, description, timeoutMs);
    driver.pressTvKey('KEYCODE_DPAD_CENTER');
    await driver.sleep(200);
}

function textFieldPredicate(index: number): FocusablePredicate {
    return (nodes) => {
        const fields = nodes.filter((node) => node.className.endsWith('EditText'));
        return fields[index] ?? null;
    };
}

export async function replaceTextField(
    driver: AndroidDriver,
    fieldIndex: number,
    value: string,
    description: string,
    dismissKeyboard = true
): Promise<void> {
    const fieldDescription = `${description} field ${fieldIndex + 1}`;
    if (!driver.isTvMode) {
        const field = await waitForAppNode(driver, textFieldPredicate(fieldIndex), fieldDescription);
        driver.tapNode(field);
        const existing = field.text;
        driver.keyevent('KEYCODE_MOVE_END');
        for (let index = 0; index < existing.length; index += 1) {
            driver.keyevent('KEYCODE_DEL');
        }
        driver.typeText(value);
        return;
    }

    const fieldNode = await focusAppNode(driver, textFieldPredicate(fieldIndex), fieldDescription);
    await driver.sleep(250);
    if (!driver.inputMethodShown()) {
        driver.pressTvKey('KEYCODE_DPAD_CENTER');
    }
    for (let attempt = 0; attempt < 20; attempt += 1) {
        await driver.sleep(150);
        if (driver.inputMethodShown()) {
            break;
        }
        if (attempt === 19) {
            throw new Error(`TV on-screen keyboard did not open for ${fieldDescription}`);
        }
    }

    const controller = new KeyboardController(driver);
    await controller.resync();
    const existingLength = fieldNode.text.length;
    if (existingLength > 0) {
        await controller.moveToKey('cursor_right');
        await controller.pressFocusedCenter(existingLength + 1);
        await controller.moveToKey(keyAtLabel(controller.page, 'backspace').id);
        await controller.pressFocusedCenter(existingLength);
    }

    await controller.type(value);
    const typed = await waitForAppNode(driver, textFieldPredicate(fieldIndex), fieldDescription);
    if (typed.text !== value) {
        throw new Error(
            `TV on-screen keyboard entered "${typed.text}" for ${fieldDescription}, expected "${value}"`
        );
    }
    if (!dismissKeyboard) {
        return;
    }

    driver.pressTvKey('KEYCODE_BACK');
    for (let attempt = 0; attempt < 20; attempt += 1) {
        await driver.sleep(100);
        if (!driver.inputMethodShown()) {
            return;
        }
    }
    throw new Error(`TV on-screen keyboard did not dismiss for ${fieldDescription}`);
}

export function keyboardKeyAt(label: string, page: KeyboardPage = 'letters'): KeyDef {
    return keyAtLabel(page, label);
}

export function focusedKeyBoundsForTest(pngBuffer: Buffer): Promise<FocusRect | null> {
    return detectFocusedKeyRect(pngBuffer);
}

export function keyboardPathForTest(fromId: string, toId: string, page: KeyboardPage): DpadDirection[] | null {
    return pathBetweenKeys(page, fromId, toId);
}

export function keyboardLayoutForTest(page: KeyboardPage): KeyLayout {
    return layoutForPage(page);
}
