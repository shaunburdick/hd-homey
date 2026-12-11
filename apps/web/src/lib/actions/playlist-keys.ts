'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { and, eq, isNull } from 'drizzle-orm';
import { auth } from '@/lib/auth/auth';
import type { Session } from '@/lib/auth/types';
import { AuthRoles } from '@/lib/auth-roles';
import { getDb } from '@/lib/database/db';
import { user } from '@/lib/database/schema';
import { getOrCreatePlaylistKey, rotatePlaylistKey } from '@/lib/playlist-keys';

export interface OwnerPlaylistKeyState {
    key: string;
    success: boolean;
    error: string | null;
}

export interface AdminPlaylistKeyState {
    success: boolean;
    error: string | null;
}

async function getCurrentActiveUser(): Promise<Session['user'] | null> {
    const rawSession = await auth.api.getSession({
        headers: await headers(),
    });
    const session = rawSession as unknown as Session | null;
    if (
        session?.user === undefined ||
        session.user.isActive !== true ||
        (session.user.deletedAt !== null && session.user.deletedAt !== undefined)
    ) {
        return null;
    }

    const db = await getDb();
    const activeUser = await db.query.user.findFirst({
        where: and(
            eq(user.id, session.user.id),
            eq(user.isActive, true),
            isNull(user.deletedAt),
        ),
    });
    return activeUser === undefined ? null : session.user;
}

export async function getMyPlaylistKey(): Promise<string> {
    const currentUser = await getCurrentActiveUser();
    if (currentUser === null) {
        throw new Error('Authentication required');
    }

    return getOrCreatePlaylistKey(currentUser.id);
}

export async function rotateMyPlaylistKey(
    previousState: OwnerPlaylistKeyState,
    formData: FormData,
): Promise<OwnerPlaylistKeyState> {
    void formData;
    const currentUser = await getCurrentActiveUser();
    if (currentUser === null) {
        return { ...previousState, success: false, error: 'Authentication required' };
    }

    try {
        const key = await rotatePlaylistKey(currentUser.id);
        revalidatePath('/settings/playlist-key');
        return { key, success: true, error: null };
    } catch {
        return { ...previousState, success: false, error: 'Failed to rotate playlist key' };
    }
}

export async function forceRotatePlaylistKey(
    previousState: AdminPlaylistKeyState,
    formData: FormData,
): Promise<AdminPlaylistKeyState> {
    void previousState;
    const currentUser = await getCurrentActiveUser();
    if (currentUser?.role !== AuthRoles.Admin) {
        return { success: false, error: 'Admin access required' };
    }

    const targetUserId = formData.get('userId')?.toString();
    if (targetUserId === undefined || targetUserId === '') {
        return { success: false, error: 'Invalid user ID' };
    }

    const db = await getDb();
    const targetUser = await db.query.user.findFirst({
        where: and(
            eq(user.id, targetUserId),
            isNull(user.deletedAt),
        ),
    });
    if (targetUser === undefined) {
        return { success: false, error: 'User not found' };
    }

    try {
        await rotatePlaylistKey(targetUserId);
        revalidatePath('/users');
        revalidatePath(`/users/${targetUserId}`);
        return { success: true, error: null };
    } catch {
        return { success: false, error: 'Failed to rotate playlist key' };
    }
}
