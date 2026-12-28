import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { auth } from '@/lib/auth/auth';
import {
    getNowNextGuide,
    GUIDE_BROWSER_CACHE_SECONDS,
} from '@/lib/guide/server';
import logger from '@/lib/logger';

export const dynamic = 'force-dynamic';

/**
 * GET /api/guide/now-next
 * Deferred now/next programme guide for the channel lists (SPEC-019).
 *
 * Requires the same authenticated session as the channel lists (the proxy
 * also enforces this for /api routes). Guide data is fetched live from the
 * SiliconDust Guide API server-side; DeviceAuth never leaves the server.
 *
 * Response (200): `{ "data": { "<guideNumber>": { "now": {...}, "next": {...}|null } } }`
 * On upstream failure the endpoint still returns 200 with an empty map and
 * `Cache-Control: no-store`, so lists stay usable with no guide lines (FR-008).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
    const session = await auth.api.getSession({ headers: request.headers });
    if (session?.user === null || session?.user === undefined) {
        return NextResponse.json(
            { error: 'Unauthorized', message: 'Valid authentication token required' },
            { status: 401 }
        );
    }

    try {
        const guide = await getNowNextGuide();
        return NextResponse.json(
            { data: guide },
            {
                headers: {
                    'Cache-Control': `private, max-age=${GUIDE_BROWSER_CACHE_SECONDS}`,
                },
            }
        );
    } catch {
        logger.warn('Guide upstream unavailable; serving no guide lines');
        return NextResponse.json(
            { data: {} },
            { headers: { 'Cache-Control': 'no-store' } }
        );
    }
}
