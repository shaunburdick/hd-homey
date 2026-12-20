'use client';

import { useActionState } from 'react';
import { Button } from '@/components';
import {
    rotateMyPlaylistKey,
    type OwnerPlaylistKeyState,
} from '@/lib/actions/playlist-keys';

interface PlaylistKeyManagerProps {
    initialKey: string;
}

export default function PlaylistKeyManager({ initialKey }: PlaylistKeyManagerProps) {
    const initialState: OwnerPlaylistKeyState = {
        key: initialKey,
        success: false,
        error: null,
    };
    const [state, formAction, isPending] = useActionState(rotateMyPlaylistKey, initialState);

    return (
        <section>
            <p>
                Use this key in your M3U playlist URL. Treat it like a password; rotating it
                invalidates the key in every player that uses it.
            </p>
            <output
                aria-label="Playlist key"
                style={{
                    display: 'block',
                    overflowWrap: 'anywhere',
                    padding: 'var(--space-3)',
                    backgroundColor: 'var(--color-bg-secondary)',
                    borderRadius: 'var(--radius-md)',
                }}
            >
                <code>{state.key}</code>
            </output>
            {state.error !== null && <p role="alert">{state.error}</p>}
            {state.success && (
                <p role="status">
                    Your key was replaced. Update every configured player with this key.
                </p>
            )}
            <form action={formAction} style={{ marginTop: 'var(--space-4)' }}>
                <Button type="submit" loading={isPending} disabled={isPending}>
                    {isPending ? 'Rotating Key...' : 'Rotate Playlist Key'}
                </Button>
            </form>
        </section>
    );
}
