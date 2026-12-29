# HD Homey Feature Status

**Last Updated**: 2026-12-28  
This document provides a quick overview of all features and their implementation status.

---

## ✅ Complete Features

### SPEC-001: Tuner Management
**Status**: ✅ Complete (Existing Feature)  
**Completed**: v1.0.0-alpha.1

- Add/edit/delete HDHomeRun tuners
- Automatic channel scanning on creation
- Connection validation before saving
- Soft-delete with cascade to channels
- Inactive tuner enforcement
- Channel lineup refresh

**Files**: `src/app/(protected)/tuners/**`, `src/lib/hdhr/tuner.ts`

---

### SPEC-002: Channel Streaming
**Status**: ✅ Complete (Existing Feature)  
**Completed**: v1.0.0-alpha.1

- Proxy live TV streams from HDHomeRun devices
- MPEG-TS stream passthrough
- Direct stream URLs for VLC/external players
- Channel detail pages
- Unified channel browsing

**Files**: `src/app/(protected)/tuners/[id]/channel/**`, `src/lib/hdhr/tuner.ts`

---

### SPEC-003: User Authentication & Authorization
**Status**: ✅ Complete  
**Completed**: v1.0.0-beta.3 (Better-Auth: 2025-11-29)

**Core Authentication** (v1.0.0-beta.3):
- Credentials-based authentication (username/password)
- Scrypt password hashing (Better-Auth native)
- Better-Auth 1.1.0 with username plugin
- JWT stateless sessions (7-day expiry)
- Role-based authorization (Admin/Viewer)
- Protected routes via proxy layer
- Initial setup wizard
- User management CRUD
- User profiles with password change

**Stream Authentication** (v1.0.0-alpha.3):
- HMAC-SHA256 signed stream tokens
- 12-hour token expiry (configurable)
- Stream secret management in database
- Settings page UI for regeneration
- Token validation in stream endpoints
- Support for VLC and external players
- Comprehensive test coverage

**Files**: 
- Auth: `src/lib/auth/**`, `src/proxy.ts`, `src/app/users/**`
- Tokens: `src/lib/stream-token.ts`, `src/lib/settings.ts`
- UI: `src/components/stream-secret-manager.tsx`

---

### SPEC-004: UI/UX Guidelines & Design System
**Status**: ✅ Complete (Phases 1-9)  
**Completed**: v1.0.0-alpha.4 (2025-11-19)

- Complete dark theme with WCAG 2.2 AA compliance
- Design token system (spacing, colors, typography)
- Reusable component library (Button, Card, Input, etc.)
- Layout components (PageContainer, InfoCard, Section)
- Mobile-first responsive design
- Enhanced navigation with mobile menu
- Loading states and skeleton screens
- Error boundary and 404 page
- Form validation patterns
- Accessibility improvements

**Files**: `src/components/**`, `src/app/globals.css`, all page components

---

### SPEC-005: Video Transcoding
**Status**: ✅ Complete  
**Completed**: v1.0.0-alpha.3 (2025-11-18)

- Real-time MPEG-2 to H.264/HLS transcoding
- HLS.js-based in-browser video player
- Intelligent session management with auto-cleanup
- Shared transcoding sessions (multiple viewers, one process)
- Token-based authentication for playlists/segments
- Admin settings page for configuration
- FFmpeg detection and version display
- Active session monitoring

**Files**: 
- Core: `src/lib/transcoding/**`
- Player: `src/app/(protected)/tuners/[id]/channel/[channel_id]/watch/**`
- API: `src/app/api/transcode/**`
- Settings: `src/app/(protected)/settings/page.tsx`

---

### SPEC-006: Tuner Validation
**Status**: ✅ Complete  
**Completed**: v1.0.0-alpha.6 (2025-11-19)

- Test Connection button on tuner forms
- Pre-save connectivity validation
- Clear error messages for common issues
- Non-blocking (allows save even if test fails)
- 5-second timeout with graceful handling
- Works on new and edit tuner forms

**Files**: `src/app/(protected)/tuners/actions.ts`, form components

---

### SPEC-008: Auth Migration (NextAuth → Better-Auth)
**Status**: ✅ Complete  
**Completed**: 2025-11-29

- Better-Auth 1.1.0 integration with username plugin
- Scrypt password hashing (replaces bcrypt)
- JWT stateless sessions (7-day expiry)
- Username-based authentication (no email workaround)
- Role-based authorization preserved
- Consolidated schema (single source of truth)
- Consolidated migrations (single migration file)
- All 200 tests passing
- Clean commit history
- Documentation updated

**Files**: `src/lib/auth/**`, `migrations/0000_large_microchip.sql`

### SPEC-009: Enhanced Video Player Loading Experience
**Status**: ✅ Complete  
**Completed**: 2025-11-29

- CSS-animated HD Homey logo with pulse effect
- Minimum 300ms display time to prevent flashing
- Accessibility support (ARIA labels, prefers-reduced-motion)
- Responsive design (mobile/tablet/desktop)
- Zero network overhead (uses existing logo)
- 60fps GPU-accelerated animation
- WCAG 2.2 Level AA compliant

**Files**: `src/components/video-player.tsx`, `src/components/video-player.module.css`

---

### SPEC-010: User Invitations
**Status**: ✅ Complete  
**Completed**: 2025-11-30

One-time-use invitation links for secure user onboarding:
- Admin creates invitation links with role specification (Admin/Viewer)
- Cryptographically secure tokens (32 bytes, URL-safe base64)
- Optional notes/labels for tracking (max 200 chars)
- 30-day automatic expiration
- Comprehensive invitation management UI
- Public signup page accessible via invitation token
- Display name collection during signup
- Form value preservation on validation errors
- Secure redirect to sign-in (no auto-login)
- One-time redemption enforcement
- Revocation capability for unused invitations
- Smart sorting (unused first, then used/revoked)

**Files**: 
- Core: `src/lib/invitations/**`, `src/lib/actions/invitations.ts`
- Admin UI: `src/app/(protected)/settings/invitations/**`, `src/components/invitation-*.tsx`
- Public: `src/app/invite/[token]/**`
- Database: `invitations` table in schema

---

### SPEC-019: Program Guide — Now/Next Lines, Channel Detail and Player Sheet
**Status**: ✅ Complete
**Completed**: 2026-12-28

Deferred now/next guide lines on existing channel lists and the web favorites home:
- Channel lists render immediately; guide data loads deferred via `GET /api/guide/now-next`
- Live Guide API fetch on demand (no background job, no stored program database)
- `DeviceAuth` read server-side per fetch (concatenated across active tuners), never sent to clients
- Layered tunable caches (~30m server, ~10m browser); clients compute progress/rollover locally
- Upstream failure degrades to the plain channel list; tap-to-watch unchanged
- Web channel cards, web favorite tiles, and the Android channel list show now/next lines

Channel-detail slice (v1.2):
- Web channel detail panel above the unchanged Channel Information and Stream URL cards: rich on-now detail, poster with designed placeholder fallback, progress, bounded up-next-tonight list (at most 5 tonight programs) for that channel, via `GET /api/guide/channel-detail` from the same in-memory cache
- Android TV player text-first guide sheet over the video while controls are shown (no poster required)
- No-match channels show no panel/sheet; timeline strip deferred; still no stored program database

**Files**: `.specify/features/019-program-guide.md`, `apps/web/src/lib/guide/**`, `apps/web/src/app/api/guide/now-next/route.ts`, `apps/web/src/app/api/guide/channel-detail/route.ts`, `apps/web/src/components/GuideLines.tsx`, `apps/web/src/components/ChannelGuidePanel.tsx`, web channel detail page, Android `ProgramGuide.kt` guide models and `PlayerScreen.kt` (Android TV player)

---

## 📝 Planned Features

---

### SPEC-011: GitHub Pages Documentation Site
**Status**: 📝 Planned (Spec Complete)  
**Created**: 2025-11-30  
**Priority**: P2 (External documentation)

Comprehensive documentation website hosted on GitHub Pages:
- VitePress-based static site with built-in search
- Dark theme matching application design
- Complete guides: Getting Started, Features, Configuration, Troubleshooting, API, Contributing
- Automatic deployment via GitHub Actions
- Mobile-responsive with excellent accessibility
- SEO optimized with proper meta tags

**Estimated Time**: ~25 hours (7 implementation phases)  
**Impact**: Significantly improves user onboarding and reduces support burden. Professional documentation experience for public project.

**Files**: TBD (not yet implemented, will live in `/docs` directory)

---


## 🔄 In Progress Features

### SPEC-007: Tuner Autodiscovery
**Status**: 🔄 In Progress (33% Complete)  
**Started**: 2025-11-20  
**Priority**: P2 (Convenience feature)

**Completed**:
- ✅ Phase 1: Core discovery logic with UDP broadcast
- ✅ HDHomeRun protocol implementation
- ✅ Packet building and parsing
- ✅ Unit tests for protocol layer

**Remaining**:
- ⏳ Phase 2: Server action integration
- ⏳ Phase 3: Discovery UI page
- ⏳ Phase 4: Results display with device cards
- ⏳ Phase 5: Integration with add form
- ⏳ Phase 6: Testing & polish
- ⏳ Phase 7: Documentation

**Estimated Time**: ~10 hours  
**Impact**: Quality of life improvement - manual tuner entry works fine

**Files**: `src/lib/hdhr/discovery.ts`, `src/lib/hdhr/protocol.ts`

---

## 📊 Testing Status

**Total Tests**: 295 passing (100%)  
**Test Coverage**: Excellent (core features fully tested)  
**Execution Time**: ~2.5s

**Coverage by Area**:
- ✅ HDHomeRun Integration: 20 tests
- ✅ User Management: 9 tests
- ✅ Database Schema: 21 tests
- ✅ API Endpoints: 16 tests
- ✅ Authorization: 15 tests
- ✅ Invitations: 76 tests (invitation logic, actions, redemption)
- ✅ Stream Tokens: Full coverage
- ✅ Transcoding: Full coverage
- ✅ Settings: Full coverage

**Test Files**: `src/**/*.test.ts`, `src/**/*.test.tsx`

---

## 🐛 Known Issues

No known issues at this time! 🎉

---

## 🚀 Future Enhancements

### Deferred Features (Out of Scope for v1.0)

These features are explicitly out of scope per the Constitution but may be considered for future versions:

1. **DVR/Recording Functionality**
2. **EPG/Program Guide Integration** *(now complete as SPEC-019)*
3. **Adaptive Bitrate Streaming (ABR)**
4. **Mobile Applications (iOS/Android)**
5. **Advanced Stream Management**
6. **Closed Captioning Support**
7. **Video Quality Analytics**
8. **Channel Favorites/Organization**
9. **Scheduled Channel Scans**
10. **Tuner Health Monitoring Dashboard**

---

## 📈 Version History

### v1.0.0-beta.3 (2025-11-29)
- **BREAKING**: Auth migration from NextAuth to Better-Auth
- Scrypt password hashing (replaces bcrypt - incompatible)
- Username-based authentication via Better-Auth username plugin
- Consolidated database schema (single file)
- Consolidated migrations (single migration file)
- Fixed password hashing bug (sign-in now works)
- Fixed instrumentation hook for missing user table
- All 200 tests passing (100% pass rate)
- Clean commit history
- Documentation updated

### v1.0.0-beta.2 (2025-11-20)
- Critical security fixes
- Proxy-level authentication
- Admin-only checks for sensitive operations
- 19 new proxy tests

### v1.0.0-beta.1 (2025-11-20)
- First beta release
- All core features complete
- User profile management
- Password changes for all users
- Settings optimization
- 154 tests passing

### v1.0.0-alpha.6 (2025-11-19)
- Tuner validation
- Automatic channel scanning
- Inactive tuner enforcement
- Tuner deletion

### v1.0.0-alpha.4 (2025-11-19)
- Complete UI/UX overhaul
- Design system implementation
- WCAG 2.2 AA compliance
- Mobile optimization

### v1.0.0-alpha.3 (2025-11-18)
- Video transcoding
- In-browser playback
- Stream token authentication
- Settings management

### v1.0.0-alpha.1
- Initial release
- Tuner management
- Channel streaming
- User authentication

---

## 📝 Notes

### Production Readiness

HD Homey v1.0.0-beta.3 is **production ready** with:
- ✅ Complete security implementation (auth + stream tokens)
- ✅ Full feature set for core use cases
- ✅ Comprehensive test coverage
- ✅ Mobile-optimized responsive design
- ✅ Accessibility compliance (WCAG 2.2 AA)
- ✅ Docker deployment ready

### Recommended Next Steps

1. **Complete SPEC-007 Autodiscovery** (~10 hours) - Nice-to-have convenience feature
2. **Fix empty lineup bug** (~1 hour) - Quick win
3. **User testing & feedback** - Beta validation with real users
4. **Documentation enhancement** - Improve troubleshooting guides

### Optional Enhancements

- Component interaction tests (deferred)
- E2E tests with Playwright (deferred)
- Enhanced error pages (minor)
- Channel organization features (future)

---

**For detailed feature specifications, see individual spec files in `.specify/features/`**
