import { findPlaylistKeyOwner, isPlaylistKeyFormat } from '@/lib/playlist-keys';
import { verifyStreamToken } from '@/lib/stream-token';

export interface StreamAuthorization {
    tunerId: number;
    channelId: number;
    credentialType: 'playlist-key' | 'stream-token';
}

function parseResourceId(value: string): number | null {
    const parsed = Number.parseInt(value, 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function authorizeStreamCredential(
    credential: string | null,
    tunerIdParam: string,
    channelIdParam: string,
): Promise<StreamAuthorization | null> {
    if (credential === null || credential === '') {
        return null;
    }

    const tunerId = parseResourceId(tunerIdParam);
    const channelId = parseResourceId(channelIdParam);
    if (tunerId === null || channelId === null) {
        return null;
    }

    if (isPlaylistKeyFormat(credential)) {
        const owner = await findPlaylistKeyOwner(credential);
        return owner === null
            ? null
            : { tunerId, channelId, credentialType: 'playlist-key' };
    }

    const token = await verifyStreamToken(credential);
    if (
        token === null ||
        token.tunerId !== tunerId ||
        token.channelId !== channelId
    ) {
        return null;
    }

    return {
        tunerId: token.tunerId,
        channelId: token.channelId,
        credentialType: 'stream-token',
    };
}
