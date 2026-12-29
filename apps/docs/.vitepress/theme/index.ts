// https://vitepress.dev/guide/custom-theme
import { h } from 'vue';
import type { Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme';
import cardHtml from '../ui-snippets/card.html?raw';
import channelCardHtml from '../ui-snippets/channel-card.html?raw';
import guideLinesHtml from '../ui-snippets/guide-lines.html?raw';
import signalGaugesHtml from '../ui-snippets/signal-gauges.html?raw';
import './style.css';

/**
 * Static HTML rendered from real apps/web components at docs-build time
 * (apps/docs/scripts/render-ui-snippets.tsx → .vitepress/ui-snippets/*.html).
 * Used as <UiSnippet name="…" /> in Markdown. Buttons/links inside a
 * snippet are inert in the published docs.
 */
const SNIPPETS: Record<string, string> = {
    card: cardHtml,
    'channel-card': channelCardHtml,
    'guide-lines': guideLinesHtml,
    'signal-gauges': signalGaugesHtml,
};

const UiSnippet = (props: { name: string }) =>
    h('div', { class: 'ui-snippet', innerHTML: SNIPPETS[props.name] ?? '' });

export default {
    extends: DefaultTheme,
    Layout: () => {
        return h(DefaultTheme.Layout, null, {
            // https://vitepress.dev/guide/extending-default-theme#layout-slots
        });
    },
    enhanceApp({ app }) {
        app.component('UiSnippet', UiSnippet);
    }
} satisfies Theme;
