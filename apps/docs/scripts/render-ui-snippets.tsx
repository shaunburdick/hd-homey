/**
 * Renders real apps/web components with fixture props to static HTML in
 * .vitepress/ui-snippets/ at docs-build time. Run from the repo root with
 * tsx and the web tsconfig so the @/ alias resolves (see contributing docs).
 */
process.env.TZ ??= 'UTC';

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const here = dirname(fileURLToPath(import.meta.url));
const snippetsDir = resolve(here, '../.vitepress/ui-snippets');

const NOW_MS = Date.parse('2026-01-15T20:15:00Z');
const MS_PER_SECOND = 1000;
const NOW_S = Math.floor(NOW_MS / MS_PER_SECOND);
const GUIDE_SHIFT_S = 900;
const GUIDE_NEXT_END_S = 4500;
const FIXTURE_SS = 83;
const FIXTURE_SNQ = 55;
const FIXTURE_SEQ = 100;

async function renderChannelCard(): Promise<string> {
    const { ChannelCard } = await import('../../web/src/components/ChannelCard');
    const channel = {
        id: 5,
        guideNumber: '5.1',
        guideName: 'EXAMPLE',
        url: 'http://192.0.2.10:5004/auto/v5.1',
        hd: 1,
        videoCodec: 'mpeg2video',
        audioCodec: 'ac3',
        fk_tuner: 1,
        isFavorite: true,
        isHidden: false,
    };
    return renderToStaticMarkup(
        <ChannelCard
            channel={channel}
            tunerId={1}
            isPending={false}
            onFavorite={() => null}
            onHidden={() => null}
        />,
    );
}

async function renderGuideLines(): Promise<string> {
    const { NowNextLines } = await import('../../web/src/components/GuideLines');
    const { resolveNowNext } = await import('../../web/src/lib/guide/now-next');
    const resolved = resolveNowNext(
        {
            now: {
                title: 'Evening News at Six',
                start: NOW_S - GUIDE_SHIFT_S,
                stop: NOW_S + GUIDE_SHIFT_S,
            },
            next: {
                title: 'Prime Time Drama',
                start: NOW_S + GUIDE_SHIFT_S,
                stop: NOW_S + GUIDE_NEXT_END_S,
            },
        },
        NOW_MS,
    );
    if (resolved === null) {
        throw new Error('resolveNowNext returned null for fixture');
    }
    return renderToStaticMarkup(<NowNextLines resolved={resolved} />);
}

async function renderSignalGauges(): Promise<string> {
    const { SignalGauge } = await import('../../web/src/components/signal/SignalGauge');
    return renderToStaticMarkup(
        <div className="signal-status-card-gauges">
            <SignalGauge label="SS" value={FIXTURE_SS} metric="SS" />
            <SignalGauge label="SNQ" value={FIXTURE_SNQ} metric="SNQ" />
            <SignalGauge label="SEQ" value={FIXTURE_SEQ} metric="SEQ" />
        </div>,
    );
}

const RENDERERS: { name: string; render: () => Promise<string> }[] = [
    { name: 'channel-card', render: renderChannelCard },
    { name: 'guide-lines', render: renderGuideLines },
    { name: 'signal-gauges', render: renderSignalGauges },
];

async function main(): Promise<void> {
    mkdirSync(snippetsDir, { recursive: true });
    const failures: string[] = [];

    for (const { name, render } of RENDERERS) {
        try {
            const html = await render();
            writeFileSync(resolve(snippetsDir, `${name}.html`), `${html}\n`, 'utf8');
            console.log(`rendered ${name} (${html.length} bytes)`);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            failures.push(`${name}: ${message}`);
            console.log(`FAILED ${name}: ${message}`);
        }
    }

    if (failures.length > 0) {
        process.exitCode = 1;
    }
}

await main();
