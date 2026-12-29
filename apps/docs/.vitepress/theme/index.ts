// https://vitepress.dev/guide/custom-theme
import { h } from 'vue';
import type { Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme';
import channelCardHtml from '../ui-snippets/channel-card.html?raw';
import guideLinesHtml from '../ui-snippets/guide-lines.html?raw';
import signalGaugesHtml from '../ui-snippets/signal-gauges.html?raw';
import './style.css';

// Snippets are rendered by scripts/render-ui-snippets.tsx; see contributing docs.
const SNIPPETS: Record<string, string> = {
    'channel-card': channelCardHtml,
    'guide-lines': guideLinesHtml,
    'signal-gauges': signalGaugesHtml,
};

const UiSnippet = (props: { name: string }) =>
    h('div', {
        class: 'ui-snippet',
        inert: true,
        innerHTML: (SNIPPETS[props.name] ?? '').replace(/ href="[^"]*"/g, ''),
    });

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
