import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { and, eq, isNull, or } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/lib/database/db';
import type { DB } from '@/lib/database/db';
import { channels, userChannelPreferences } from '@/lib/database/schema';
import { getPreference, upsertPreference } from '@/lib/preferences/preferences';
import { auth } from '@/lib/auth/auth';
import logger from '@/lib/logger';

export const dynamic = 'force-dynamic';

/**
 * Parse and validate the optional tunerId query parameter.
 * Returns the numeric ID, null if absent, or a NextResponse error if invalid.
 */
function parseTunerIdParam(
    url: URL
): { tunerId: number | null; error?: never } | { tunerId?: never; error: NextResponse } {
    const tunerIdParam = url.searchParams.get('tunerId');
    if (tunerIdParam === null) {
        return { tunerId: null };
    }

    const tunerId = parseInt(tunerIdParam, 10);
    if (isNaN(tunerId) || tunerId <= 0) {
        return {
            error: NextResponse.json(
                { error: 'Bad Request', message: 'tunerId must be a positive integer' },
                { status: 400 }
            ),
        };
    }

    return { tunerId };
}

/**
 * Build the WHERE conditions for the preference query.
 * Only includes channels where the user has an explicit preference set.
 */
function buildPreferenceConditions(userId: string, tunerId: number | null): SQL[] {
    const conditions: SQL[] = [
        eq(userChannelPreferences.userId, userId),
        isNull(channels.deleted_at),
        or(
            eq(userChannelPreferences.isFavorite, true),
            eq(userChannelPreferences.isHidden, true)
        ) as SQL,
    ];

    if (tunerId !== null) {
        conditions.push(eq(channels.fk_tuner, tunerId));
    }

    return conditions;
}

/**
 * Fetch channel preferences for a user, optionally filtered by tuner.
 */
async function fetchChannelPreferences(userId: string, tunerId: number | null) {
    const db = await getDb();
    const conditions = buildPreferenceConditions(userId, tunerId);

    return await db
        .select({
            channelId: channels.id,
            tunerId: channels.fk_tuner,
            guideNumber: channels.guideNumber,
            guideName: channels.guideName,
            isFavorite: userChannelPreferences.isFavorite,
            isHidden: userChannelPreferences.isHidden,
            updatedAt: userChannelPreferences.updatedAt,
        })
        .from(userChannelPreferences)
        .innerJoin(channels, eq(userChannelPreferences.channelId, channels.id))
        .where(and(...conditions));
}

const setPreferenceSchema = z
    .object({
        channelId: z.number().int().positive(),
        isFavorite: z.boolean().optional(),
        isHidden: z.boolean().optional(),
    })
    .refine(
        (body) => body.isFavorite !== undefined || body.isHidden !== undefined,
        { message: 'At least one of isFavorite or isHidden is required' }
    )
    .refine(
        (body) => !(body.isFavorite === true && body.isHidden === true),
        { message: 'A channel cannot be both favorite and hidden' }
    );

interface UpdatePreferenceOptions {
    db: DB;
    userId: string;
    channelId: number;
    isFavorite?: boolean;
    isHidden?: boolean;
}

interface ResolvePreferenceOptions {
    existing: { isFavorite: boolean; isHidden: boolean } | null;
    isFavorite?: boolean;
    isHidden?: boolean;
}

function resolvePreference({
    existing,
    isFavorite,
    isHidden,
}: ResolvePreferenceOptions): { isFavorite: boolean; isHidden: boolean } {
    if (isFavorite !== undefined && isHidden !== undefined) {
        return { isFavorite, isHidden };
    }
    if (isFavorite !== undefined) {
        return isFavorite
            ? { isFavorite: true, isHidden: false }
            : { isFavorite: false, isHidden: existing?.isHidden ?? false };
    }
    if (isHidden === true) {
        return { isFavorite: false, isHidden: true };
    }
    return { isFavorite: existing?.isFavorite ?? false, isHidden: false };
}

async function requireUserId(): Promise<string | null> {
    const session = await auth.api.getSession({
        headers: await import('next/headers').then((mod) => mod.headers()),
    });
    return session?.user?.id ?? null;
}

async function findActiveChannel(db: DB, channelId: number) {
    return await db.query.channels.findFirst({
        where: and(
            eq(channels.id, channelId),
            isNull(channels.deleted_at)
        ),
    });
}

function updatePreference({
    db,
    userId,
    channelId,
    isFavorite,
    isHidden,
}: UpdatePreferenceOptions): NextResponse {
    const existing = getPreference({ db, userId, channelId });
    const preference = upsertPreference({
        db,
        userId,
        channelId,
        preference: resolvePreference({ existing, isFavorite, isHidden }),
    });
    return NextResponse.json({
        success: true,
        channelId,
        isFavorite: preference.isFavorite,
        isHidden: preference.isHidden,
    });
}

/**
 * POST /api/preferences/channels
 * Set the favorite and/or hidden state for a channel.
 *
 * Request body:
 * { "channelId": 1, "isFavorite": true }
 * { "channelId": 1, "isHidden": true }
 *
 * Favoriting a hidden channel un-hides it; hiding a favorited channel un-favorites it;
 * un-favoriting preserves hidden state; un-hiding preserves favorite state.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
    try {
        const userId = await requireUserId();
        if (userId === null) {
            return NextResponse.json(
                { error: 'Unauthorized', message: 'Valid authentication token required' },
                { status: 401 }
            );
        }

        const body = setPreferenceSchema.parse(await request.json());
        const db = await getDb();
        const channel = await findActiveChannel(db, body.channelId);
        if (channel === null || channel === undefined) {
            return NextResponse.json(
                { error: 'Not Found', message: `Channel ${body.channelId} not found` },
                { status: 404 }
            );
        }

        return updatePreference({
            db,
            userId,
            channelId: body.channelId,
            isFavorite: body.isFavorite,
            isHidden: body.isHidden,
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: 'Invalid request', details: error.issues },
                { status: 400 }
            );
        }
        logger.error({ error }, 'Error updating channel preference');
        return NextResponse.json(
            { error: 'Internal Server Error', message: 'Failed to update channel preference' },
            { status: 500 }
        );
    }
}

/**
 * GET /api/preferences/channels
 * Get channel preferences for the authenticated user
 *
 * Query parameters:
 * - tunerId (optional): Filter preferences by tuner ID
 *
 * Response (200):
 * {
 *   "data": [
 *     {
 *       "channelId": 1,
 *       "tunerId": 1,
 *       "guideNumber": "2.1",
 *       "guideName": "CBS",
 *       "isFavorite": true,
 *       "isHidden": false,
 *       "updatedAt": 1734200000000
 *     }
 *   ]
 * }
 *
 * Only returns channels with explicit preferences (isFavorite=true OR isHidden=true).
 * Channels without preferences are omitted (Android app treats them as neutral).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
    try {
        const session = await auth.api.getSession({
            headers: await import('next/headers').then((mod) => mod.headers()),
        });

        if (session?.user === null || session?.user === undefined) {
            return NextResponse.json(
                { error: 'Unauthorized', message: 'Valid authentication token required' },
                { status: 401 }
            );
        }

        const tunerIdResult = parseTunerIdParam(new URL(request.url));
        if (tunerIdResult.error !== undefined) {
            return tunerIdResult.error;
        }

        const preferences = await fetchChannelPreferences(
            session.user.id,
            tunerIdResult.tunerId
        );

        return NextResponse.json({ data: preferences });
    } catch (error) {
        logger.error({ error }, 'Error fetching channel preferences');
        return NextResponse.json(
            { error: 'Internal Server Error', message: 'Failed to retrieve channel preferences' },
            { status: 500 }
        );
    }
}
