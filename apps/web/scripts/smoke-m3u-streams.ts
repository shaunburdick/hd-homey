import assert from 'node:assert/strict';
import {
    check,
    isStreamTokenResponse,
    playlistEntryRequest,
    publicRequest,
    responseBytes,
    smokeConfig,
    streamPath,
} from './smoke-m3u-fixtures';
import type { SmokeContext } from './smoke-m3u-fixtures';

const MILLISECONDS_PER_SECOND = 1000;
const EXPIRY_SAFETY_MS = 1500;

async function checkCookieFreePlayback(context: SmokeContext): Promise<void> {
    await check({
        name: 'Playlist stream plays without a session cookie and reaches /auto/v2.1',
        run: async () => {
            const response = await playlistEntryRequest({
                context,
                entry: context.playlistEntries[0],
            });
            const bytes = await responseBytes(response);
            assert.equal(response.status, smokeConfig.http.ok, 'Cookie-free stream did not return HTTP 200');
            assert.ok(bytes.equals(context.payload), 'Stream bytes did not match the fake tuner payload');
            assert.ok(
                context.fakeTuner.requests.includes('/auto/v2.1'),
                'Fake tuner did not receive GET /auto/v2.1',
            );
        },
    });
}

async function mintDirectToken(context: SmokeContext): Promise<void> {
    await check({
        name: 'Signed-in stream-token endpoint issues a short-lived direct token',
        run: async () => {
            const response = await publicRequest({
                context,
                cookie: context.sessionCookie,
                path: '/api/stream-token',
                init: {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                        tunerId: smokeConfig.tunerIds.active,
                        channelId: smokeConfig.channelIds.ten,
                    }),
                },
            });
            assert.equal(response.status, smokeConfig.http.ok, 'Stream-token endpoint did not return HTTP 200');
            const body: unknown = await response.json();
            assert.ok(isStreamTokenResponse(body), 'Stream-token response was malformed');
            context.directToken = body.token;
            context.directTokenExpiry = body.expiresAt;
            assert.equal(body.tunerId, smokeConfig.tunerIds.active, 'Stream token had the wrong tuner ID');
            assert.equal(body.channelId, smokeConfig.channelIds.ten, 'Stream token had the wrong channel ID');
        },
    });
}

async function openDirectStream(context: SmokeContext): Promise<void> {
    await check({
        name: 'Direct token stream is admitted without a session cookie',
        run: async () => {
            const response = await publicRequest({
                context,
                path: streamPath(smokeConfig.channelIds.ten, context.directToken),
            });
            assert.equal(response.status, smokeConfig.http.ok, 'Valid direct token did not return HTTP 200');
            assert.ok(response.body !== null, 'Direct stream response did not have a body');
            context.openStreamReader = response.body.getReader();
            const firstChunk = await context.openStreamReader.read();
            assert.equal(firstChunk.done, false, 'Open stream ended before expiry');
            assert.ok(
                firstChunk.value !== undefined && firstChunk.value.length > 0,
                'Open stream did not deliver initial bytes',
            );
            context.openStreamInitialChunk = Buffer.from(firstChunk.value);
        },
    });
}

async function checkDirectTokenExpiry(context: SmokeContext): Promise<void> {
    await check({
        name: 'Expired direct stream token is rejected with HTTP 403',
        run: async () => {
            const waitMs = Math.max(
                0,
                context.directTokenExpiry * MILLISECONDS_PER_SECOND - Date.now() + EXPIRY_SAFETY_MS,
            );
            await new Promise((resolve) => setTimeout(resolve, waitMs));
            const response = await publicRequest({
                context,
                path: streamPath(smokeConfig.channelIds.ten, context.directToken),
            });
            assert.equal(response.status, smokeConfig.http.forbidden, 'Expired direct token did not return HTTP 403');
        },
    });
}

async function checkPlaylistKeyAfterExpiry(context: SmokeContext): Promise<void> {
    await check({
        name: 'Playlist key starts a new stream after direct-token expiry',
        run: async () => {
            const response = await playlistEntryRequest({
                context,
                entry: context.playlistEntries[1],
            });
            const bytes = await responseBytes(response);
            assert.equal(response.status, smokeConfig.http.ok, 'Playlist key did not authorize post-expiry playback');
            assert.ok(bytes.equals(context.payload), 'Post-expiry playlist stream bytes were incorrect');
            assert.ok(
                context.fakeTuner.requests.includes('/auto/v10.1'),
                'Fake tuner did not receive GET /auto/v10.1',
            );
        },
    });
}

async function checkOpenStreamAfterExpiry(context: SmokeContext): Promise<void> {
    await check({
        name: 'Already-open direct-token stream completes after token expiry',
        run: async () => {
            const reader = context.openStreamReader;
            assert.ok(reader !== null, 'No direct-token stream remained open');
            const chunks: Buffer[] = context.openStreamInitialChunk === null
                ? []
                : [context.openStreamInitialChunk];
            while (true) {
                const next = await reader.read();
                if (next.done) {
                    break;
                }
                if (next.value !== undefined) {
                    chunks.push(Buffer.from(next.value));
                }
            }
            assert.ok(
                Buffer.concat(chunks).equals(context.payload),
                'Already-open stream did not deliver all bytes after expiry',
            );
            context.openStreamReader = null;
            context.openStreamInitialChunk = null;
        },
    });
}

export async function verifyStreams(context: SmokeContext): Promise<void> {
    await checkCookieFreePlayback(context);
    await mintDirectToken(context);
    await openDirectStream(context);
    await checkDirectTokenExpiry(context);
    await checkPlaylistKeyAfterExpiry(context);
    await checkOpenStreamAfterExpiry(context);
}
