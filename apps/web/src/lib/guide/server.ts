import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { MS_PER_SECOND } from './now-next';
import type { GuideProgramme, NowNextEntry, NowNextGuide } from './now-next';
import { getDb } from '@/lib/database/db';
import { tuners } from '@/lib/database/schema';
import logger from '@/lib/logger';

/** Generic failure message for upstream fetches; never includes the guide URL or credential. */
const UPSTREAM_FAILURE_MESSAGE = 'Upstream request failed';

/** SiliconDust Guide API endpoint (SPEC-019 FR-004). */
export const GUIDE_API_URL = 'https://api.hdhomerun.com/api/guide';

/** Server in-memory cache lifetime for guide responses (FR-007). */
export const GUIDE_SERVER_CACHE_MS = 30 * 60 * 1000;

/** Browser cache lifetime advertised on the deferred endpoint (FR-007). */
export const GUIDE_BROWSER_CACHE_SECONDS = 10 * 60;

/** Timeout for a single upstream tuner or Guide API fetch. */
export const GUIDE_UPSTREAM_TIMEOUT_MS = 8000;

/** How far before `now` the upstream window starts, in seconds. */
export const GUIDE_WINDOW_LOOKBACK_SECONDS = 4 * 60 * 60;

/** Upstream window length in hours (docs: default 4, max 24). */
export const GUIDE_WINDOW_DURATION_HOURS = 8;

const guideResponseSchema = z.array(
    z.object({
        GuideNumber: z.string(),
        Guide: z
            .array(
                z.object({
                    StartTime: z.number(),
                    EndTime: z.number(),
                    Title: z.string(),
                })
            )
            .default([]),
    })
);

type GuideChannel = z.infer<typeof guideResponseSchema>[number];

interface GuideCacheEntry {
    expiresAtMs: number;
    value: NowNextGuide;
}

let guideCache: GuideCacheEntry | null = null;
let guideInFlight: Promise<NowNextGuide> | null = null;

/** Drops the in-memory guide cache so the next request refetches upstream. */
export function clearGuideCache(): void {
    guideCache = null;
    guideInFlight = null;
}

/** Picks the current and next programme for one upstream channel. */
function toNowNextEntry(
    programmes: GuideChannel['Guide'],
    nowSeconds: number
): NowNextEntry | null {
    const sorted = [...programmes]
        .filter((programme) => programme.Title.length > 0 && programme.EndTime > programme.StartTime)
        .sort((first, second) => first.StartTime - second.StartTime);
    const nowIndex = sorted.findIndex(
        (programme) => programme.StartTime <= nowSeconds && nowSeconds < programme.EndTime
    );
    if (nowIndex === -1) {
        return null;
    }
    const toProgramme = (programme: GuideChannel['Guide'][number]): GuideProgramme => ({
        title: programme.Title,
        start: programme.StartTime,
        stop: programme.EndTime,
    });
    const current = sorted[nowIndex];
    const following = sorted[nowIndex + 1];
    return {
        now: toProgramme(current),
        next: following === undefined ? null : toProgramme(following),
    };
}

/** Builds the now/next map keyed by guide number from a Guide API payload. */
export function buildNowNextGuide(
    channels: GuideChannel[],
    nowSeconds: number
): NowNextGuide {
    const guide: NowNextGuide = {};
    for (const channel of channels) {
        const entry = toNowNextEntry(channel.Guide, nowSeconds);
        if (entry !== null) {
            guide[channel.GuideNumber] = entry;
        }
    }
    return guide;
}

/** Fetches JSON with a timeout; throws a generic Error on any failure. */
async function fetchJsonWithTimeout(url: URL, timeoutMs: number): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
            throw new Error(UPSTREAM_FAILURE_MESSAGE);
        }
        return await response.json() as unknown;
    } catch (error) {
        if (error instanceof Error && error.message === UPSTREAM_FAILURE_MESSAGE) {
            throw error;
        }
        throw new Error(UPSTREAM_FAILURE_MESSAGE, { cause: error });
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Reads DeviceAuth from every active tuner and concatenates the values, as
 * the Guide API docs require for multi-tuner setups. The credential is only
 * ever used server-side here and is never logged.
 */
async function readDeviceAuth(): Promise<string> {
    const db = await getDb();
    const activeTuners = await db
        .select({ path: tuners.path })
        .from(tuners)
        .where(and(eq(tuners.is_active, true), isNull(tuners.deleted_at)));
    const parts: string[] = [];
    for (const tuner of activeTuners) {
        try {
            const discoverUrl = new URL(tuner.path);
            discoverUrl.pathname = 'discover.json';
            const payload = await fetchJsonWithTimeout(discoverUrl, GUIDE_UPSTREAM_TIMEOUT_MS);
            const deviceAuth = z.object({ DeviceAuth: z.string() }).safeParse(payload);
            if (deviceAuth.success && deviceAuth.data.DeviceAuth.length > 0) {
                parts.push(deviceAuth.data.DeviceAuth);
            }
        } catch {
            logger.warn({ tunerPath: tuner.path }, 'Guide discover read failed for tuner');
        }
    }
    return parts.join('');
}

/** Fetches the Guide API window covering now and next on every channel. */
async function fetchNowNextGuide(nowMs: number): Promise<NowNextGuide> {
    const deviceAuth = await readDeviceAuth();
    if (deviceAuth.length === 0) {
        throw new Error('No tuner DeviceAuth available');
    }
    const nowSeconds = Math.floor(nowMs / MS_PER_SECOND);
    const url = new URL(GUIDE_API_URL);
    url.searchParams.set('DeviceAuth', deviceAuth);
    url.searchParams.set('Start', String(nowSeconds - GUIDE_WINDOW_LOOKBACK_SECONDS));
    url.searchParams.set('Duration', String(GUIDE_WINDOW_DURATION_HOURS));
    const payload = await fetchJsonWithTimeout(url, GUIDE_UPSTREAM_TIMEOUT_MS);
    const parsed = guideResponseSchema.parse(payload);
    return buildNowNextGuide(parsed, nowSeconds);
}

/**
 * Returns the now/next guide map, serving the server cache while it is fresh
 * and sharing one in-flight upstream fetch between concurrent callers (FR-007).
 * Rejects when the upstream fetch fails; callers degrade to no guide lines.
 */
export async function getNowNextGuide(nowMs: number = Date.now()): Promise<NowNextGuide> {
    if (guideCache !== null && guideCache.expiresAtMs > nowMs) {
        return guideCache.value;
    }
    if (guideInFlight !== null) {
        return await guideInFlight;
    }
    guideInFlight = fetchNowNextGuide(nowMs)
        .then((value) => {
            guideCache = { expiresAtMs: Date.now() + GUIDE_SERVER_CACHE_MS, value };
            return value;
        })
        .finally(() => {
            guideInFlight = null;
        });
    return await guideInFlight;
}
