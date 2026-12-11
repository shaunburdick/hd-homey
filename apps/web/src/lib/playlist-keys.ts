import crypto from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import Config from '@/lib/config';
import { getDb } from '@/lib/database/db';
import { playlistKeys, user } from '@/lib/database/schema';

const PLAYLIST_KEY_BYTES = 32;
const DERIVED_KEY_BYTES = 32;
const NONCE_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const ENVELOPE_VERSION = 'v1';
const DERIVATION_SALT = Buffer.from('hd-homey:playlist-key:v1');
const ENVELOPE_AAD = Buffer.from('hd-homey:playlist-key-envelope:v1');
const PLAYLIST_KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function isPlaylistKeyFormat(value: string): boolean {
    return PLAYLIST_KEY_PATTERN.test(value);
}

export interface PlaylistKeyOwner {
    userId: string;
}

function getAuthSecret(): string {
    const secret = process.env.AUTH_SECRET ?? Config.AUTH_SECRET;
    if (secret.length === 0) {
        throw new Error('AUTH_SECRET is required for playlist keys');
    }
    return secret;
}

function deriveKey(purpose: 'lookup' | 'encryption', authSecret: string): Buffer {
    return Buffer.from(crypto.hkdfSync(
        'sha256',
        Buffer.from(authSecret, 'utf8'),
        DERIVATION_SALT,
        Buffer.from(`hd-homey:playlist-key:${purpose}:v1`),
        DERIVED_KEY_BYTES,
    ));
}

export function createPlaylistKeyDigest(key: string, authSecret = getAuthSecret()): string {
    return crypto
        .createHmac('sha256', deriveKey('lookup', authSecret))
        .update(key, 'utf8')
        .digest('hex');
}

export function encryptPlaylistKey(key: string, authSecret = getAuthSecret()): string {
    const nonce = crypto.randomBytes(NONCE_BYTES);
    const cipher = crypto.createCipheriv(
        'aes-256-gcm',
        deriveKey('encryption', authSecret),
        nonce,
    );
    cipher.setAAD(ENVELOPE_AAD);
    const ciphertext = Buffer.concat([
        cipher.update(key, 'utf8'),
        cipher.final(),
    ]);

    return [
        ENVELOPE_VERSION,
        nonce.toString('base64url'),
        cipher.getAuthTag().toString('base64url'),
        ciphertext.toString('base64url'),
    ].join('.');
}

interface ParsedKeyEnvelope {
    nonce: Buffer;
    authTag: Buffer;
    ciphertext: Buffer;
}

function parseKeyEnvelope(envelope: string): ParsedKeyEnvelope | null {
    const parts = envelope.split('.');
    if (parts.length !== 4 || parts[0] !== ENVELOPE_VERSION) {
        return null;
    }

    const nonceText = parts[1];
    const authTagText = parts[2];
    const ciphertextText = parts[3];
    if (
        nonceText === undefined ||
        authTagText === undefined ||
        ciphertextText === undefined
    ) {
        return null;
    }

    const nonce = Buffer.from(nonceText, 'base64url');
    const authTag = Buffer.from(authTagText, 'base64url');
    const ciphertext = Buffer.from(ciphertextText, 'base64url');
    if (nonce.length !== NONCE_BYTES || authTag.length !== AUTH_TAG_BYTES) {
        return null;
    }

    return { nonce, authTag, ciphertext };
}

export function decryptPlaylistKey(
    envelope: string,
    authSecret = getAuthSecret(),
): string | null {
    const parsedEnvelope = parseKeyEnvelope(envelope);
    if (parsedEnvelope === null) {
        return null;
    }

    try {
        const decipher = crypto.createDecipheriv(
            'aes-256-gcm',
            deriveKey('encryption', authSecret),
            parsedEnvelope.nonce,
        );
        decipher.setAAD(ENVELOPE_AAD);
        decipher.setAuthTag(parsedEnvelope.authTag);
        const key = Buffer.concat([
            decipher.update(parsedEnvelope.ciphertext),
            decipher.final(),
        ]).toString('utf8');

        return isPlaylistKeyFormat(key) ? key : null;
    } catch {
        return null;
    }
}

function generatePlaylistKey(): string {
    return crypto.randomBytes(PLAYLIST_KEY_BYTES).toString('base64url');
}

async function replacePlaylistKey(userId: string): Promise<string> {
    const key = generatePlaylistKey();
    const keyDigest = createPlaylistKeyDigest(key);
    const encryptedKey = encryptPlaylistKey(key);
    const db = await getDb();
    await db
        .insert(playlistKeys)
        .values({
            userId,
            keyDigest,
            encryptedKey,
        })
        .onConflictDoUpdate({
            target: playlistKeys.userId,
            set: { keyDigest, encryptedKey },
        });
    return key;
}

export async function getOrCreatePlaylistKey(userId: string): Promise<string> {
    const db = await getDb();
    const storedKey = await db.query.playlistKeys.findFirst({
        where: eq(playlistKeys.userId, userId),
    });

    if (storedKey !== undefined) {
        const decryptedKey = decryptPlaylistKey(storedKey.encryptedKey);
        if (
            decryptedKey !== null &&
            createPlaylistKeyDigest(decryptedKey) === storedKey.keyDigest
        ) {
            return decryptedKey;
        }
    }

    return await replacePlaylistKey(userId);
}

export async function rotatePlaylistKey(userId: string): Promise<string> {
    return await replacePlaylistKey(userId);
}

export async function findPlaylistKeyOwner(key: string): Promise<PlaylistKeyOwner | null> {
    if (!isPlaylistKeyFormat(key)) {
        return null;
    }

    const db = await getDb();
    const matchingKey = await db.query.playlistKeys.findFirst({
        where: eq(playlistKeys.keyDigest, createPlaylistKeyDigest(key)),
    });
    if (matchingKey === undefined) {
        return null;
    }

    const owner = await db.query.user.findFirst({
        where: and(
            eq(user.id, matchingKey.userId),
            eq(user.isActive, true),
            isNull(user.deletedAt),
        ),
    });
    return owner === undefined ? null : { userId: owner.id };
}
