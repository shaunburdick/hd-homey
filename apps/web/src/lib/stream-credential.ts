import { findPlaylistKeyOwner, isPlaylistKeyFormat } from '@/lib/playlist-keys';
import { verifyStreamToken } from '@/lib/stream-token';

export interface StreamAuthorization {
    tunerId: number;
    channelId: number;
    credentialType: 'playlist-key' | 'stream-token';
}

interface StreamCredentialOptions {
    credential: string | null;
    tunerIdParam: string;
    channelIdParam: string;
}

interface ResolvedStreamCredential {
    credential: string;
    tunerId: number;
    channelId: number;
}

function parseResourceId(value: string): number | null {
    const parsed = Number.parseInt(value, 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

async function authorizePlaylistKey({
    credential,
    tunerId,
    channelId,
}: ResolvedStreamCredential): Promise<StreamAuthorization | null> {
    const owner = await findPlaylistKeyOwner(credential);
    if (owner === null) {
        return null;
    }

    return { tunerId, channelId, credentialType: 'playlist-key' };
}

async function authorizeSignedToken({
    credential,
    tunerId,
    channelId,
}: ResolvedStreamCredential): Promise<StreamAuthorization | null> {
    const token = await verifyStreamToken(credential);
    if (token?.tunerId !== tunerId || token?.channelId !== channelId) {
        return null;
    }

    return {
        tunerId: token.tunerId,
        channelId: token.channelId,
        credentialType: 'stream-token',
    };
}

export async function authorizeStreamCredential({
    credential,
    tunerIdParam,
    channelIdParam,
}: StreamCredentialOptions): Promise<StreamAuthorization | null> {
    if (credential === null || credential === '') {
        return null;
    }

    const tunerId = parseResourceId(tunerIdParam);
    const channelId = parseResourceId(channelIdParam);
    if (tunerId === null || channelId === null) {
        return null;
    }

    if (isPlaylistKeyFormat(credential)) {
        return await authorizePlaylistKey({ credential, tunerId, channelId });
    }

    return await authorizeSignedToken({ credential, tunerId, channelId });
}
