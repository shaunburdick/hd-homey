import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { MS_PER_SECOND } from './now-next';
import type {
    ChannelGuideDetail,
    GuideProgram,
    NowNextEntry,
    NowNextGuide,
    ProgramDetail,
} from './now-next';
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

/** Maximum later programs shown in the up-next-tonight list on channel detail (FR-003, AC-013). */
export const GUIDE_TONIGHT_LIMIT = 5;

const guideResponseSchema = z.array(
    z.object({
        GuideNumber: z.string(),
        Guide: z
            .array(
                z.object({
                    StartTime: z.number(),
                    EndTime: z.number(),
                    Title: z.string(),
                    EpisodeNumber: z.union([z.string(), z.number()]).optional(),
                    EpisodeTitle: z.string().optional(),
                    Synopsis: z.string().optional(),
                    SeriesID: z.string().optional(),
                    ImageURL: z.string().optional(),
                    Filter: z.union([z.string(), z.array(z.string())]).optional(),
                })
            )
            .default([]),
    })
);

type GuideChannel = z.infer<typeof guideResponseSchema>[number];
type UpstreamProgram = GuideChannel['Guide'][number];

interface GuideCacheEntry {
    expiresAtMs: number;
    channels: GuideChannel[];
}

let guideCache: GuideCacheEntry | null = null;
let guideInFlight: Promise<GuideChannel[]> | null = null;

/** Drops the in-memory guide cache so the next request refetches upstream. */
export function clearGuideCache(): void {
    guideCache = null;
    guideInFlight = null;
}

/** Valid programs for one channel, in start-time order (SPEC-019: matching is by guide number). */
function sortedPrograms(programs: GuideChannel['Guide']): UpstreamProgram[] {
    return [...programs]
        .filter((program) => program.Title.length > 0 && program.EndTime > program.StartTime)
        .sort((first, second) => first.StartTime - second.StartTime);
}

/** Index of the program airing at `nowSeconds`, or -1 when none covers it. */
function currentIndex(sorted: UpstreamProgram[], nowSeconds: number): number {
    return sorted.findIndex(
        (program) => program.StartTime <= nowSeconds && nowSeconds < program.EndTime
    );
}

function toBasicProgram(program: UpstreamProgram): GuideProgram {
    return {
        title: program.Title,
        start: program.StartTime,
        stop: program.EndTime,
    };
}

/** Poster URLs reach clients only over https; anything else is treated as missing (FR-010). */
function httpsPosterUrl(value: string | undefined): string | undefined {
    if (value === undefined || value.trim().length === 0) {
        return undefined;
    }
    try {
        const url = new URL(value.trim());
        return url.protocol === 'https:' ? url.href : undefined;
    } catch {
        return undefined;
    }
}

/** Trims text and maps blank or missing values to undefined. */
function trimmedOrUndefined(value: string | undefined): string | undefined {
    const trimmed = value?.trim();
    return trimmed !== undefined && trimmed.length > 0 ? trimmed : undefined;
}

type OptionalTextKey = 'episodeNumber' | 'episodeTitle' | 'synopsis' | 'seriesId';

/** Sets a trimmed optional text field on the detail only when a value remains. */
function assignOptionalText(
    detail: ProgramDetail,
    field: { key: OptionalTextKey; value: string | undefined }
): void {
    const trimmed = trimmedOrUndefined(field.value);
    if (trimmed !== undefined) {
        detail[field.key] = trimmed;
    }
}

/** Normalizes the Guide API `Filter` field (string or string list) to genre values. */
function programGenres(filter: UpstreamProgram['Filter']): string[] {
    const values = Array.isArray(filter) ? filter : [filter ?? ''];
    return values
        .map((genre) => genre.trim())
        .filter((genre) => genre.length > 0);
}

/** Maps the rich Guide API fields of the on-now program (FR-005); absent fields stay absent. */
function toProgramDetail(program: UpstreamProgram): ProgramDetail {
    const detail: ProgramDetail = toBasicProgram(program);
    const episodeNumber = program.EpisodeNumber === undefined
        ? undefined
        : String(program.EpisodeNumber);
    assignOptionalText(detail, { key: 'episodeNumber', value: episodeNumber });
    assignOptionalText(detail, { key: 'episodeTitle', value: program.EpisodeTitle });
    assignOptionalText(detail, { key: 'synopsis', value: program.Synopsis });
    assignOptionalText(detail, { key: 'seriesId', value: program.SeriesID });
    const genres = programGenres(program.Filter);
    if (genres.length > 0) {
        detail.genres = genres;
    }
    const posterUrl = httpsPosterUrl(program.ImageURL);
    if (posterUrl !== undefined) {
        detail.posterUrl = posterUrl;
    }
    return detail;
}

/** End of tonight in local time, as epoch ms (the local midnight starting tomorrow). */
function tonightEndMs(nowMs: number): number {
    const end = new Date(nowMs);
    end.setDate(end.getDate() + 1);
    end.setHours(0, 0, 0, 0);
    return end.getTime();
}

/** Picks the current and next program for one upstream channel. */
function toNowNextEntry(
    programs: GuideChannel['Guide'],
    nowSeconds: number
): NowNextEntry | null {
    const sorted = sortedPrograms(programs);
    const nowIndex = currentIndex(sorted, nowSeconds);
    if (nowIndex === -1) {
        return null;
    }
    const following = sorted[nowIndex + 1];
    return {
        now: toBasicProgram(sorted[nowIndex]),
        next: following === undefined ? null : toBasicProgram(following),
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

/**
 * Builds the channel-detail entry for one guide number from retained programs:
 * rich on-now detail, the immediate next program, and up to
 * `GUIDE_TONIGHT_LIMIT` later programs starting before local midnight (FR-003).
 * Returns null when the channel has no program airing now.
 */
export function buildChannelGuideDetail(options: {
    channels: GuideChannel[];
    guideNumber: string;
    nowMs: number;
}): ChannelGuideDetail | null {
    const { channels, guideNumber, nowMs } = options;
    const channel = channels.find((candidate) => candidate.GuideNumber === guideNumber);
    if (channel === undefined) {
        return null;
    }
    const sorted = sortedPrograms(channel.Guide);
    const nowSeconds = Math.floor(nowMs / MS_PER_SECOND);
    const nowIndex = currentIndex(sorted, nowSeconds);
    if (nowIndex === -1) {
        return null;
    }
    const tonightEndSeconds = Math.floor(tonightEndMs(nowMs) / MS_PER_SECOND);
    const following = sorted[nowIndex + 1];
    return {
        now: toProgramDetail(sorted[nowIndex]),
        next: following === undefined ? null : toBasicProgram(following),
        tonight: sorted
            .slice(nowIndex + 1)
            .filter((program) => program.StartTime < tonightEndSeconds)
            .slice(0, GUIDE_TONIGHT_LIMIT)
            .map(toBasicProgram),
    };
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

/** Fetches and parses the Guide API window covering now and next on every channel. */
async function fetchGuideChannels(nowMs: number): Promise<GuideChannel[]> {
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
    return guideResponseSchema.parse(payload);
}

/**
 * Returns the retained parsed programs, serving the server cache while it is
 * fresh and sharing one in-flight upstream fetch between concurrent callers
 * (FR-004, FR-007). List and channel-detail data both derive from this cache,
 * so the detail view makes no extra upstream fetch while the cache is fresh.
 * Rejects when the upstream fetch fails; callers degrade to no guide lines.
 */
async function getRetainedGuideChannels(nowMs: number): Promise<GuideChannel[]> {
    if (guideCache !== null && guideCache.expiresAtMs > nowMs) {
        return guideCache.channels;
    }
    if (guideInFlight !== null) {
        return await guideInFlight;
    }
    guideInFlight = fetchGuideChannels(nowMs)
        .then((channels) => {
            guideCache = { expiresAtMs: Date.now() + GUIDE_SERVER_CACHE_MS, channels };
            return channels;
        })
        .finally(() => {
            guideInFlight = null;
        });
    return await guideInFlight;
}

/** Returns the now/next guide map derived from the retained programs. */
export async function getNowNextGuide(nowMs: number = Date.now()): Promise<NowNextGuide> {
    const channels = await getRetainedGuideChannels(nowMs);
    return buildNowNextGuide(channels, Math.floor(nowMs / MS_PER_SECOND));
}

/** Returns the channel-detail entry for one guide number, or null with no match now. */
export async function getChannelGuideDetail(
    guideNumber: string,
    nowMs: number = Date.now()
): Promise<ChannelGuideDetail | null> {
    const channels = await getRetainedGuideChannels(nowMs);
    return buildChannelGuideDetail({ channels, guideNumber, nowMs });
}
