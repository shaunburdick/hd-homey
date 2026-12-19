import assert from 'node:assert/strict';
import {
    check,
    cookieHeader,
    extractPlaylistKey,
    playlistPath,
    publicRequest,
    restartWithNewSecret,
    setOwnerActive,
    smokeConfig,
    streamPath,
} from './smoke-m3u-fixtures';
import type { SmokeContext } from './smoke-m3u-fixtures';

async function deactivateOwner(context: SmokeContext): Promise<void> {
    await check({
        name: 'Owner is deactivated in the temporary SQLite database',
        run: async () => {
            setOwnerActive(context, false);
        },
    });
}

async function rejectInactiveOwnerPlaylist(context: SmokeContext): Promise<void> {
    await check({
        name: 'Inactive owner playlist key is rejected with HTTP 403',
        run: async () => {
            const response = await publicRequest({
                context,
                path: playlistPath(context.playlistKey),
            });
            assert.equal(response.status, smokeConfig.http.forbidden, 'Inactive owner playlist did not get HTTP 403');
        },
    });
}

async function rejectInactiveOwnerStream(context: SmokeContext): Promise<void> {
    await check({
        name: 'Inactive owner stream key is rejected with HTTP 403',
        run: async () => {
            const response = await publicRequest({
                context,
                path: streamPath(smokeConfig.channelIds.hidden, context.playlistKey),
            });
            assert.equal(response.status, smokeConfig.http.forbidden, 'Inactive owner stream did not get HTTP 403');
        },
    });
}

async function signInAfterSecretChange(context: SmokeContext): Promise<void> {
    await check({
        name: 'User signs in again after AUTH_SECRET changes',
        run: async () => {
            const response = await publicRequest({
                context,
                path: '/api/auth/sign-in/username',
                init: {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        origin: context.origin,
                    },
                    body: JSON.stringify({
                        username: smokeConfig.username,
                        password: smokeConfig.password,
                    }),
                },
            });
            assert.equal(response.status, smokeConfig.http.ok, 'Sign-in after AUTH_SECRET change failed');
            context.sessionCookie = cookieHeader(response);
            assert.notEqual(context.sessionCookie, '', 'Re-sign-in did not set a session cookie');
        },
    });
}

async function rejectOldPlaylistKey(context: SmokeContext): Promise<void> {
    await check({
        name: 'Old playlist key is rejected after AUTH_SECRET changes',
        run: async () => {
            const response = await publicRequest({
                context,
                path: playlistPath(context.playlistKey),
            });
            assert.equal(response.status, smokeConfig.http.forbidden, 'Old playlist key did not return HTTP 403');
        },
    });
}

async function rejectOldStreamKey(context: SmokeContext): Promise<void> {
    await check({
        name: 'Old stream key is rejected after AUTH_SECRET changes',
        run: async () => {
            const response = await publicRequest({
                context,
                path: streamPath(smokeConfig.channelIds.hidden, context.playlistKey),
            });
            assert.equal(response.status, smokeConfig.http.forbidden, 'Old stream key did not return HTTP 403');
        },
    });
}

async function recoverOwnerKey(context: SmokeContext): Promise<void> {
    await check({
        name: 'Settings provisions a different key after AUTH_SECRET changes',
        run: async () => {
            const response = await publicRequest({
                context,
                cookie: context.sessionCookie,
                path: '/settings/playlist-key',
            });
            const html = await response.text();
            assert.equal(response.status, smokeConfig.http.ok, 'Settings did not return HTTP 200 after secret change');
            const newKey = extractPlaylistKey(html);
            assert.ok(newKey !== null, 'Settings did not display a replacement key');
            assert.ok(newKey !== context.playlistKey, 'Replacement key matched the revoked key');
            context.replacementKey = newKey;
        },
    });
}

async function acceptReplacementKey(context: SmokeContext): Promise<void> {
    await check({
        name: 'Replacement key authorizes a playlist after AUTH_SECRET changes',
        run: async () => {
            const response = await publicRequest({
                context,
                path: playlistPath(context.replacementKey),
            });
            assert.equal(response.status, smokeConfig.http.ok, 'Replacement key did not return HTTP 200');
        },
    });
}

export async function verifyKeyLifecycle(context: SmokeContext): Promise<void> {
    await deactivateOwner(context);
    await rejectInactiveOwnerPlaylist(context);
    await rejectInactiveOwnerStream(context);
    setOwnerActive(context, true);
    await restartWithNewSecret(context);
    await signInAfterSecretChange(context);
    await rejectOldPlaylistKey(context);
    await rejectOldStreamKey(context);
    await recoverOwnerKey(context);
    await acceptReplacementKey(context);
}
