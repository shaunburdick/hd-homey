import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/logger', () => ({
    default: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    },
}));

// Distinctive sentinel so a revert to logging the raw Config is caught,
// even if someone later renames AUTH_SECRET's use elsewhere.
// vi.hoisted because the vi.mock factory below is hoisted above it.
const { AUTH_SECRET_VALUE } = vi.hoisted(() => ({
    AUTH_SECRET_VALUE: 'super-secret-do-not-log-auth-secret-sentinel',
}));

vi.mock('@/lib/config', () => ({
    default: {
        DB_PATH: ':memory:',
        PROXY_HOST: 'https://hd-homey.example.com',
        AUTH_SECRET: AUTH_SECRET_VALUE,
        AUTH_BASE_URL: 'http://localhost:3000',
        BASE_PATH: '',
        streamTokenExpiry: 43200,
    },
}));

vi.mock('@/lib/database/db', () => ({
    getDb: vi.fn(),
}));

vi.mock('@/lib/database/schema', () => ({
    user: {},
}));

vi.mock('@/lib/transcoding/ffmpeg', () => ({
    detectFFmpeg: vi.fn(),
}));

vi.mock('@/lib/settings', () => ({
    getTranscodingSettings: vi.fn(),
    updateTranscodingSettings: vi.fn(),
}));

import { logStartupConfig, run } from './instrumentation-node';
import Logger from '@/lib/logger';
import Config from '@/lib/config';

function allLoggedText(): string {
    const calls = [
        ...(Logger.info as ReturnType<typeof vi.fn>).mock.calls,
        ...(Logger.warn as ReturnType<typeof vi.fn>).mock.calls,
        ...(Logger.error as ReturnType<typeof vi.fn>).mock.calls,
    ];
    return JSON.stringify(calls);
}

describe('startup config logging', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('must not emit AUTH_SECRET in the startup config log', () => {
        logStartupConfig();

        expect(Logger.info).toHaveBeenCalled();
        expect(allLoggedText()).not.toContain(AUTH_SECRET_VALUE);
    });

    it('redacts the secret field with a placeholder', () => {
        logStartupConfig();

        expect(allLoggedText()).toContain('[REDACTED]');
        expect(allLoggedText()).toContain('AUTH_SECRET');
    });

    it('logs an allowlist that does not include values derived from secrets', () => {
        logStartupConfig();

        const call = (Logger.info as ReturnType<typeof vi.fn>).mock.calls[0];
        const logged = call[1] as Record<string, unknown>;

        // Only the allowlisted non-secret fields are present
        expect(Object.keys(logged).sort()).toEqual([
            'AUTH_BASE_URL',
            'AUTH_SECRET',
            'BASE_PATH',
            'DB_PATH',
            'PROXY_HOST',
            'streamTokenExpiry',
        ]);
    });

    it('startup run() logs the redacted config, not the raw Config object', async () => {
        const { getDb } = await import('@/lib/database/db');
        vi.mocked(getDb).mockResolvedValue({
            select: vi.fn().mockReturnThis(),
            from: vi.fn().mockResolvedValue([{ count: 0 }]),
        } as never);

        await run();

        const logged = allLoggedText();
        expect(logged).toContain('Starting App with the following config');
        expect(logged).not.toContain(AUTH_SECRET_VALUE);
        // The raw Config object must not be logged: its sentinel secret value
        // would appear if it were
        expect(logged).not.toContain(Config.AUTH_SECRET);
    });
});
