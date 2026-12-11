import { and, eq, isNull } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import Config from '@/lib/config';
import { getDb } from '@/lib/database/db';
import { channels, tuners } from '@/lib/database/schema';
import { findPlaylistKeyOwner } from '@/lib/playlist-keys';

export const dynamic = 'force-dynamic';

interface PlaylistChannel {
    channelId: number;
    tunerId: number;
    guideNumber: string;
    guideName: string;
}

interface StreamUrlOptions {
    request: NextRequest;
    channel: PlaylistChannel;
    key: string;
}

interface FormatM3uOptions {
    channelsForPlaylist: PlaylistChannel[];
    request: NextRequest;
    key: string;
}

function compareChannels(left: PlaylistChannel, right: PlaylistChannel): number {
    const leftGuideNumber = Number.parseFloat(left.guideNumber);
    const rightGuideNumber = Number.parseFloat(right.guideNumber);

    if (
        Number.isFinite(leftGuideNumber) &&
        Number.isFinite(rightGuideNumber) &&
        leftGuideNumber !== rightGuideNumber
    ) {
        return leftGuideNumber - rightGuideNumber;
    }

    if (
        left.guideNumber !== right.guideNumber &&
        !(Number.isFinite(leftGuideNumber) && leftGuideNumber === rightGuideNumber)
    ) {
        return left.guideNumber.localeCompare(right.guideNumber);
    }

    const tunerOrder = left.tunerId - right.tunerId;
    return tunerOrder !== 0 ? tunerOrder : left.channelId - right.channelId;
}

function makeStreamUrl({ request, channel, key }: StreamUrlOptions): string {
    const origin = Config.PROXY_HOST !== '' ? Config.PROXY_HOST : request.nextUrl.origin;
    const url = new URL(
        `${Config.BASE_PATH}/tuners/${channel.tunerId}/channel/${channel.channelId}/stream`,
        origin,
    );
    url.searchParams.set('token', key);
    return url.toString();
}

function formatM3u({ channelsForPlaylist, request, key }: FormatM3uOptions): string {
    const lines = ['#EXTM3U'];

    for (const channel of channelsForPlaylist) {
        const title = `${channel.guideNumber} - ${channel.guideName}`.replace(/[\r\n]/g, ' ');
        lines.push(`#EXTINF:-1,${title}`);
        lines.push(makeStreamUrl({ request, channel, key }));
    }

    return `${lines.join('\n')}\n`;
}

export async function GET(request: NextRequest): Promise<Response> {
    const key = request.nextUrl.searchParams.get('token');
    if (key === null || key === '') {
        return new Response('Playlist key required', { status: 401 });
    }

    const owner = await findPlaylistKeyOwner(key);
    if (owner === null) {
        return new Response('Invalid playlist key', { status: 403 });
    }

    const db = await getDb();
    const playlistChannels = db
        .select({
            channelId: channels.id,
            tunerId: tuners.id,
            guideNumber: channels.guideNumber,
            guideName: channels.guideName,
        })
        .from(channels)
        .innerJoin(tuners, eq(channels.fk_tuner, tuners.id))
        .where(and(
            eq(channels.is_active, true),
            isNull(channels.deleted_at),
            eq(tuners.is_active, true),
            isNull(tuners.deleted_at),
        ))
        .all();

    playlistChannels.sort(compareChannels);

    return new Response(formatM3u({ channelsForPlaylist: playlistChannels, request, key }), {
        status: 200,
        headers: {
            'Content-Type': 'audio/x-mpegurl; charset=utf-8',
            'Cache-Control': 'no-store',
        },
    });
}
