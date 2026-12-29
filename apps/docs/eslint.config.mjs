// @ts-check
import shaunburdick from 'eslint-config-shaunburdick';

export default [
    ...shaunburdick.config.js,
    ...shaunburdick.config.ts,
    {
        name: 'docs/vitepress-overrides',
        files: ['.vitepress/**/*.ts', '.vitepress/**/*.vue'],
        rules: {
            // Allow unused vars prefixed with underscore
            '@typescript-eslint/no-unused-vars': [
                'error',
                {
                    argsIgnorePattern: '^_',
                    varsIgnorePattern: '^_',
                },
            ],
            // Allow any types in config files (they're simple and VitePress-specific)
            '@typescript-eslint/no-explicit-any': 'off',
            // VitePress uses path strings like '/getting-started/' as object keys in config
            '@typescript-eslint/naming-convention': 'off',
            // VitePress module resolution handled by build system
            'import-x/no-unresolved': ['error', { ignore: ['^vitepress'] }],
        },
    },
    {
        name: 'docs/scripts-overrides',
        files: ['scripts/**/*.tsx'],
        languageOptions: {
            globals: {
                process: 'readonly',
                console: 'readonly',
            },
        },
        rules: {
            'no-console': 'off',
            // Renderer runs from the repo root against web-workspace deps
            // and imports apps/web sources across the workspace boundary.
            'import-x/no-extraneous-dependencies': 'off',
            'import-x/no-unresolved': 'off',
        },
    },
    {
        ignores: [
            '.vitepress/cache/**/*',
            '.vitepress/dist/**/*',
            'node_modules/**/*',
        ],
    }
];
