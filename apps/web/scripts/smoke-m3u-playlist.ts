import assert from 'node:assert/strict';
import {
    check,
    cookieHeader,
    extractPlaylistKey,
    guideNumbers,
    playlistEntries,
    playlistPath,
    publicRequest,
    smokeConfig,
} from './smoke-m3u-fixtures';
import type { SmokeContext } from './smoke-m3u-fixtures';

const SIGNIN_ERROR_BODY_LIMIT = 300;

async function checkSignInPage(context: SmokeContext): Promise<void> {
    await check({
        name: 'Sign-in page served over HTTP with configured base path',
        run: async () => {
            const response = await publicRequest({ context, path: '/users/signin' });
            const html = await response.text();
            assert.equal(response.status, smokeConfig.http.ok, 'Sign-in page did not return HTTP 200');
            assert.ok(
                html.includes(`name="hd-homey-base-path" content="${smokeConfig.basePath}"`),
                'Sign-in page did not render the configured base path',
            );
        },
    });
}

async function signIn(context: SmokeContext): Promise<void> {
    await check({
        name: 'Username sign-in creates an HTTP session cookie',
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
            const body = await response.text();
            assert.equal(
                response.status,
                smokeConfig.http.ok,
                `Username sign-in returned HTTP ${response.status}: ${body.slice(0, SIGNIN_ERROR_BODY_LIMIT)}`,
            );
            context.sessionCookie = cookieHeader(response);
            assert.notEqual(context.sessionCookie, '', 'Sign-in did not set a session cookie');
        },
    });
}

async function loadOwnerKey(context: SmokeContext): Promise<void> {
    await check({
        name: 'Signed-in settings page reveals the owner playlist key',
        run: async () => {
            const response = await publicRequest({
                context,
                cookie: context.sessionCookie,
                path: '/settings/playlist-key',
            });
            const html = await response.text();
            assert.equal(response.status, smokeConfig.http.ok, 'Playlist-key settings did not return HTTP 200');
            const key = extractPlaylistKey(html);
            assert.ok(key !== null, 'Settings page did not contain a 43-character playlist key');
            context.playlistKey = key;
        },
    });
}

async function checkMissingKey(context: SmokeContext): Promise<void> {
    await check({
        name: 'Playlist rejects a missing key with HTTP 401',
        run: async () => {
            const response = await publicRequest({ context, path: playlistPath() });
            assert.equal(response.status, smokeConfig.http.unauthorized, 'Missing key did not return HTTP 401');
        },
    });
}

async function checkInvalidKey(context: SmokeContext): Promise<void> {
    await check({
        name: 'Playlist rejects an invalid key with HTTP 403',
        run: async () => {
            const response = await publicRequest({
                context,
                path: playlistPath('invalid-playlist-key'),
            });
            assert.equal(response.status, smokeConfig.http.forbidden, 'Invalid key did not return HTTP 403');
        },
    });
}

async function loadPlaylist(context: SmokeContext): Promise<void> {
    await check({
        name: 'Valid playlist key returns the required M3U response headers',
        run: async () => {
            const response = await publicRequest({
                context,
                path: playlistPath(context.playlistKey),
            });
            context.playlistBody = await response.text();
            assert.equal(response.status, smokeConfig.http.ok, 'Valid key did not return HTTP 200');
            assert.equal(
                response.headers.get('content-type'),
                'audio/x-mpegurl; charset=utf-8',
                'Playlist Content-Type did not match the contract',
            );
            assert.equal(
                response.headers.get('cache-control'),
                'no-store',
                'Playlist Cache-Control was not no-store',
            );
        },
    });
}

async function checkPlaylistOrder(context: SmokeContext): Promise<void> {
    await check({
        name: 'Playlist starts with #EXTM3U and orders guide numbers numerically',
        run: async () => {
            assert.ok(context.playlistBody.startsWith('#EXTM3U'), 'Playlist does not start with #EXTM3U');
            assert.deepEqual(
                guideNumbers(context.playlistBody),
                [smokeConfig.guideNumbers.hidden, smokeConfig.guideNumbers.ten],
                'Playlist guide entries were not ordered numerically',
            );
        },
    });
}

async function checkMembership(context: SmokeContext): Promise<void> {
    await check({
        name: 'Playlist includes hidden channels and excludes inactive membership',
        run: async () => {
            assert.ok(
                context.playlistBody.includes(`${smokeConfig.guideNumbers.hidden} - Hidden Smoke Station`),
                'User-hidden active channel was missing',
            );
            assert.ok(!context.playlistBody.includes('Inactive Smoke Station'), 'Inactive channel appeared');
            assert.ok(!context.playlistBody.includes('Inactive Tuner Station'), 'Inactive tuner channel appeared');
            context.playlistEntries = playlistEntries(context.playlistBody);
            assert.equal(context.playlistEntries.length, 2, 'Playlist did not contain exactly two stream entries');
        },
    });
}

async function checkProxyUrls(context: SmokeContext): Promise<void> {
    await check({
        name: 'Playlist entries use configured proxy host, base path, and key',
        run: async () => {
            for (const entry of context.playlistEntries) {
                const url = new URL(entry);
                assert.equal(url.origin, smokeConfig.proxyHost, 'Playlist entry used the wrong proxy host');
                assert.ok(
                    url.pathname.startsWith(`${smokeConfig.basePath}/tuners/`),
                    'Playlist entry omitted the configured base path',
                );
                assert.ok(url.searchParams.get('token') === context.playlistKey, 'Playlist entry omitted the key');
            }
        },
    });
}

export async function verifySignInAndPlaylist(context: SmokeContext): Promise<void> {
    await checkSignInPage(context);
    await signIn(context);
    await loadOwnerKey(context);
    await checkMissingKey(context);
    await checkInvalidKey(context);
    await loadPlaylist(context);
    await checkPlaylistOrder(context);
    await checkMembership(context);
    await checkProxyUrls(context);
}
