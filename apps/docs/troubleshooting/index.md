# Troubleshooting

Having issues with HD Homey? This guide covers common problems and their solutions.

## Quick Diagnostics

Before diving into specific issues, check these basics:

1. **Check container/process status**:
   ```bash
   docker ps  # If using Docker
   # From source: the terminal running `npm run dev` / `npm start`.
   # HD Homey ships no systemd unit — if you wrapped it in a service
   # yourself, use whatever command your unit defines.
   ```

2. **View logs**:
   ```bash
   docker logs hd-homey  # Docker
   # From source: stdout of the dev/production server process
   ```

3. **Verify environment variables**:
   ```bash
   docker exec hd-homey env | grep HD_HOMEY
   ```

4. **Test network connectivity**:
   ```bash
   # From HD Homey container to HDHomeRun device
   docker exec hd-homey curl http://YOUR_HDHR_IP/discover.json
   ```

## Common Issues

### Authentication Problems

#### Can't log in / Authentication loops
**Symptoms**: Login page keeps reloading, or "Unauthorized" errors

**Solutions**:
1. Verify `AUTH_SECRET` is set and consistent across restarts
2. Clear browser cookies for the site
3. Check that `BETTER_AUTH_URL` matches your access URL — it is **not** auto-detected from headers; unset it falls back to `http://localhost:3000`, which breaks sign-in on non-localhost origins
4. Ensure system time is correct (JWT tokens are time-sensitive)
5. **If accessing over HTTP** (e.g., local LAN without HTTPS): Set `AUTH_SECURE_COOKIES=false` (see below)

```bash
# Verify AUTH_SECRET is set
docker exec hd-homey env | grep AUTH_SECRET

# Regenerate if needed
openssl rand -base64 32
```

#### Login works via HTTPS but redirects to login over HTTP

**Symptoms**: You can sign in when accessing HD Homey through your reverse proxy (HTTPS), but when you access it directly over HTTP (e.g., `http://192.168.1.100:3000`) the login redirects back to the sign-in page. Wrong credentials still show "invalid credentials" correctly.

**Cause**: HD Homey sets `Secure` cookies in production mode (`NODE_ENV=production`). When running in Docker, `NODE_ENV=production` is set by default. Modern browsers **reject** `Secure` cookies on HTTP connections, so the session cookie is silently dropped and the app redirects you back to sign-in.

When accessing through a reverse proxy (like HAProxy, nginx, or Caddy) that terminates TLS, your browser sees an HTTPS connection and accepts the cookies — which is why external access works.

**Solution**: Disable secure cookies for the session cookie by setting `AUTH_SECURE_COOKIES=false`:

```bash
# Option 1: Add to your .env file
AUTH_SECURE_COOKIES=false

# Option 2: Pass directly to Docker Compose
docker compose run -e AUTH_SECURE_COOKIES=false ...

# Option 3: Docker run
docker run -e AUTH_SECURE_COOKIES=false ...
```

Then restart HD Homey:
```bash
docker compose restart
```

::: warning Security Consideration
Disabling secure cookies means the session cookie can be sent over unencrypted HTTP connections. Only do this if:
- You are accessing HD Homey only on a trusted local network
- You understand the security implications of transmitting session tokens over HTTP
- Your reverse proxy (for external access) still uses HTTPS

If you need both secure external access (via HTTPS proxy) and local HTTP access, you may need to run two instances or use a local proxy that provides TLS.
:::

#### "Forbidden" or "Unauthorized" errors
**Symptoms**: Can access some pages but not others

**Solutions**:
1. Check user role (admin vs viewer)
2. Verify session hasn't expired
3. Refresh the page to update session
4. Re-login to create fresh session

### Streaming Issues

#### Streams won't play
**Symptoms**: Video player shows error or infinite loading

**Solutions**:
1. **Check tuner connectivity**:
   - Go to the Tuners page and open your tuner's detail page
   - (There is no "Test Connection" button — the reachability probe runs on the Add Tuner form. To re-check a tuner, reach it directly:)
   - `curl http://YOUR_HDHR_IP/discover.json` from the HD Homey host/container
   - Use **Refresh Channels** on the tuner detail page (admin) to force a fresh lineup read

2. **Verify channel availability**:
   - Refresh channel lineup
   - Check if channel plays on HDHomeRun directly
   - Try different channel to isolate issue

3. **Browser codec support**:
   - Most browsers don't support MPEG-2 natively
   - Use transcoded stream (HLS option)
   - Or use external player like VLC

4. **Check stream tokens**:
   - Tokens are time-limited (default 12 hours)
   - Regenerate stream URL if expired
   - Check `HD_HOMEY_PROXY_HOST` is set correctly (or verify auto-detection works)

#### Transcoding fails
**Symptoms**: HLS streams won't start, transcoding errors in logs

**Solutions**:
1. **Verify FFmpeg is installed**:
   ```bash
   docker exec hd-homey ffmpeg -version
   ```

2. **Check disk space**:
   ```bash
   df -h  # Transcoded segments need temp storage
   ```

3. **Review FFmpeg logs**:
   ```bash
   docker logs hd-homey 2>&1 | grep -i ffmpeg
   ```

4. **Increase timeout** if streams are slow to start:
   - Network buffering may need more time
   - Check bandwidth between HD Homey and HDHomeRun

### Tuner Issues

#### HDHomeRun device not found
**Symptoms**: Manual add fails (HD Homey has no auto-discovery — tuners are always added manually by URL)

**Solutions**:
1. **Check network connectivity**:
   ```bash
   # From HD Homey host
   ping YOUR_HDHR_IP
   curl http://YOUR_HDHR_IP/discover.json
   ```

2. **Check Docker networking**:
   - The container must be able to route to the tuner's IP — with the default bridge network this works when the tuner is on a reachable LAN
   - `network_mode: host` is **not** needed for discovery (there is none); only consider it if normal routing cannot reach the device

3. **Check firewall rules**:
   - HDHomeRun uses port 80 for its HTTP API (discovery/lineup/status)
   - Streams use port 5004 on the device; the native control protocol uses port 65001

4. **Verify HDHomeRun is online**:
   - Check LED on device
   - Access web interface at `http://YOUR_HDHR_IP`
   - Restart HDHomeRun device

#### Channels not updating
**Symptoms**: Old channels shown, lineup doesn't refresh

**Solutions**:
1. **Manual refresh**:
   - Go to Tuners → your tuner
   - Click "Refresh Channels" (admin only)
   
2. **Check tuner configuration**:
   - Verify tuner is online
   - Test connection to tuner
   - Check antenna/cable signal

3. **Database issues**:
   - Check database file permissions
   - Verify `HD_HOMEY_DB_PATH` parent directory is writable
   - Review logs for database errors

### Database Problems

#### "Unable to open database" error
**Symptoms**: Application won't start, database errors in logs

**Solutions**:
1. **Check file permissions**:
   ```bash
   # Check parent directory of HD_HOMEY_DB_PATH
   ls -la $(dirname /path/to/hd_homey.db)
   # Should be writable by HD Homey process user
   ```

2. **Verify parent directory exists** (HD Homey creates it automatically, but check permissions):
   ```bash
   mkdir -p $(dirname /path/to/hd_homey.db)
   ```

3. **Check disk space**:
   ```bash
   df -h /path/to
   ```

4. **Restore from backup** if database is corrupted:
   ```bash
   cp /path/to/backup/hd_homey.db /path/to/hd_homey.db
   ```

#### Migration failures
**Symptoms**: App won't start after update, migration errors

**Solutions**:
1. **Backup database first**:
   ```bash
   cp hd_homey.db hd_homey.db.backup
   ```

2. **Check migration logs**:
   ```bash
   docker logs hd-homey 2>&1 | grep -i migration
   ```

3. **Manual migration** (last resort):
   ```bash
   docker exec -it hd-homey npm run db:migrate
   ```

### Remote Access Issues

#### Can't access HD Homey remotely
**Symptoms**: Works on local network, not from internet

**Solutions**:
Quick checklist:
1. Port forwarding configured (port 3000)
2. Firewall allows incoming connections
3. `HD_HOMEY_PROXY_HOST` set to your external URL (or verify auto-detection works for stream URLs)
4. `BETTER_AUTH_URL` set explicitly to your external origin — auth URLs are not auto-detected from headers (there is no `AUTH_TRUST_HOST` setting)
5. HTTPS recommended for security; if sign-in loops over HTTP, see `AUTH_SECURE_COOKIES=false` above

### Performance Issues

#### Slow page loads
**Symptoms**: Web interface is sluggish

**Solutions**:
1. **Check resource usage**:
   ```bash
   docker stats hd-homey
   ```

2. **Review logs for errors**:
   ```bash
   docker logs hd-homey --tail 100
   ```

3. **Increase container resources** if needed:
   ```yaml
   # compose.yml
   services:
     hd-homey:
       deploy:
         resources:
           limits:
             memory: 512M
   ```

#### High CPU usage
**Symptoms**: CPU consistently high, fans spinning

**Solutions**:
1. **Check active transcode sessions**:
   - Cost scales with distinct channels transcoding at once — viewers of the same channel share one session
   - Hardware-acceleration encoders exist in the settings model but have no UI selector today; assume software encoding when sizing

2. **Reduce transcode quality**:
   - Lower the preset/bitrate in Settings → Transcoding (these settings exist today)

3. **Limit concurrent streams**:
   - Add message for users about capacity
   - Consider upgrading hardware

## Still Having Issues?

If your problem isn't covered here:

1. **Check logs** carefully for error messages
2. **Search [GitHub Issues](https://github.com/shaunburdick/hd-homey/issues)** for similar problems
3. **Create a new issue** with:
   - HD Homey version
   - Installation method (Docker/source)
   - Complete error messages
   - Steps to reproduce
   - Environment details

## Related Resources

- [Installation Guide](/getting-started/installation)
- [Configuration](/config/)
- [API Documentation](/api/)
- [GitHub Issues](https://github.com/shaunburdick/hd-homey/issues)
