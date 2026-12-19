import {
    cleanupSmoke,
    hasCheckFailure,
    printDuration,
    setupSmoke,
} from './smoke-m3u-fixtures';
import type { SmokeContext } from './smoke-m3u-fixtures';
import { verifyKeyLifecycle } from './smoke-m3u-key-lifecycle';
import { verifySignInAndPlaylist } from './smoke-m3u-playlist';
import { verifyStreams } from './smoke-m3u-streams';

async function runSmokeTest(): Promise<void> {
    const startedAt = performance.now();
    let context: SmokeContext | null = null;
    try {
        context = await setupSmoke();
        await verifySignInAndPlaylist(context);
        await verifyStreams(context);
        await verifyKeyLifecycle(context);
    } catch (error) {
        if (!hasCheckFailure()) {
            const message = error instanceof Error ? error.message : 'Unknown failure';
            process.stderr.write(`FAIL: Smoke test setup — ${message}\n`);
        }
        process.exitCode = 1;
    } finally {
        if (context !== null) {
            await cleanupSmoke(context);
        }
        printDuration(startedAt);
        process.stdout.write(`Result: ${process.exitCode === 1 ? 'FAIL' : 'PASS'}\n`);
    }
}

void runSmokeTest();
