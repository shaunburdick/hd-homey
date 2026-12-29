# Stream Security

HD Homey uses session authentication for the web interface, expiring stream tokens for direct/HLS links, and long-lived per-user playlist keys for external M3U players.

## Overview

Interactive pages require a signed-in session. External players can use either a time-limited HMAC stream token or the owner's long-lived playlist key in the stream URL's `token` query parameter. HLS playlists and segments continue to use HMAC stream tokens.

This keeps player access independent of browser cookies while preserving owner control over long-lived playlist access.

## How Stream Tokens Work

### Token Generation

When you access a channel:

1. HD Homey generates a unique token for that stream
2. Token includes: tuner ID, channel ID, expiration time
3. Token is signed with stream secret (HMAC-SHA256)
4. Token is embedded in stream URL

### Token Validation

When the browser requests video:

1. HD Homey extracts token from URL
2. Verifies signature matches stream secret
3. Checks expiration time hasn't passed
4. Grants or denies access

::: tip No Cookies Required
Stream tokens work without cookies, making them compatible with media players, mobile apps, and other devices.
:::

## Token Expiration

### Default Duration

Direct stream URLs generated from channel pages are valid for **12 hours** by default. Per-user playlist keys do not use this expiry; a playlist entry can start a new stream until its key is rotated or its owner is inactive.

### Customizing Expiration

Change duration via environment variable:

```bash
# 24 hours
HD_HOMEY_STREAM_TOKEN_EXPIRY=86400

# 1 hour
HD_HOMEY_STREAM_TOKEN_EXPIRY=3600

# 7 days
HD_HOMEY_STREAM_TOKEN_EXPIRY=604800
```

### Getting New Tokens

When a token expires:
1. Return to the channel details page
2. New token is automatically generated
3. Copy the new stream URL

## Per-User Playlist Keys

Each user has a long-lived key for the all-stations M3U playlist. Open the Playlist Key section on your profile page to view or rotate your own key. The playlist endpoint is `/api/channels/playlist.m3u?token={your-key}`; every entry carries the same key to the raw stream route. Treat the full playlist URL and its entries as secrets. Rotating a key immediately invalidates the previous key in every player.

Admins can force-rotate a user's key from that user's management page, but cannot view the key. After an Admin force-rotates, the owner must open the Playlist Key section of their profile page to see the replacement.

Changing `AUTH_SECRET` intentionally revokes every playlist key because the stored digest and encrypted key can no longer be used. To recover, the owner opens their profile page; a missing or undecryptable key is replaced and displayed without an error. An Admin can instead force-rotate the key, after which the owner retrieves it from their own profile page. Update every configured player with the replacement key before its next request.

::: warning Keep playlist keys private
Anyone with the playlist URL or one of its entry URLs can access the owner's eligible channels. Do not share those URLs publicly. Rotate the key if it is exposed.
:::

## Stream Secret Management

### What Is the Stream Secret?

The stream secret is a cryptographic key used to sign stream tokens:
- Unique to your HD Homey installation
- Generated automatically on first run
- Stored in the database
- Managed by administrators

### Viewing the Stream Secret

Admins can view (partial) stream secret:

1. Navigate to **Settings**
2. View **Stream Authentication** section
3. Secret is partially visible (first/last characters shown)

::: warning Keep Secret Secure
Never share your stream secret publicly. Anyone with this value can generate valid stream URLs.
:::

### Regenerating the Secret

Admins can regenerate the stream secret to invalidate all existing URLs:

1. Navigate to **Settings**
2. Find **Stream Authentication** section
3. Click **"Regenerate Stream Secret"**
4. Confirm action

**Effects**:
- ✅ All existing HMAC stream-token URLs become invalid immediately
- ✅ New tokens use new secret
- ⚠️ Users must get new URLs from channel pages
- Per-user playlist keys are separate and are not changed by stream-secret regeneration

### When to Regenerate

Regenerate the stream secret when:
- Stream URLs have been leaked publicly
- Suspected unauthorized access
- Suspected compromise of stream URLs (routine timed rotation is optional advice, not a requirement)
- After removing an untrusted admin user

## Security Best Practices

### Protect Stream URLs

Stream URLs grant access to your content:
- Don't share publicly or on social media
- Don't post in forums or support tickets
- Use private/encrypted channels when sharing
- Regenerate secret if URLs are leaked

### Token Expiration Strategy

Choose expiration based on your security needs:

| Duration | Best For | Security Level |
|----------|----------|----------------|
| 1 hour | High security, frequent manual sharing | Highest |
| 12 hours (default) | Balanced convenience and security | High |
| 24 hours | Convenience, trusted users only | Medium |
| 7 days | Maximum convenience, low risk environment | Lower |

### Admin Access Control

- Limit admin accounts to trusted individuals
- Admin users can regenerate stream secrets
- Review admin accounts regularly
- Remove admin access when no longer needed

### Network Security

Additional security layers:
- Use HTTPS with reverse proxy for remote access
- Configure firewall rules to limit access
- Consider VPN for external access
- Monitor access logs for suspicious activity

## Troubleshooting

### 401/403 Credential Error

**Symptoms**: A playlist or stream URL returns 401 or 403

**Causes**:
- The `token` parameter is missing
- The playlist key was rotated or `AUTH_SECRET` changed
- A stream token expired or its signature is invalid
- System clock skew

**Solutions**:
1. For a direct stream token, get a new URL from the channel details page
2. For a playlist key, visit the Playlist Key section of your profile page to view or recover the key, then update every configured player
3. Check system time is accurate

### Token Expires Too Quickly

**Symptoms**: Stream URLs stop working faster than expected

**Causes**:
- Incorrect `HD_HOMEY_STREAM_TOKEN_EXPIRY` value
- System time/timezone issues

**Solutions**:
1. Check `HD_HOMEY_STREAM_TOKEN_EXPIRY` environment variable
2. Verify system time is accurate (NTP sync recommended)
3. Increase expiration time if too short for your needs

### Stream Secret Regeneration Failed

**Symptoms**: Error when trying to regenerate secret

**Causes**:
- Database write error
- Permission issues

**Solutions**:
1. Check HD Homey logs for error details
2. Verify database is writable
3. Ensure sufficient disk space
4. Restart HD Homey and retry

## Technical Details

### Token Format

The served token is a base64url encoding of a colon-joined payload plus its signature:

```
payload   = tunerId + ":" + channelId + ":" + expiresAt(epoch seconds)
signature = first 32 hex chars of HMAC-SHA256(streamSecret, payload), truncated
token     = base64url(payload + ":" + signature)
```

**URL Format**:
```
/tuners/[tunerId]/channel/[channelId]/stream?token=[token]
```

The receiver decodes the payload, recomputes the signature, compares it in constant time, and checks `expiresAt` has not passed.

### Security Properties

- **Unforgeable**: Without stream secret, cannot create valid tokens
- **Time-limited**: Tokens expire automatically
- **Tamper-proof**: Modifying URL invalidates signature
- **Stateless**: No server-side session storage needed

Playlist keys are separate from these HMAC tokens. The key is stored as an authenticated-encryption envelope plus an `AUTH_SECRET`-derived HMAC digest; the plaintext is not stored. Changing `AUTH_SECRET` invalidates the playlist keys, which owners recover from their profile page.

### Implementation

- Signing: Node.js `crypto.createHmac('sha256', secret)`
- Validation: Constant-time comparison to prevent timing attacks
- Storage: Stream secret stored in `settings` table

## Next Steps

- **[User Management](/features/user-management)** - Managing user access
- **[Environment Variables](/config/environment-variables)** - Configure token expiration
- **[Channel Management](/features/channel-management)** - Accessing streams
