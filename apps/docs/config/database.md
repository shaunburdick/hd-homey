# Database Configuration

HD Homey uses SQLite for data storage, managed by Drizzle ORM. This guide covers database setup, maintenance, backups, and troubleshooting.

## Database Overview

### Technology Stack

- **Database**: SQLite 3
- **ORM**: Drizzle ORM
- **Migrations**: Drizzle Kit
- **Driver**: better-sqlite3 (Node.js)

### Why SQLite?

HD Homey chose SQLite for several key advantages:

- ✅ **Zero configuration** - No separate database server required
- ✅ **Single file** - Easy backups and migrations
- ✅ **Zero administration** - No separate database server to run or tune
- ✅ **ACID compliant** - Data integrity guarantees
- ✅ **Portable** - Works on any platform
- ✅ **Reliable** - Battle-tested for decades

## Database Location

### Default Path

The database file path is specified by `HD_HOMEY_DB_PATH`:

**Default value**: `./data/db/hd_homey.db`

::: warning Full File Path Required
`HD_HOMEY_DB_PATH` specifies the full path to the database file, including the filename — not just a directory. The parent directory is created automatically if it doesn't exist.
:::

### Docker Volumes

Docker Compose automatically creates persistent volumes:

```yaml
volumes:
  - data:/app/data  # Named volume declared in the shipped compose.yml; contains the database
```

The database file is stored at:
```
/app/data/db/hd_homey.db
```

### Custom Path

Set a custom database location via environment variable:

```bash
# .env
HD_HOMEY_DB_PATH=/custom/path/to/db/hd_homey.db
```

::: warning File Path Requirements
The database configuration requires:
- Full path including filename (e.g., `/path/to/hd_homey.db`)
- Parent directory must be writable by the HD Homey process
- Parent directory created automatically if it doesn't exist
- File persistent across restarts (use Docker volumes)
- Regular backups recommended
:::

## Database Schema

### Tables

HD Homey's database contains these tables:

#### Authentication Tables (Better-Auth)

Better-Auth generates these tables. Database columns are **snake_case** (`created_at`, `is_active`); the camelCase names (`createdAt`, `isActive`) exist only in TypeScript. Timestamps in these tables are stored as epoch milliseconds.

- **user** - User accounts
  - Columns: `id`, `name`, `email`, `email_verified`, `image`, `created_at`, `updated_at`, `username`, `display_username`, `role` (`admin`/`viewer`), `is_active`, `deleted_at` (soft delete)
- **session** - Database-backed sessions (kept for future use; sign-in currently uses JWT sessions)
  - Columns: `id`, `expires_at`, `token`, `created_at`, `updated_at`, `ip_address`, `user_agent`, `user_id`
- **account** - Credential/password records
  - Columns: `id`, `account_id`, `provider_id`, `user_id`, `access_token`, `refresh_token`, `id_token`, `access_token_expires_at`, `refresh_token_expires_at`, `scope`, `password`, `created_at`, `updated_at`
- **verification** - Verification/password-reset tokens
  - Columns: `id`, `identifier`, `value`, `expires_at`, `created_at`, `updated_at`
- **playlist_keys** - Per-user M3U playlist keys (digest + encrypted key; see [Stream Security](/features/stream-security))
  - Columns: `user_id` (primary key), `key_digest`, `encrypted_key`

#### Application Tables

- **tuners** - HDHomeRun devices
  - Columns: `id`, `name`, `path` (device base URL), `last_scanned`, `is_active`, `created_at`, `modified_at`, `deleted_at`
- **channels** - Channel lineup, unique per (`fk_tuner`, `guideNumber`)
  - Columns: `id`, `fk_tuner` (→ `tuners.id`), `guideNumber`, `guideName`, `videoCodec`, `audioCodec`, `hd`, `url`, `is_active`, `created_at`, `modified_at`, `deleted_at`
- **settings** - Application configuration key/value store
  - Columns: `key`, `value`, `created_at`, `modified_at`
- **invitations** - One-time invitation links (see [User Invitations](/features/user-invitations))
  - Columns: `id`, `token`, `role` (`admin`/`viewer`), `note` (max 200 chars), `created_by`, `created_at`, `expires_at`, `used_at`, `used_by`, `revoked_at`, `revoked_by`
- **device_codes** - Device-pairing codes (see [Device Pairing API](/api/device-pairing))
  - Columns: `id`, `code`, `device_name`, `device_type`, `status` (`pending`/`authorized`/`expired`/`denied`), `created_at`, `expires_at`, `authorized_at`, `authorized_by`, `ip_address`, `user_agent`
- **user_channel_preferences** - Per-user favorites/hidden flags (see [Channel Favorites](/features/channel-favorites))
  - Columns: `id`, `user_id`, `channel_id`, `is_favorite`, `is_hidden`, `updated_at`; unique on (`user_id`, `channel_id`)

### Schema File

The complete schema is defined in:
```
apps/web/src/lib/database/schema.ts
```

View the schema using Drizzle Studio (see [Database Tools](#database-tools) below).

## Migrations

### Automatic Migrations

HD Homey automatically runs database migrations on startup:

1. Application starts
2. Checks for pending migrations
3. Applies migrations in order
4. Continues startup

**Docker**: Migrations run automatically via `docker-entrypoint.sh`

**From Source**: Migrations run via `npm run dev` (the `predev` hook) or manually. `npm start` does **not** run them — apply them first with `npm run db:migrate` (see [Installation](/getting-started/installation#production-build))

### Migration Files

Migration SQL files are stored in:
```
apps/web/migrations/
├── 0000_large_microchip.sql
├── 0001_plain_junta.sql
├── 0003_curly_celestials.sql
├── 0003_smart_bruce_banner.sql
├── 0004_sudden_shadowcat.sql
└── meta/
    └── _journal.json              # Migration history
```

::: warning Duplicate 0003 Prefix
Two migration files share the `0003` prefix (`0003_curly_celestials.sql` and `0003_smart_bruce_banner.sql`). Drizzle orders them by journal entry, so fresh installs apply both — but it is a known wart worth an engineer cleanup.
:::

### Manual Migration

To manually run migrations:

```bash
# Docker
docker exec hd-homey npm run db:migrate

# From source
npm run db:migrate
```

### Creating New Migrations

If you're developing HD Homey and modifying the schema:

1. **Edit schema**: Modify `apps/web/src/lib/database/schema.ts`

2. **Generate migration**:
   ```bash
   npm run db:generate
   ```

3. **Review migration**: Check `apps/web/migrations/` for the new SQL file

4. **Apply migration**:
   ```bash
   npm run db:migrate
   ```

::: warning Schema Changes
Modifying the database schema requires understanding of SQL and database design. Always test schema changes in a development environment before applying to production.
:::

## Database Tools

### Drizzle Studio

Drizzle Studio provides a web-based database browser:

```bash
# From source
npm run db:studio

# Opens at http://localhost:3002
```

**Features**:
- Browse all tables and data
- View relationships
- Execute queries (read-only recommended)
- Inspect schema

::: tip Docker Studio Access
Drizzle Studio requires filesystem access to the database. Run it from a source installation or use `docker exec` to access the database file directly.
:::

### SQLite CLI

Access the database directly using SQLite command-line:

```bash
# Docker
docker exec -it hd-homey sqlite3 /app/data/db/hd_homey.db

# From source
sqlite3 ./data/db/hd_homey.db
```

**Common queries**:
```sql
-- List all tables
.tables

-- View table schema
.schema user

-- Count users
SELECT COUNT(*) FROM user;

-- View tuners
SELECT id, name, path, is_active FROM tuners;

-- View channels by tuner (tuners.id is an integer; channels reference it via fk_tuner)
SELECT guideName, guideNumber FROM channels
WHERE fk_tuner = 1 AND deleted_at IS NULL;

-- Pending invitations
SELECT id, role, note, expires_at FROM invitations
WHERE used_at IS NULL AND revoked_at IS NULL;
```

**Exit**: Type `.quit`

## Backups

### Why Backup?

Regular backups protect against:
- Hardware failure
- Accidental data deletion
- Database corruption
- Version upgrade issues

### Backup Methods

#### Method 1: File Copy (Recommended)

SQLite databases are single files - simply copy the file:

```bash
# Docker
docker exec hd-homey cp /app/data/db/hd_homey.db /app/data/db/hd_homey.db.backup
docker cp hd-homey:/app/data/db/hd_homey.db.backup ./backup/hd_homey-$(date +%Y%m%d).db

# From source
cp ./data/db/hd_homey.db ./backups/hd_homey-$(date +%Y%m%d).db
```

#### Method 2: SQLite Backup Command

Use SQLite's built-in backup:

```bash
# Docker
docker exec hd-homey sqlite3 /app/data/db/hd_homey.db ".backup /app/data/db/hd_homey.db.backup"

# From source
sqlite3 ./data/db/hd_homey.db ".backup ./backups/hd_homey-$(date +%Y%m%d).db"
```

#### Method 3: Docker Volume Backup

Backup the entire data volume:

The shipped compose file stores data in the named volume `data`, mounted at `/app/data` in the container. Docker prefixes the volume with your compose project name, so find the real name first with `docker volume ls` (it will look like `<project>_data`):

```bash
# Stop HD Homey
docker compose stop

# Backup volume (replace <project>_data with the volume name from `docker volume ls`)
docker run --rm \
  -v <project>_data:/app/data \
  -v $(pwd)/backups:/backup \
  alpine tar czf /backup/hd-homey-data-$(date +%Y%m%d).tar.gz /app/data

# Restart HD Homey
docker compose start
```

### Automated Backups

#### Cron Job Example

```bash
#!/bin/bash
# /usr/local/bin/backup-hd-homey.sh

BACKUP_DIR="/backups/hd-homey"
TIMESTAMP=$(date +%Y%m%d-%H%M%S)

mkdir -p "$BACKUP_DIR"

# Backup database
docker exec hd-homey cp \
  /app/data/db/hd_homey.db \
  /app/data/db/hd_homey.db.backup

docker cp \
  hd-homey:/app/data/db/hd_homey.db.backup \
  "$BACKUP_DIR/hd_homey-$TIMESTAMP.db"

# Keep last 30 days of backups
find "$BACKUP_DIR" -name "hd_homey-*.db" -mtime +30 -delete

echo "Backup completed: $BACKUP_DIR/hd_homey-$TIMESTAMP.db"
```

**Add to crontab**:
```bash
# Daily backup at 2 AM
0 2 * * * /usr/local/bin/backup-hd-homey.sh
```

### Backup Verification

Verify backup integrity:

```bash
# Test backup can be opened
sqlite3 ./backups/hd_homey-20231115.db "PRAGMA integrity_check;"

# Expected output: ok
```

## Restoring from Backup

### Method 1: Replace Database File

```bash
# Stop HD Homey
docker compose stop

# Replace database
docker cp ./backups/hd_homey-20231115.db hd-homey:/app/data/db/hd_homey.db

# Start HD Homey
docker compose start
```

### Method 2: Volume Restore

```bash
# Stop and remove container
docker compose down

# Remove current data volume (confirm the real name with `docker volume ls`)
docker volume rm <project>_data

# Restore from backup into /app/data inside the volume
docker run --rm \
  -v <project>_data:/app/data \
  -v $(pwd)/backups:/backup \
  alpine tar xzf /backup/hd-homey-data-20231115.tar.gz -C /

# Start HD Homey
docker compose up -d
```

### From Source

```bash
# Stop application (Ctrl+C if running)

# Restore database
cp ./backups/hd_homey-20231115.db ./data/db/hd_homey.db

# Restart application
npm run dev
```

## Database Maintenance

### Optimize Database

Over time, SQLite databases can become fragmented. Optimize with VACUUM:

```bash
# Docker
docker exec hd-homey sqlite3 /app/data/db/hd_homey.db "VACUUM;"

# From source
sqlite3 ./data/db/hd_homey.db "VACUUM;"
```

**Benefits**:
- Reclaims unused space
- Defragments data
- Improves query performance

**When to run**: Monthly or after deleting large amounts of data

### Check Database Integrity

Verify database health:

```bash
# Docker
docker exec hd-homey sqlite3 /app/data/db/hd_homey.db "PRAGMA integrity_check;"

# From source
sqlite3 ./data/db/hd_homey.db "PRAGMA integrity_check;"
```

**Expected output**: `ok`

**If errors appear**: Restore from a recent backup

### View Database Stats

```bash
sqlite3 ./data/db/hd_homey.db << EOF
.print "Database Statistics"
.print "==================="
SELECT 'Database Size: ' || (page_count * page_size / 1024 / 1024) || ' MB' FROM pragma_page_count(), pragma_page_size();
SELECT 'Users: ' || COUNT(*) FROM user;
SELECT 'Tuners: ' || COUNT(*) FROM tuners;
SELECT 'Channels: ' || COUNT(*) FROM channels;
SELECT 'Invitations: ' || COUNT(*) FROM invitations;
EOF
```

## Troubleshooting

### Database Locked Error

**Error**: `database is locked` or `SQLITE_BUSY`

**Causes**:
- Multiple processes accessing database
- Long-running transaction
- Backup in progress

**Solutions**:
1. Ensure only one HD Homey instance is running
2. Increase SQLite timeout (done automatically by HD Homey)
3. Wait for ongoing operations to complete
4. Check for stale lock files: `./data/db/hd_homey.db-wal`

### Database Corruption

**Error**: `database disk image is malformed` or integrity check fails

**Solutions**:
1. **Stop HD Homey immediately**
2. **Restore from backup** (see [Restoring from Backup](#restoring-from-backup))
3. If no backup available:
   ```bash
   # Attempt recovery (may lose recent data)
   sqlite3 ./data/db/hd_homey.db ".dump" | sqlite3 recovered.db
   ```

::: danger Data Loss Risk
Database corruption can result in data loss. Always maintain regular backups.
:::

### Migration Fails

**Error**: Migration fails on startup

**Solutions**:
1. Check logs for specific error: `docker compose logs hd-homey`
2. Verify database is writable
3. Ensure adequate disk space
4. Roll back to previous backup
5. Check GitHub issues for known migration problems

### Database Not Found

**Error**: `no such table: user` or file not found

**Solutions**:
1. Verify `HD_HOMEY_DB_PATH` is correct (full file path including filename)
2. Ensure database directory exists and is writable
3. Check Docker volume is mounted
4. Allow HD Homey to create database on first run

### Performance Issues

**Symptoms**: Slow queries, high CPU usage, delayed responses

**Solutions**:
1. Run `VACUUM` to optimize database
2. Check the database file size and disk headroom on the volume
3. Check that only one HD Homey instance uses this database file
4. Consider faster storage (NVMe/SSD) if queries feel slow

## Database Limits

SQLite stores everything in one file and allows one writer at a time (readers can proceed concurrently). That fits HD Homey's single-instance deployment: one server process, one database file.

::: warning Single Instance Only
Do not point two HD Homey instances at the same database file, and do not run multiple replicas against one SQLite file. There is no PostgreSQL (or other server-database) backend today — if you outgrow a single instance, that is a product limitation to raise on GitHub Issues, not a configuration change.
:::

Typical HD Homey databases are small (users, tuners, and channel lineups). The practical limits you will hit first are disk space for the file plus transcoding temp files, and CPU for transcoding — not SQLite row limits.

## Next Steps

- **[Environment Variables](/config/environment-variables)** - Configure database path
- **[Installation Guide](/getting-started/installation)** - Setup HD Homey with persistent data
- **[Troubleshooting](/troubleshooting/)** - Solve database-related issues

## Additional Resources

- [SQLite Documentation](https://www.sqlite.org/docs.html)
- [Drizzle ORM Docs](https://orm.drizzle.team/)
- [Better SQLite3](https://github.com/WiseLibs/better-sqlite3)
