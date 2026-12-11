import { PageContainer } from '@/components/layouts';
import PlaylistKeyManager from '@/components/playlist-key-manager';
import { getMyPlaylistKey } from '@/lib/actions/playlist-keys';

export const dynamic = 'force-dynamic';

export default async function PlaylistKeySettingsPage() {
    const key = await getMyPlaylistKey();

    return (
        <PageContainer maxWidth="lg">
            <h1>Playlist Key</h1>
            <p>
                This long-lived key authorizes your M3U playlist and its stream entries.
                If it is lost or cannot be decrypted after an AUTH_SECRET change, this page
                provisions a replacement. Update every configured player when the key changes.
            </p>
            <PlaylistKeyManager initialKey={key} />
        </PageContainer>
    );
}
