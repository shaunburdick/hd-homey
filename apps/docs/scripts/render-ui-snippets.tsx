/**
 * Build-time UI snippet renderer: server-renders real apps/web components
 * with fixture props to static HTML under .vitepress/ui-snippets/.
 * Run from the repo root: node_modules/.bin/tsx --tsconfig apps/web/tsconfig.json apps/docs/scripts/render-ui-snippets.tsx
 * Requires the monorepo install (react/react-dom/tsx are web-workspace deps, not docs deps).
 */
process.env.TZ ??= 'UTC';

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const here = dirname(fileURLToPath(import.meta.url));
const snippetsDir = resolve(here, '../.vitepress/ui-snippets');
const webGlobalsCss = resolve(here, '../../web/src/app/globals.css');
const previewOut = process.env.UI_PREVIEW_OUT ?? '/tmp/opencode/ui-prototype.html';

const NOW_MS = Date.UTC(2026, 0, 15, 20, 15, 0);
const NOW_S = Math.floor(NOW_MS / 1000);

interface Snippet {
    name: string;
    html: string;
}

async function renderCard(): Promise<string> {
    const { Card } = await import('../../web/src/components/Card');
    return renderToStaticMarkup(
        <Card>
            <h3 style={{ marginTop: 0 }}>Example card</h3>
            <p style={{ marginBottom: 0 }}>
                Real Card component rendered at docs-build time with fixture content.
            </p>
        </Card>,
    );
}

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
            onFavorite={() => undefined}
            onHidden={() => undefined}
        />,
    );
}

async function renderGuideLines(): Promise<string> {
    const { NowNextLines } = await import('../../web/src/components/GuideLines');
    const { resolveNowNext } = await import('../../web/src/lib/guide/now-next');
    const resolved = resolveNowNext(
        {
            now: { title: 'Evening News at Six', start: NOW_S - 900, stop: NOW_S + 900 },
            next: { title: 'Prime Time Drama', start: NOW_S + 900, stop: NOW_S + 4500 },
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
            <SignalGauge label="SS" value={83} metric="SS" />
            <SignalGauge label="SNQ" value={55} metric="SNQ" />
            <SignalGauge label="SEQ" value={100} metric="SEQ" />
        </div>,
    );
}

const RENDERERS: Array<{ name: string; render: () => Promise<string> }> = [
    { name: 'card', render: renderCard },
    { name: 'channel-card', render: renderChannelCard },
    { name: 'guide-lines', render: renderGuideLines },
    { name: 'signal-gauges', render: renderSignalGauges },
];

async function main(): Promise<void> {
    mkdirSync(snippetsDir, { recursive: true });
    const snippets: Snippet[] = [];
    const failures: string[] = [];

    for (const { name, render } of RENDERERS) {
        try {
            const html = await render();
            writeFileSync(resolve(snippetsDir, `${name}.html`), `${html}\n`, 'utf8');
            snippets.push({ name, html });
            console.log(`rendered ${name} (${html.length} bytes)`);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            failures.push(`${name}: ${message}`);
            console.log(`FAILED ${name}: ${message}`);
        }
    }

    const globalsCss = readFileSync(webGlobalsCss, 'utf8').replace(
        /@import[^;]+;/,
        '/* new.css import omitted in preview; tokens and component classes below are from globals.css verbatim */',
    );
    const sections = snippets
        .map(
            (snippet) =>
                `<section><h2>${snippet.name}</h2><div class="preview-box">${snippet.html}</div></section>`,
        )
        .join('\n');
    const preview = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>HD Homey UI snippet prototype</title>
<style>
${globalsCss}
body { font-family: var(--font-family); padding: var(--space-6); }
.preview-box { background: var(--color-bg-primary); border: 1px dashed var(--color-border); border-radius: var(--radius-md); padding: var(--space-4); }
</style>
</head>
<body>
<h1>HD Homey UI snippets (build-time SSR prototype)</h1>
${sections}
${failures.length > 0 ? `<section><h2>Failures</h2><pre>${failures.join('\n')}</pre></section>` : ''}
</body>
</html>
`;
    mkdirSync(dirname(previewOut), { recursive: true });
    writeFileSync(previewOut, preview, 'utf8');
    console.log(`preview written to ${previewOut} (${preview.length} bytes)`);
    if (failures.length > 0) {
        console.log(`failures: ${failures.length}`);
    }
}

await main();
