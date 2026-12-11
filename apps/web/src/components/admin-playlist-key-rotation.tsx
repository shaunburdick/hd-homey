'use client';

import { useActionState } from 'react';
import { Button } from '@/components';
import RoleGuard from '@/components/RoleGuard';
import { AuthRoles } from '@/lib/auth-roles';
import {
    forceRotatePlaylistKey,
    type AdminPlaylistKeyState,
} from '@/lib/actions/playlist-keys';

interface AdminPlaylistKeyRotationProps {
    userId: string;
}

const INITIAL_STATE: AdminPlaylistKeyState = {
    success: false,
    error: null,
};

export default function AdminPlaylistKeyRotation({
    userId,
}: AdminPlaylistKeyRotationProps) {
    const [state, formAction, isPending] = useActionState(
        forceRotatePlaylistKey,
        INITIAL_STATE,
    );

    return (
        <RoleGuard allowedRoles={[AuthRoles.Admin]}>
            <section>
                <h2>Playlist Key</h2>
                <p>
                    Force-rotating invalidates this user&apos;s current key. Only the owner
                    can view the replacement in their playlist-key settings.
                </p>
                {state.error !== null && <p role="alert">{state.error}</p>}
                {state.success && (
                    <p role="status">
                        The key was rotated. The owner must update every configured player.
                    </p>
                )}
                <form action={formAction}>
                    <input type="hidden" name="userId" value={userId} />
                    <Button type="submit" loading={isPending} disabled={isPending}>
                        {isPending ? 'Rotating Key...' : 'Force-Rotate Playlist Key'}
                    </Button>
                </form>
            </section>
        </RoleGuard>
    );
}
