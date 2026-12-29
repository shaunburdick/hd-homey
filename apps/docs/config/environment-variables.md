# Environment Variables

HD Homey is configured using environment variables. This guide covers all available configuration options and how to use them.

## Setting Environment Variables

### Docker Compose

The recommended approach is to use a `.env` file:

```bash
# Create .env file from example
cp .env-example .env

# Edit .env file
nano .env
```

Example `.env` file:
```bash
# Required
AUTH_SECRET=your-secret-key-here

# Optional - Auto-detection and defaults
HD_HOMEY_PROXY_HOST=                              # Auto-detects from request if blank
HD_HOMEY_DB_PATH=./data/db/hd_homey.db            # Full path to database file
HD_HOMEY_TRANSCODE_DIR=./data/transcoding         # Defaults to ./data/transcoding (relative to the working directory)
HD_HOMEY_STREAM_TOKEN_EXPIRY=43200                # 12 hours
FFMPEG_PATH=ffmpeg                                # Resolved through the system PATH
BETTER_AUTH_URL=http://localhost:3000             # Falls back to NEXTAUTH_URL, then http://localhost:3000 — set explicitly on non-localhost origins
AUTH_SECURE_COOKIES=                              # Defaults to true in production
NODE_ENV=production
```

Then reference in `compose.yml`:
```yaml
services:
  hd-homey:
    environment:
      - AUTH_SECRET=${AUTH_SECRET}
      - HD_HOMEY_PROXY_HOST=${HD_HOMEY_PROXY_HOST:-}
    # ... other config
```

### Docker Run

Pass variables directly with `-e` flags:

```bash
docker run -d \
  -e AUTH_SECRET=your-secret-key \
  -e HD_HOMEY_PROXY_HOST=https://tuner.example.com \
  ghcr.io/shaunburdick/hd-homey:latest
```

### From Source

Create a `.env` file in the project root:

```bash
cp .env-example .env
nano .env
```

The `.env` file is automatically loaded by Next.js during development and production builds.

## Required Variables

### AUTH_SECRET

**Purpose**: Encryption key for Better-Auth session tokens and cryptographic operations.

**Format**: A long random string (base64 recommended)

**Example**:
```bash
AUTH_SECRET=xK8fN2mP9vQ7wR5tY3uI6oL1nM4bV0cZ
```

**Generation**:
```bash
# Generate a secure random secret
openssl rand -base64 32
```

**Security Notes**:
- ⚠️ **Never commit this to version control**
- ⚠️ **Keep this secret secure** - anyone with this value can forge session tokens
- ⚠️ **Changing this invalidates all existing sessions** - users will need to sign in again
- ✅ Use a different value for each environment (dev, staging, production)

::: danger Keep It Secret and Stable
Set a strong `AUTH_SECRET` before first use and never use the example value in production. Anyone with this value can forge session tokens. Changing it signs every user out and revokes all playlist keys (owners re-provision their key from their profile page).

## Optional Variables

### HD_HOMEY_PROXY_HOST

**Purpose**: External URL for HD Homey, used to generate stream URLs.

**Format**: Full URL including protocol (http:// or https://)

**Default**: When blank, derived per request from the request URL origin (scheme + host as seen by the server)

**Required**: No - leave blank for auto-detection

**Example**:
```bash
# Auto-detect (recommended for most setups)
HD_HOMEY_PROXY_HOST=

# Explicit URL (for complex proxy configurations)
HD_HOMEY_PROXY_HOST=https://tuner.example.com
```

**When to set explicitly**:
- Running behind a reverse proxy with complex routing
- Auto-detection returns incorrect URLs (e.g., internal IPs instead of external domain)
- Need consistent URLs regardless of how users access HD Homey

**When to leave blank (auto-detect)**:
- Local network access only
- Simple reverse proxy setups where headers are forwarded correctly
- Single access point (one domain/IP)

::: tip Auto-Detection Behavior
When `HD_HOMEY_PROXY_HOST` is blank, stream and playlist URLs are built from the incoming request's origin (the scheme and host the server sees). This works for most configurations including simple reverse proxies. Only set `HD_HOMEY_PROXY_HOST` explicitly if generated URLs use the wrong host. There is no `AUTH_TRUST_HOST` setting — HD Homey does not read one (see below).
:::

::: tip Reverse Proxy Setup
When using a reverse proxy:
1. Leave `HD_HOMEY_PROXY_HOST` blank to use auto-detection, or set it explicitly if URLs come out wrong
2. Set `BETTER_AUTH_URL` to your external origin — auth URLs are not detected from headers
3. Configure the proxy to forward `Host` and `X-Forwarded-Host` headers, and to not buffer the signal SSE stream (the server sets `X-Accel-Buffering: no`)
4. Use HTTPS with valid SSL certificates for security
:::

### HD_HOMEY_DB_PATH

**Purpose**: Full path to the SQLite database file.

**Format**: Filesystem path to database file (relative or absolute)

**Default**: `./data/db/hd_homey.db`

**Example**:
```bash
# Relative path (default)
HD_HOMEY_DB_PATH=./data/db/hd_homey.db

# Absolute path
HD_HOMEY_DB_PATH=/app/data/db/hd_homey.db

# Custom location
HD_HOMEY_DB_PATH=/var/lib/hd-homey/database.db
```

**Database directory**: The parent directory will be created automatically if it doesn't exist.

**Important**:
- Must specify the full path including filename (not just directory)
- Parent directory must be writable by the application
- Database file will be created on first run
- Should be backed up regularly
- Use Docker volumes for persistence in containers

::: warning Full File Path Required
`HD_HOMEY_DB_PATH` must be the full path to the database file, including the filename (e.g., `/path/to/hd_homey.db`) — not just a directory. The parent directory is created automatically if it doesn't exist.
:::

### HD_HOMEY_TRANSCODE_DIR

**Purpose**: Directory for temporary transcoding output (HLS segments).

**Format**: Filesystem path (relative or absolute)

**Default**: `./data/transcoding`, relative to the process working directory. This default is **not** derived from `HD_HOMEY_DB_PATH` — the two paths are configured independently.

**Required**: No - uses default if not specified

**Example**:
```bash
# Custom location
HD_HOMEY_TRANSCODE_DIR=/tmp/transcoding
```

::: tip Docker Compose Default
The shipped `compose.yml` sets `HD_HOMEY_TRANSCODE_DIR=/tmp/transcoding` and backs it with a tmpfs volume, so in Docker the segments live in RAM rather than the `./data/transcoding` default. If you fork the compose file, keep the two in sync.
:::

**Automatic Cleanup**:
- Segments are automatically deleted when transcoding session ends
- No manual cleanup required
- Directory is created automatically if it doesn't exist

**Performance Optimization**:
For best performance, use a RAM-based filesystem (tmpfs):

```yaml
# compose.yml
volumes:
  - transcode-tmp:/tmp/transcoding

volumes:
  transcode-tmp:
    driver: local
    driver_opts:
      type: tmpfs
      device: tmpfs
      o: size=1g,uid=1001,gid=1001
```

```bash
# Then set in .env
HD_HOMEY_TRANSCODE_DIR=/tmp/transcoding
```

**Benefits of tmpfs**:
- ✅ Faster read/write (in RAM)
- ✅ Automatic cleanup on restart
- ✅ Reduces disk I/O
- ⚠️ Requires adequate RAM (allocate ~100MB per concurrent 1080p stream)

### HD_HOMEY_STREAM_TOKEN_EXPIRY

**Purpose**: Validity duration for stream authentication tokens.

**Format**: Integer (seconds)

**Default**: `43200` (12 hours)

**Example**:
```bash
# 24 hours
HD_HOMEY_STREAM_TOKEN_EXPIRY=86400

# 1 hour
HD_HOMEY_STREAM_TOKEN_EXPIRY=3600

# 7 days
HD_HOMEY_STREAM_TOKEN_EXPIRY=604800
```

**Considerations**:
- **Shorter duration**: More secure, but users need to refresh URLs more frequently
- **Longer duration**: More convenient, but increases risk if URLs are leaked
- **Recommended**: 12-24 hours for most use cases

**Token regeneration**:
Users can generate new tokens anytime by visiting the channel details page.

### FFMPEG_PATH

**Purpose**: Path to the FFmpeg binary executable.

**Format**: Filesystem path to executable

**Default**: `ffmpeg`

**Required**: No - the value is used as-is, so `ffmpeg` is resolved through the system PATH by the operating system. HD Homey does not probe other locations.

**Example**:
```bash
# Auto-detect (default - leave unset)
# FFMPEG_PATH=

# Explicit path if needed
FFMPEG_PATH=/usr/local/bin/ffmpeg

# Specific version
FFMPEG_PATH=/opt/ffmpeg-6.1/bin/ffmpeg
```

**When to set explicitly**:
- FFmpeg is not on the PATH of the user running HD Homey
- Multiple FFmpeg installs exist and you need a specific one

**Requirements**:
- HD Homey imposes no FFmpeg version gate — any version string FFmpeg reports is accepted
- Use a build with the H.264 (libx264) encoder and AAC support for transcoding; a current release is recommended
- Docker images include FFmpeg automatically

**Verification**:
```bash
# Check if FFmpeg is detected
# Docker
docker exec hd-homey ffmpeg -version

# Source install
ffmpeg -version
```

::: tip Installing FFmpeg
**Ubuntu/Debian**:
```bash
sudo apt update && sudo apt install ffmpeg
```

**macOS**:
```bash
brew install ffmpeg
```

**From source**:
See [FFmpeg Compilation Guide](https://trac.ffmpeg.org/wiki/CompilationGuide)

**Docker users**: FFmpeg is pre-installed in HD Homey Docker images - no action needed.
:::

### BETTER_AUTH_URL

**Purpose**: Base URL for Better-Auth endpoints and authentication redirects.

**Format**: Full URL including protocol (origin only, no path)

**Default**: Falls back to `NEXTAUTH_URL` if set, otherwise `http://localhost:3000`

**Required**: No for localhost use — but set it explicitly whenever you access HD Homey on a non-localhost origin (reverse proxy, remote hostname). Unlike stream URLs, this value is **not** auto-detected from request headers.

**Example**:
```bash
BETTER_AUTH_URL=https://tuner.example.com
```

**Resolution order**:
1. `BETTER_AUTH_URL` environment variable (if set)
2. `NEXTAUTH_URL` environment variable (if set)
3. `http://localhost:3000`

**When to set explicitly**:
- Running behind a reverse proxy with complex routing
- Better-Auth authentication redirects fail
- Need explicit control over authentication URLs
- Multiple domains pointing to same instance
- Required when using `HD_HOMEY_BASE_PATH` — set this to the origin only (e.g., `https://example.com`)

**When to leave blank**:
- Localhost-only access (the `http://localhost:3000` fallback matches)

::: tip Relationship to HD_HOMEY_PROXY_HOST
`HD_HOMEY_PROXY_HOST` only affects stream/playlist URLs. It does not influence auth URLs — set `BETTER_AUTH_URL` separately when needed. On a reverse-proxied origin, leaving it unset can break sign-in redirects and invitation links.
:::

### HD_HOMEY_BASE_PATH

**Purpose**: URL path prefix for sub-path deployments behind a reverse proxy.

**Format**: Path starting with `/`, no trailing slash (e.g., `/hd-homey`)

**Default**: Empty (root path — serves from `/`)

**Required**: No - only needed for sub-path deployments

**Example**:
```bash
# Root deployment (default - leave unset or empty)
# HD_HOMEY_BASE_PATH=

# Sub-path deployment at /hd-homey
HD_HOMEY_BASE_PATH=/hd-homey

# Nested sub-path
HD_HOMEY_BASE_PATH=/media/hd-homey
```

**When to use**:
- Reverse proxying HD Homey at a sub-path (e.g., `https://example.com/hd-homey/`)
- Sharing a domain with other applications

**Required companion variables**:

When `HD_HOMEY_BASE_PATH` is set, you should also set:
- `BETTER_AUTH_URL` — set to the **origin only** (e.g., `https://example.com`), NOT including the path

**Important**:
- Must start with `/`
- Must NOT end with `/`
- Is applied at **runtime**: the value is injected into each page when it is served, so changing it only requires a restart — no image rebuild

**Reverse proxy configuration**:

When serving HD Homey at a sub-path, configure your reverse proxy to forward the sub-path to HD Homey (stripping the prefix or passing it through, per your proxy setup) and to forward the `Host` and `X-Forwarded-*` headers. The exact proxy block depends on your proxy; test sign-in and stream URLs after configuring it.

::: tip Restart, Don't Rebuild
`HD_HOMEY_BASE_PATH` is read from the environment at runtime by the running server — it is not baked into the build. After changing it, restart the container (`docker compose restart`) and you are done.

::: tip Full Sub-Path Example
```bash
# .env for sub-path deployment at https://example.com/hd-homey
HD_HOMEY_BASE_PATH=/hd-homey
BETTER_AUTH_URL=https://example.com
AUTH_SECRET=your-secret-key
```
:::

### NEXTAUTH_URL

**Purpose**: Fallback for `BETTER_AUTH_URL` (legacy compatibility).

**Format**: Full URL including protocol

**Default**: Only consulted as a fallback when `BETTER_AUTH_URL` is unset; final fallback is `http://localhost:3000`

**Example**:
```bash
NEXTAUTH_URL=https://tuner.example.com
```

**Note**: `BETTER_AUTH_URL` takes precedence if both are set.

### NODE_ENV

**Purpose**: Runtime environment mode.

**Format**: String (`development`, `production`, `test`)

**Default**: Managed by Next.js itself (`development` for `next dev`, `production` for `next start`)

**Example**:
```bash
NODE_ENV=production
```

**Effects relevant to HD Homey**:
- `AUTH_SECURE_COOKIES` defaults to `true` when `NODE_ENV=production`, `false` otherwise (an explicit `AUTH_SECURE_COOKIES` value always wins)
- Outside production the logger pretty-prints to the console; in production it emits structured logs

**Docker default**: The Docker image sets `NODE_ENV=production`.

### LOG_LEVEL

::: warning Not Currently Honoured
The shipped `compose.yml` passes `LOG_LEVEL` (default `info`), but **the application does not read it** — log verbosity is not configurable through this variable today. It is kept here only so you are not surprised when changing it has no effect. (Whether it should be implemented or removed from the compose file is an open maintainer decision.)
:::

The logger runs with pino defaults: pretty-printed output outside production, structured JSON in production.

### AUTH_SECURE_COOKIES

**Purpose**: Controls the `Secure` flag on Better-Auth session cookies.

**Format**: Boolean (`true`, `false`)

**Default**: `true` when `NODE_ENV=production`, `false` otherwise

**Example**:
```bash
# Disable secure cookies (for local HTTP access)
AUTH_SECURE_COOKIES=false

# Force secure cookies (even in development)
AUTH_SECURE_COOKIES=true
```

**When to set to `false`**:
- Accessing HD Homey over HTTP on a local network
- Login keeps redirecting to sign-in page via HTTP but works via HTTPS
- Running without a TLS-terminating reverse proxy

**When to leave at default**:
- Accessing HD Homey exclusively over HTTPS
- Behind a reverse proxy with TLS termination (HAProxy, nginx, Caddy)
- Development environment (defaults to `false` automatically)

::: warning Security Note
Setting `AUTH_SECURE_COOKIES=false` allows the session cookie to be transmitted over unencrypted HTTP. Only do this on trusted networks. Your session token can be intercepted by anyone on the same network.
:::

### AUTH_TRUST_HOST

::: warning Not Read by HD Homey
The shipped `compose.yml` sets `AUTH_TRUST_HOST=true`, but **no HD Homey code reads this variable** — it is a leftover from the pre-Better-Auth era. It has no effect on header handling. For proxy deployments:

- Stream URLs: leave `HD_HOMEY_PROXY_HOST` blank for per-request detection, or set it explicitly
- Auth URLs: set `BETTER_AUTH_URL` explicitly (no header auto-detection)

:::

### FFMPEG_THREADS

::: warning Not Currently Honoured
The shipped `compose.yml` passes `FFMPEG_THREADS` (default `2`), but **the application does not read it** — FFmpeg is started without a `-threads` argument, so thread count follows FFmpeg defaults and your CPU. Changing this variable has no effect today. (Whether it should be implemented or removed from the compose file is an open maintainer decision.)
:::

## Configuration Examples

### Local Network Only

```bash
# .env
AUTH_SECRET=xK8fN2mP9vQ7wR5tY3uI6oL1nM4bV0cZ

# Optional - Use defaults and auto-detection
# HD_HOMEY_PROXY_HOST=          # Auto-detect from request
# HD_HOMEY_DB_PATH=./data/db/hd_homey.db  # Default location
# BETTER_AUTH_URL=http://localhost:3000  # Fallback only when unset; set explicitly on non-localhost origins

NODE_ENV=production
```

### Remote Access with Reverse Proxy

```bash
# .env
AUTH_SECRET=xK8fN2mP9vQ7wR5tY3uI6oL1nM4bV0cZ

# Explicit external URL (or leave blank to auto-detect)
HD_HOMEY_PROXY_HOST=https://tuner.example.com

# Auth URLs are not auto-detected; set the origin explicitly
BETTER_AUTH_URL=https://tuner.example.com

NODE_ENV=production
```

### Development Setup

```bash
# .env
AUTH_SECRET=dev-secret-not-for-production

# Custom paths for development
HD_HOMEY_DB_PATH=./dev-data/db/hd_homey.db
HD_HOMEY_TRANSCODE_DIR=./dev-data/transcoding

NODE_ENV=development
```

### High-Performance Setup

```bash
# .env
AUTH_SECRET=xK8fN2mP9vQ7wR5tY3uI6oL1nM4bV0cZ

# Use tmpfs for transcoding (configure in docker-compose)
HD_HOMEY_TRANSCODE_DIR=/tmp/transcoding

NODE_ENV=production
```

### Sub-Path Reverse Proxy

For deployments at a URL prefix (e.g., `https://example.com/hd-homey`):

```bash
# .env
AUTH_SECRET=xK8fN2mP9vQ7wR5tY3uI6oL1nM4bV0cZ

# Sub-path prefix (must match your reverse proxy config)
HD_HOMEY_BASE_PATH=/hd-homey

# Origin without the sub-path (required with HD_HOMEY_BASE_PATH)
BETTER_AUTH_URL=https://example.com

NODE_ENV=production
```

::: tip Restart Only
After setting or changing `HD_HOMEY_BASE_PATH`, just restart:
```bash
docker compose restart
```
It is applied at runtime — no image rebuild is needed.
:::

## Environment Variable Priority

When multiple methods set the same variable:

1. **Docker run `-e` flags** (highest priority)
2. **Docker Compose `environment:` section**
3. **`.env` file referenced by Docker Compose**
4. **Container's built-in defaults** (lowest priority)

## Verification

Check which environment variables are active:

```bash
# Docker Compose
docker compose exec hd-homey env | grep HD_HOMEY

# Docker Run
docker exec hd-homey env | grep HD_HOMEY
```

At startup HD Homey logs the active non-secret configuration (database path, proxy host, transcoding directory, token expiry, and similar) — check the startup log with `docker compose logs hd-homey`. The About page shows the version and tech stack only; it does not display configuration.

## Troubleshooting

### Changes Not Taking Effect

**Solution**: Restart the application after modifying environment variables.

```bash
# Docker Compose
docker compose restart

# Docker Run
docker restart hd-homey

# From source
# Stop dev server (Ctrl+C) and restart
npm run dev
```

### Sign-In Problems After Changing Configuration

If sign-in loops or stream URLs stop working after an environment change:

1. Verify `.env` file exists and `AUTH_SECRET` is set in `.env`
2. Ensure Docker Compose references `${AUTH_SECRET}` — and that the value did not change accidentally (a new secret signs everyone out and revokes playlist keys)
3. Restart the container and check the startup log for the active configuration

### Stream URLs Using Wrong Domain

**Problem**: Stream URLs contain internal IP instead of external domain

**Solution**:
1. **Try auto-detection first**: Leave `HD_HOMEY_PROXY_HOST` blank and ensure the proxy forwards `Host` / `X-Forwarded-Host` headers correctly
2. **If auto-detection fails**: Set `HD_HOMEY_PROXY_HOST` explicitly to your external URL
3. Restart HD Homey and verify stream URLs

## Security Best Practices

1. **Use a strong AUTH_SECRET**
   - Long and random (`openssl rand -base64 32` yields 44 characters)
   - Different for each environment

2. **Protect .env files**
   ```bash
   chmod 600 .env
   ```
   - Add `.env` to `.gitignore`
   - Never commit to version control

3. **Rotate secrets only when needed**
   - Changing `AUTH_SECRET` signs everyone out and revokes all playlist keys, so treat it as an incident response (suspected compromise), not routine maintenance
   - Regenerate the stream secret (Settings → Stream Authentication) if stream URLs have leaked; this invalidates HMAC stream tokens but not playlist keys

4. **Use HTTPS for remote access**
   - Set `HD_HOMEY_PROXY_HOST` with `https://`
   - Configure reverse proxy with valid SSL certificates
   - Disable HTTP access from internet

5. **Minimize exposed variables**
   - Only set variables you need
   - Use defaults when appropriate
   - Document custom values for team members

## Next Steps

- **[Database Configuration](/config/database)** - Learn about database management and backups
- **[Installation Guide](/getting-started/installation)** - Return to installation instructions
- **[Troubleshooting](/troubleshooting/)** - Solve common configuration issues
