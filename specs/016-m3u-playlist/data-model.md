# Data Model: Per-User Playlist Keys

## PlaylistKey

Represents the one long-lived external-player credential owned by a user.

### Fields

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `user_id` | TEXT | Primary key; foreign key to `user.id`; cascade on hard delete | Enforces at most one key per user. Existing users have no row until a key is provisioned. |
| `key_digest` | TEXT | NOT NULL, UNIQUE | HMAC-SHA-256 digest using a purpose-derived key from `AUTH_SECRET`; supports indexed credential lookup without storing the plaintext key. |
| `encrypted_key` | TEXT | NOT NULL | Versioned AES-256-GCM envelope containing the nonce, authentication tag, and encrypted key; decryptable only by the server using a separately derived key from `AUTH_SECRET`. |

### Indexes

- Unique index on `key_digest` — resolves a presented playlist key to its owner.
- Primary key on `user_id` — supports one-key-per-user lookup and rotation.

### Relationships

- One `PlaylistKey` belongs to one `user`.
- A user has zero or one `PlaylistKey`; the row is created lazily on first key-settings access or Admin force-rotation.

### Validation and lifecycle

- Generate the plaintext credential from 32 cryptographically random bytes and encode it URL-safely.
- Never store or log the plaintext credential.
- Only the owner may decrypt and view the key. An Admin may replace another user's key without retrieving its value.
- Owner or Admin rotation replaces the digest and encrypted envelope, invalidating the prior key immediately; no key history is retained.
- Credential lookup rejects inactive or soft-deleted owners.
- All fields are internal to the server-side Drizzle model and are not exposed as Better-Auth user/session fields.
- Changing `AUTH_SECRET` intentionally makes every existing playlist key unusable: the stored digest no longer matches and the encrypted envelope cannot be decrypted.
- If an owner's key row is missing or its envelope cannot be decrypted, the next key-settings visit replaces it with a fresh key and displays that key without surfacing a decryption error. An Admin may instead force-rotate it without viewing the value; the owner retrieves the replacement from their own settings page.
- Every configured player must be updated with the replacement key after recovery. No attempt is made to preserve playlist keys across `AUTH_SECRET` changes.
