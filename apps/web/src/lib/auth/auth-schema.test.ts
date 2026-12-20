import { describe, expect, it } from 'vitest';
import { auth } from './auth';

describe('Better-Auth Drizzle schema', () => {
    it('accepts an auth request without a schema mismatch', async () => {
        const response = await auth.handler(
            new Request('http://localhost:3000/api/auth/ok'),
        );

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ ok: true });
    });
});
