# Features

HD Homey provides a complete solution for remotely accessing your HDHomeRun live TV streams with security, transcoding, and multi-user support.

## Core Features

### 📺 Tuner Management
Add, configure, and manage multiple HDHomeRun devices with automatic channel discovery and connection validation.

[Learn More →](/features/tuner-management)

**Key capabilities:**
- Auto-discovery of HDHomeRun devices on your network
- Connection testing and validation
- Multiple tuner support
- Manual tuner configuration

### 📃 M3U Playlist
Import all eligible channels into a compatible external player with one per-user playlist key.

**Key capabilities:**
- One M3U playlist for active channels across active tuners
- Proxy stream URLs with the same long-lived key
- Owner key view and rotation; Admin-forced rotation without key disclosure

### 🎬 Channel Streaming
Browse and stream live TV channels through your web browser or external media players.

[Learn More →](/features/channel-management)

**Key capabilities:**
- Channel lineup browsing
- Direct streaming in browser (native MPEG-2)
- HLS transcoded streams for compatibility
- External player support (VLC, mpv, etc.)

### ⭐ Channel Favorites
Personalize your viewing experience by organizing channels with favorites and hiding unwanted content.

[Learn More →](/features/channel-favorites)

**Key capabilities:**
- Mark frequently watched channels as favorites
- Hide unwanted channels from view
- Auto-organized into Favorites/Channels/Hidden sections
- Per-user preferences with instant updates

### 📅 Program Guide (Now/Next)
See what is on now and what is next right on the channel lists and the web favorites home, with rich detail on the channel page and in the Android TV player.

[Learn More →](/features/program-guide)

**Key capabilities:**
- Now/next titles with progress through the current program on web and Android channel lists
- Rich channel detail: poster with placeholder fallback, episode, synopsis, genre, progress, and a bounded up-next-tonight list
- Text guide sheet in the Android TV player while controls are shown
- Deferred loading — lists render immediately, guide lines arrive after
- Live SiliconDust guide data with layered caches; no stored program database
- Guide outages degrade gracefully to the plain channel list

### 🔄 Video Transcoding
Real-time conversion of MPEG-2 streams to H.264/HLS for broader device compatibility and bandwidth optimization.

[Learn More →](/features/video-transcoding)

**Key capabilities:**
- Automatic MPEG-2 to H.264 conversion
- HLS stream generation
- Shared session management (multiple viewers, one transcode)
- Configurable quality settings

### 👥 User Management
Role-based access control with admin and viewer roles for secure multi-user access.

[Learn More →](/features/user-management)

**Key capabilities:**
- Admin and viewer role system
- User account creation and management
- Password change functionality
- Session management

### 🔗 User Invitations
Generate secure invitation links for easy user onboarding without sharing credentials.

[Learn More →](/features/user-invitations)

**Key capabilities:**
- Single-use invitation links
- Role assignment (admin/viewer)
- Expiration management
- Invitation tracking

### 📡 Signal Monitoring
Real-time RF signal diagnostics with live gauges and rolling graphs for all configured tuners.

[Learn More →](/features/signal-monitoring)

**Key capabilities:**
- Live Signal Strength, SNR Quality, and Symbol Quality gauges
- Color-coded thresholds for instant visual feedback
- Rolling 2-minute line graphs (SS and SNQ)
- ATSC 3.0 / NextGen TV PLP and L1 details (Flex 4K and compatible devices)
- Program and PID listing for the currently tuned channel

### 🔐 Stream Security
HMAC stream tokens and per-user playlist keys keep external-player access authorized.

[Learn More →](/features/stream-security)

**Key capabilities:**
- HMAC-SHA256 stream tokens
- Time-limited access tokens
- Device fingerprinting
- Long-lived per-user playlist keys
- Secure token validation

## Feature Highlights

### Web-Based Interface
Modern, responsive web interface built with React and Next.js:
- Clean, intuitive design using new.css
- Mobile-responsive layouts
- Accessibility compliance (WCAG 2.2 AA)
- Dark theme support

### Authentication & Security
Secure authentication powered by Better-Auth:
- Scrypt password hashing
- JWT session tokens
- Cookie-based sessions with HttpOnly flags
- CSRF protection

### Database & Storage
Lightweight SQLite database with Drizzle ORM:
- Automatic migrations
- Simple backup and restore
- No external database dependencies
- Efficient query performance

### Docker Support
First-class Docker support for easy deployment:
- Pre-built images on GitHub Container Registry
- Docker Compose configuration
- Volume persistence
- Health checks

### Build Identification
Comprehensive version tracking and build metadata for debugging and monitoring:
- **Version Display**: Shows semantic version with commit SHA (e.g., `<version> (<commit>)`)
- **Context-Aware Formatting**: 
  - Production: `VERSION (COMMIT)`
  - Development feature branch: `VERSION (BRANCH@COMMIT)`
  - Development with uncommitted changes: `VERSION (BRANCH@COMMIT-dirty)`
- **UI Locations**: About page, footer (responsive layout), and startup log
- **API Access**: `/api/health` endpoint includes complete version metadata
- **Build Metadata**: Includes version, commit SHA, branch name, build date, and environment

## Feature Status

What is implemented today:

| Feature | Status |
|---------|--------|
| Tuner Management | ✅ Complete |
| Channel Streaming | ✅ Complete |
| Channel Favorites | ✅ Complete |
| Video Transcoding | ✅ Complete |
| User Management | ✅ Complete |
| User Invitations | ✅ Complete |
| Stream Security | ✅ Complete |
| Authentication | ✅ Complete |
| Signal Monitoring | ✅ Complete |
| Program Guide (Now/Next) | ✅ Complete |
| Device Pairing | ⚠️ Partial — approval works, token exchange does not |
| HDHomeRun Emulation | ❌ Not started — [issue #40](https://github.com/shaunburdick/hd-homey/issues/40) |
| M3U Playlist | ✅ Complete |

Coverage is measured per run, not per feature: `npm run test:coverage` writes a report to `apps/web/coverage/`.

[View Changelog](https://github.com/shaunburdick/hd-homey/blob/main/apps/web/CHANGELOG.md)

## Coming Soon

Future features under consideration:
- Full program grid and multi-hour listings
- Recording/DVR functionality
- Multi-language support
- iOS app

## Performance Characteristics

HD Homey is designed for efficiency:

- **Low resource usage**: ~50-100MB RAM for base application
- **Scalable transcoding**: Shares sessions across multiple viewers
- **Efficient streaming**: Direct passthrough when transcoding not needed
- **Quick startup**: Typically under 5 seconds to fully operational

## Browser Compatibility

HD Homey works with all modern browsers:
- Chrome/Edge 90+
- Firefox 88+
- Safari 14+
- Mobile browsers (iOS Safari, Chrome Mobile)

Native MPEG-2 playback requires browser codec support or transcoding.

## Next Steps

- [Get Started](/getting-started/)
- [Configuration Guide](/config/)
- [API Documentation](/api/)
- [Troubleshooting](/troubleshooting/)
