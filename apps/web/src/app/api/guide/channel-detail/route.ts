import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { auth } from '@/lib/auth/auth';
import {
    getChannelGuideDetail,
    GUIDE_BROWSER_CACHE_SECONDS,
} from '@/lib/guide/server';
import logger from '@/lib/logger';

export const dynamic = 'force-dynamic';

/**
 * GET /api/guide/channel-detail?guideNumber=<guideNumber>
 * Deferred rich program detail for one channel (SPEC-019 channel-detail slice).
 *
 * Requires the same authenticated session as the channel lists (the proxy
 * also enforces this for /api routes). Served from the same server in-memory
 * cache as the now/next list data, so it makes no extra upstream fetch while
 * that cache is fresh; DeviceAuth never leaves the server.
 *
 * Response (200): `{ "data": { "now": {...}, "next": ...|null, "tonight": [...] } | null }`
 * `data` is null when the channel has no program airing now. On upstream
 * failure the endpoint still returns 200 with null data and `no-store`, so
 * the detail page stays exactly usable with no panel (FR-008).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
    const session = await auth.api.getSession({ headers: request.headers });
    if (session?.user === null || session?.user === undefined) {
        return NextResponse.json(
            { error: 'Unauthorized', message: 'Valid authentication token required' },
            { status: 401 }
        );
    }

    const guideNumber = request.nextUrl.searchParams.get('guideNumber');
    if (guideNumber === null || guideNumber.trim().length === 0) {
        return NextResponse.json(
            { error: 'Bad Request', message: 'guideNumber query parameter is required' },
            { status: 400 }
        );
    }

    try {
        const detail = await getChannelGuideDetail(guideNumber);
        return NextResponse.json(
            { data: detail },
            {
                headers: {
                    'Cache-Control': `private, max-age=${GUIDE_BROWSER_CACHE_SECONDS}`,
                },
            }
        );
    } catch {
        logger.warn('Guide upstream unavailable; serving no channel detail');
        return NextResponse.json(
            { data: null },
            { headers: { 'Cache-Control': 'no-store' } }
        );
    }
}
