# Your First Stream

This guide walks you through adding an HDHomeRun tuner and watching your first live TV stream in HD Homey.

## Prerequisites

Before you begin, ensure:

- ✅ HD Homey is installed and running
- ✅ You've created an admin account and are signed in
- ✅ Your HDHomeRun device is connected to the same network as HD Homey
- ✅ You know your HDHomeRun's IP address

::: tip Finding Your HDHomeRun IP
You can find your HDHomeRun's IP address using:
- The HDHomeRun app (iOS, Android, or desktop)
- Your router's DHCP client list
- Network scanning tool: `nmap -p 80 192.168.1.0/24`
- HDHomeRun discovery: `http://my.hdhomerun.com`
:::

## Step 1: Add Your First Tuner

1. **Navigate to Tuners**
   - Click **"Tuners"** in the main navigation menu
   - You'll see an empty list with an **"Add Tuner"** button

2. **Click "Add Tuner"**
   - You'll be taken to the tuner creation form

3. **Fill in tuner information**:
   - **Tuner Name**: Give your device a friendly name
     - Examples: "Living Room", "Main Tuner", "HDHR-12345678"
   - **Tuner URL**: Enter the base URL of your HDHomeRun
     - Format: `http://IP_ADDRESS` (no trailing slash)
     - Example: `http://192.168.1.100`

4. **Click "Add Tuner"**
   - HD Homey will validate the connection
   - If successful, you'll be redirected to the tuner list

::: warning Common Mistakes
- ❌ `http://192.168.1.100/` (trailing slash)
- ❌ `192.168.1.100` (missing http://)
- ❌ `http://192.168.1.100:5004` (don't include port)
- ✅ `http://192.168.1.100` (correct format)
:::

## Step 2: Discover Channels

After adding a tuner, HD Homey automatically discovers available channels.

1. **Wait for channel discovery**
   - This process typically takes 5-10 seconds
   - Channels are fetched from the HDHomeRun lineup

2. **View discovered channels**
   - Click on your tuner name to see details
   - The Home page shows your favorite channels across tuners; each tuner's page lists all of its channels

3. **Channel information includes**:
   - Channel number (e.g., "2.1", "7.1")
   - Channel name (e.g., "CBS", "ABC")
   - HD/SD indicator
   - Source tuner

::: tip No Channels Found?
If no channels appear:
1. Verify your HDHomeRun has performed a channel scan
2. Visit your HDHomeRun's web interface: `http://YOUR_TUNER_IP`
3. Navigate to "Channel Lineup" and perform a scan
4. Return to HD Homey and add the tuner again
:::

## Step 3: Watch Your First Stream

Now for the exciting part - watching live TV!

### In-Browser Playback (Recommended)

1. **Go to the Home page or a tuner's page**
   - Click **"Home"**, or open a tuner from **Tuners**

2. **Choose a channel**
   - Browse the list of available channels
   - Click on any channel to view its details

3. **Start watching**
   - On the channel details page, click **"Watch in Browser"**
   - The video player will load and begin streaming
   - Use standard controls: play/pause, volume, fullscreen

**That's it!** You're now watching live TV through HD Homey. 🎉

::: info How It Works
HD Homey automatically transcodes MPEG-2 streams from your HDHomeRun into H.264/HLS format for browser compatibility. Multiple viewers can watch the same channel efficiently by sharing a single transcoding session.
:::

### External Player (Advanced)

For use with VLC, mpv, or other players that accept an HTTP stream:

1. **Navigate to a channel's details page**
   - Click any channel from Home or a tuner's page

2. **Copy the stream URL**
   - Look for the "Stream URL" section
   - Click the copy button next to the URL
   - The URL includes a time-limited authentication token (valid for 12 hours)

3. **Open in your media player**
   - **On a phone**: tap **Open in media player** (Android) or **Open in VLC** (iPhone/iPad) on the channel page to hand the stream to an installed player app; if no player responds, copy the URL instead
   - **VLC**: Media → Open Network Stream → Paste URL
   - **Plex / Jellyfin**: not supported yet — these need a tuner device that HD Homey does not emulate. Track [issue #40](https://github.com/shaunburdick/hd-homey/issues/40).
   - **Other**: Paste URL into any player that supports HTTP streams

::: tip Token Expiration
Stream URLs contain authentication tokens that expire after 12 hours (configurable). When a token expires, simply revisit the channel page to generate a new URL.
:::

## Step 4: Share Access with Viewers

Want to share your HD Homey with family members or friends?

### Create a Viewer Account

1. **Navigate to Settings → User Management**
   - Sign in as an admin, then open **Settings** in the main navigation

2. **Click "Add User"**

3. **Create viewer account**:
   - **Display Name**: The viewer's name
   - **Username**: Choose a username for the viewer
   - **Password**: Set a password (communicate this securely)
   - **Role**: Select **"Viewer"**

4. **Click "Add User"**

5. **Share access information**:
   - Send them your HD Homey URL (e.g., `http://your-server:3000`)
   - Provide their username and password
   - They can browse and watch channels, but cannot modify tuners or settings

### Invite Users (Link-Based)

HD Homey does not send email — invitations are links you copy and share yourself:

1. **Navigate to Settings → User Invitations** (admin only)

2. **Create an invitation**:
   - **Role**: Admin or Viewer
   - **Note** (optional, up to 200 characters): a label so you remember who the link is for

3. **Copy the link and share it** through any secure channel (chat, email, password manager — your choice)
   - The link (`/invite/<token>`) is valid for 30 days and can be used once
   - The invitee creates their own account with a display name, username, and password
   - Unused links can be revoked from the same page

::: tip Viewer Permissions
Viewers can:
- ✅ Browse all channels
- ✅ Watch live streams
- ✅ Change their own password

Viewers cannot:
- ❌ Add or modify tuners
- ❌ Create or manage users
- ❌ Change application settings
- ❌ Regenerate stream secrets
:::

## Video Player Features

HD Homey's in-browser video player provides:

### Standard Controls
- **Play/Pause**: Click the video or use the play button
- **Volume**: Adjust or mute audio
- **Fullscreen**: Expand video to full screen

### Live Streaming Features
- **Latency**: HLS playback typically trails live TV by a few seconds; the exact delay depends on your network and server load
- **Automatic quality**: The default medium preset streams at 2000 kbps video / 128 kbps audio — change presets (low 1000/96, high 4000/192, or custom) in Settings → Transcoding
- **Shared sessions**: Multiple viewers share one transcoding process
- **Auto cleanup**: Transcoding stops when the last viewer disconnects

### Browser Compatibility
Use a modern browser with HTML5 video and HLS support — HLS.js where needed, native HLS on Safari. Exact browser-version support is not published; if playback fails, work through the troubleshooting steps below and check the browser console.

::: warning Performance Note
Transcoding is CPU-intensive, and shared sessions mean viewers of the same channel cost one transcode between them. Ensure your server has adequate CPU for the number of *distinct* channels being watched concurrently.
:::

## Troubleshooting

### Tuner Connection Failed

**Error**: "Failed to connect to tuner" or "Invalid tuner URL"

**Solutions**:
1. Verify the IP address is correct
2. Ensure `http://` is included in the URL
3. Test connectivity: `curl http://YOUR_TUNER_IP/discover.json`
4. Check firewall rules on the HDHomeRun device
5. Confirm HD Homey can reach the tuner's network

### No Video Playback

**Error**: Video player loads but video doesn't start

**Solutions**:
1. Check browser console for errors (F12 → Console)
2. Verify FFmpeg is available: `docker exec hd-homey ffmpeg -version`
3. Check transcoding logs: `docker compose logs hd-homey | grep -i transcode`
4. Ensure adequate CPU resources
5. Try refreshing the page

### Audio Issues

**Error**: Video plays but audio is choppy or missing

**Solutions**:
- Check the HD Homey log for transcoding errors while the stream plays
- Verify you're running the latest version: Check **About** page
- Check browser audio settings (not muted, correct output device)
- Test direct HDHomeRun stream: `ffplay http://tuner:5004/auto/vX.X`

### Token Expired

**Error**: Stream URL returns 401 Unauthorized

**Solutions**:
- Revisit the channel details page to generate a new URL
- Copy the new URL with a fresh token
- Consider increasing `HD_HOMEY_STREAM_TOKEN_EXPIRY` in your environment variables

## Next Steps

Congratulations! You've successfully:
- ✅ Added your first HDHomeRun tuner
- ✅ Discovered channels
- ✅ Watched live TV in your browser
- ✅ (Optional) Created viewer accounts

### Learn More

- **[Tuner Management](/features/tuner-management)** - Add multiple tuners, edit settings, troubleshoot connections
- **[Channel Management](/features/channel-management)** - Refresh lineups, view channel details
- **[Video Transcoding](/features/video-transcoding)** - Understand how transcoding works and optimize performance
- **[User Management](/features/user-management)** - Advanced user account management
- **[Configuration](/config/environment-variables)** - Customize HD Homey settings

### Advanced Topics

- **[API Access](/api/)** - M3U playlist and stream-token endpoints for VLC and other HTTP-stream players. Plex/Jellyfin tuner support is not implemented (see [issue #40](https://github.com/shaunburdick/hd-homey/issues/40))
- **[Security](/features/stream-security)** - Manage stream authentication and tokens
- **[Remote Access](/troubleshooting/)** - Expose HD Homey to the internet securely

## Getting Help

If you encounter issues not covered here:

- **[Troubleshooting Guide](/troubleshooting/)** - Comprehensive troubleshooting steps
- **[GitHub Issues](https://github.com/shaunburdick/hd-homey/issues)** - Report bugs or request features
- **[GitHub Discussions](https://github.com/shaunburdick/hd-homey/discussions)** - Ask questions and get community help

Enjoy your live TV streaming with HD Homey! 📺
