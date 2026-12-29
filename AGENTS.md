# AI Agent Guide for HD Homey

This document provides AI agents with essential context to quickly understand and work with the HD Homey project.

## Project Overview

**HD Homey** is a Next.js-based proxy application for HDHomeRun devices that enables secure remote access to live TV streams over the internet.

### Tech Stack
- **Framework**: Next.js 16.0.10 (App Router)
- **UI Library**: React 19.2.0
- **Language**: TypeScript 6
- **Database**: SQLite via better-sqlite3 + Drizzle ORM
- **Authentication**: Better-Auth 1.4.3 (username plugin)
- **UI**: new.css for styling
- **Testing**: Vitest + React Testing Library
- **Deployment**: Docker + Docker Compose

## Architecture

### Directory Structure
```
apps/
├── web/               # Main Next.js application
│   ├── migrations/           # Database migrations
│   ├── src/
│   │   ├── app/               # Next.js App Router pages and API routes
│   │   │   ├── (protected)/  # Auth-protected routes (tuners, channels, users, settings)
│   │   │   ├── api/          # API endpoints
│   │   │   └── users/        # Public auth routes (signin, get-started)
│   │   ├── components/       # React components
│   │   ├── lib/              # Utilities and core logic
│   │   │   ├── auth/         # Better-Auth configuration and helpers
│   │   │   │   ├── auth.ts   # Better-Auth instance
│   │   │   │   ├── auth-client.ts  # Client-side auth hooks
│   │   │   │   └── helpers.ts # Role checking (requireAdmin, etc.)
│   │   │   ├── database/     # Database schema and operations
│   │   │   │   └── schema.ts # Unified schema (includes Better-Auth tables)
│   │   │   └── logger.ts     # Pino logging
│   │   └── proxy.ts          # Route protection proxy
│   ├── public/        # Static assets
│   ├── scripts/       # Build scripts
│   └── package.json   # Web app dependencies
├── docs/              # VitePress documentation site
│   ├── .vitepress/    # VitePress configuration
│   ├── getting-started/
│   ├── features/
│   └── package.json   # Docs dependencies
└── android/           # Android app (Phase 2 complete — channel browsing & streaming)

.specify/            # Spec-kit: specifications and constitution
specs/               # Spec-kit: implementation plans only when a feature spec exists there; otherwise the plan lives in the issue or PR body
```

### Key Features (with Specs)
1. **Tuner Management** (SPEC-001) - Add/edit/manage HDHomeRun devices
2. **Channel Discovery** (SPEC-002) - Automatic channel lineup scanning and updates
3. **User Authentication** (SPEC-003) - Role-based access (admin/viewer)
4. **User Management** (SPEC-004) - CRUD operations for user accounts
5. **Stream Proxying** - Transparent video stream relay with URL rewriting
6. **Signal Monitoring** (SPEC-015) - Real-time signal gauges, antenna tuning mode, program/PID listing, ATSC 3.0 details

## Development Practices

### Spec-Driven Development (Spec-Kit)
- **All features must have a spec** in `.specify/features/`
- Use spec-kit commands: `/speckit.specify`, `/speckit.clarify`, `/speckit.plan`, `/speckit.tasks`, `/speckit.implement`
- Feature specs are single files (e.g., `001-tuner-management.md`), not subdirectories
- Implementation plans live in `specs/###-feature/` only when a feature spec exists there; otherwise the plan lives in the issue or PR body.
- Update spec status as implementation progresses
- Specs drive implementation, not vice versa

### Design System

A shared design language document lives at **[`DESIGN.md`](./DESIGN.md)** (repo root).
It defines the canonical design tokens (colors, typography, spacing, layout
patterns, animations) with the **web app as the authoritative source** and
explicit mappings to Android XML resources.

**Always consult `DESIGN.md` when**:
- Adding new UI components to either platform
- Choosing colors, spacing, or type scales
- Adding new screens or layouts to the Android app
- Introducing animations or transitions

The design system prioritises: dark theme, card-based layouts, three-state
screens (loading/error/empty), accent blue for interaction, and WCAG 2.2 AA
accessibility.

### Documentation Maintenance

**CRITICAL**: HD Homey uses a dual-documentation approach that MUST be kept in sync:

#### Documentation Structure
1. **README.md** (root) - Quick pitch and getting started (~95 lines)
   - Project description and badges
   - Repository structure overview
   - Minimal quick start guide
   - Feature highlights with links to docs
   - Links to comprehensive documentation
   
2. **apps/docs/** (VitePress site) - Comprehensive documentation (~4,400 lines)
   - Deployed to: https://shaunburdick.github.io/hd-homey/
   - Full installation guides
   - Detailed feature documentation
   - Configuration reference
   - Troubleshooting guides
   - API reference
   - Contributing guide

#### When to Update Documentation

**Always update documentation when you**:
- ✅ Add a new feature or capability
- ✅ Change existing behavior or configuration
- ✅ Add/modify environment variables
- ✅ Update dependencies that affect usage
- ✅ Fix bugs that were documented as workarounds
- ✅ Change API endpoints or contracts
- ✅ Add new troubleshooting solutions

#### Documentation Update Checklist

When making changes, update BOTH locations as needed:

**1. README.md Updates Required When**:
- [ ] Changing the quick start process
- [ ] Adding high-level features to the feature list
- [ ] Updating tech stack versions (major versions only)
- [ ] Changing project status or version

**2. apps/docs/ Updates Required When**:
- [ ] Adding new features → Update `apps/docs/features/`
- [ ] Changing configuration → Update `apps/docs/config/`
- [ ] Adding installation methods → Update `apps/docs/getting-started/installation.md`
- [ ] Fixing common issues → Update `apps/docs/troubleshooting/`
- [ ] Changing APIs → Update `apps/docs/api/`
- [ ] Modifying workflows → Update `apps/docs/contributing/`

**3. Specific Files to Check**:
```
Feature changes:
  → apps/docs/features/[feature-name].md
  → apps/docs/features/index.md (overview)
  → README.md (feature list if major)

Configuration changes:
  → apps/docs/config/environment-variables.md
  → apps/docs/config/database.md
  → apps/docs/getting-started/installation.md (if affects setup)

New capabilities:
  → apps/docs/getting-started/quick-start.md
  → apps/docs/getting-started/first-stream.md (if user-facing)
  → README.md (quick start if critical)
```

#### Documentation Development Workflow

```bash
# 1. Make your code changes in apps/web/
# 2. Update relevant docs/ files in apps/docs/
npm run docs:dev  # Preview at http://localhost:5173/hd-homey/

# 3. Verify all internal links work
npm run docs:build            # Checks for dead links

# 4. Update README.md if needed (rarely)

# 5. Lint docs
npm run lint                  # Lints docs with eslint-config-shaunburdick

# 6. Commit docs WITH your code changes (same commit or same PR)
git add apps/web/ apps/docs/ README.md
git commit -m "feat: add new feature

- Implement feature X
- Update apps/docs/features/feature-x.md
- Update README feature list"
```

#### Documentation Style Guidelines

**apps/docs/ (VitePress)**:
- Use clear, descriptive headings (H2 for major sections, H3 for subsections)
- Include code examples with syntax highlighting
- Add callouts for warnings, tips, and notes using VitePress containers
- Link to related pages using relative paths
- Keep each page focused on a single topic
- Use emoji sparingly (only in feature highlights)

**README.md**:
- Keep it brief and scannable
- Link to docs/ for details (use full URLs with base path)
- Use emoji for feature highlights only
- Focus on "why" and "what", link to docs for "how"

#### Example: Adding a New Feature

```bash
# 1. Create spec (if new feature)
.specify/features/012-new-feature.md

# 2. Plan implementation (spec-kit planning phase)
specs/012-new-feature/plan.md

# 3. Implement feature
apps/web/src/app/(protected)/new-feature/page.tsx

# 4. Add comprehensive docs
apps/docs/features/new-feature.md     # New file
apps/docs/features/index.md           # Add to feature list
apps/docs/config/environment-variables.md  # If adds env vars

# 5. Update README feature list (optional, if major)
README.md                        # Add one-line feature highlight

# 6. Test docs build
npm run docs:build    # Verify no errors

# 7. Commit everything together
git add .specify/ specs/ apps/web/ apps/docs/ README.md
git commit -m "feat: add new feature X

Implements new feature X that allows users to...

Documentation:
- Add apps/docs/features/new-feature.md
- Update feature index
- Add environment variable docs"
```

#### Common Documentation Pitfalls to Avoid

❌ **Don't**: Update code without updating docs  
✅ **Do**: Update docs in the same commit/PR as the code

❌ **Don't**: Copy-paste large sections from README to apps/docs/  
✅ **Do**: Keep README minimal, comprehensive details in apps/docs/

❌ **Don't**: Use absolute URLs for internal doc links  
✅ **Do**: Use relative paths in apps/docs/ for internal navigation

❌ **Don't**: Forget to run `docs:build` before committing  
✅ **Do**: Verify build succeeds and links work

❌ **Don't**: Update only the code and tell users "see docs"  
✅ **Do**: Make docs updates part of your definition of done

#### Documentation Deployment

- **Automatic**: Docs deploy on merge to `main` via GitHub Actions
- **URL**: https://shaunburdick.github.io/hd-homey/
- **Workflow**: `.github/workflows/docs.yml`
- **Build time**: ~2-3 seconds
- **Preview**: Run `npm run docs:dev` locally before pushing

### Code Patterns

#### Server Actions
- Use React Server Actions with `"use server"`
- Return `FormState` objects: `{ errors: Record<string, string[]>, success?: boolean }`
- Redirect using Next.js `redirect()` (throws NEXT_REDIRECT - this is expected)
- Always validate session/authorization server-side

Example:
```typescript
export async function updateUser(id: string, state: FormState, formData: FormData): Promise<FormState> {
  const session = await auth();
  if (!session?.user?.isAdmin) {
    return { errors: { auth: ['Unauthorized'] }};
  }
  // ... implementation
  redirect('/users'); // Will throw NEXT_REDIRECT - handle in client
}
```

#### Client Components
- Use `useActionState` (not deprecated `useFormState`)
- Handle `isRedirectError()` for NEXT_REDIRECT
- Call `router.refresh()` after successful mutations
- Use SWR for data fetching where appropriate

Example:
```typescript
'use client';
import { useActionState } from 'react';
import { isRedirectError } from 'next/dist/client/components/redirect-error';

const [state, action, pending] = useActionState(serverAction, initialState);

try {
  await action(formData);
} catch (error) {
  if (isRedirectError(error)) throw error; // Re-throw redirects
}
```

#### Authentication & Route Protection
- **Proxy**: `apps/web/src/proxy.ts` protects all routes requiring authentication
  - Public routes: `/users/signin`, `/get-started`, `/api/auth/*`
  - Token-authenticated: `/api/transcode/*` (HMAC tokens validated in handlers)
  - Session-authenticated: All other routes (checked by proxy)
  - Works on Edge Runtime because Better-Auth uses JWT sessions (no database access needed)
- Use `auth.api.getSession()` from `@/lib/auth/auth` in Server Components
- Use `useSession()` from `@/lib/auth/auth-client` in Client Components
- Check `session.user.role` for role-based operations (use `requireAdmin()` helper)
- **Always verify permissions server-side** in API routes, even if proxy checks session
- Admin-only operations (tuner modifications) require explicit role check in handler

#### Database
- All DB code is server-side only (Node.js APIs like `fs`)
- Use Drizzle ORM for queries
- Database schema in `apps/web/src/lib/database/schema.ts`
- Migrations in `apps/web/migrations/` directory
- **Important**: Do NOT use transactions for simple operations - they can cause "cannot commit" errors

## Configuration

### Environment Variables
```bash
# Required
AUTH_SECRET=<generate-with-openssl-rand-base64-32>   # Better-Auth encryption key

# Optional (with auto-detection/defaults)
HD_HOMEY_PROXY_HOST=                                 # External URL (auto-detects from request if blank)
HD_HOMEY_DB_PATH=./data/db/hd_homey.db               # Full database file path (not just directory)
HD_HOMEY_TRANSCODE_DIR=./data/transcoding            # Transcoding temp dir (defaults to ${HD_HOMEY_DB_PATH}/transcoding)
FFMPEG_PATH=ffmpeg                                   # FFmpeg binary (auto-detected from PATH)
BETTER_AUTH_URL=http://localhost:3000                # Auth base URL (auto-detected from request)
```
- **Startup config logging**: `logStartupConfig()` in `apps/web/src/instrumentation-node.ts` logs an explicit allowlist of non-secret config fields so `AUTH_SECRET` and other secrets never reach the logger — never log the raw `Config` object, and add any new non-secret field in `apps/web/src/lib/config.ts` to that allowlist.

### Database
- SQLite database at path specified by `HD_HOMEY_DB_PATH` (full file path, not directory)
- Default location: `./data/db/hd_homey.db`
- Migrations run automatically on startup
- Tables: `user`, `session`, `account`, `verification`, `invitation`, `tuners`, `channels`, `settings`
- Schema uses snake_case for DB columns, camelCase for TypeScript properties

## Common Tasks

### Running Locally
```bash
npm install              # Install all workspace dependencies
cp .env-example .env     # Configure environment
npm run dev              # Start web app dev server on 0.0.0.0:3000
npm run docs:dev         # Start docs site (optional)
```

### Running Tests
```bash
npm test                 # Lint + unit tests (web app)
npm run test:coverage    # With coverage report (web app)
```

**Android tests** — run from `apps/android/`:
```bash
# Unit tests (no emulator needed)
./gradlew testDebug

# Instrumentation tests (requires emulator — see Testing section below)
./gradlew connectedDebugAndroidTest
```

### Database Operations
```bash
npm run db:studio        # Open Drizzle Studio (web app)
npm run db:migrate       # Run migrations (web app)
npm run db:generate      # Generate migration from schema changes (web app)
```

### Docker
```bash
docker compose up -d     # Start with Docker Compose
```

### Workspace Commands
```bash
# Root-level shortcuts (delegate to web app)
npm run dev              # → npm run dev -w @hd-homey/web
npm test                 # → npm test -w @hd-homey/web
npm run build            # → npm run build --workspaces
npm run lint             # → npm run lint --workspaces

# Explicit workspace commands
npm run web:dev          # Start web app
npm run web:build        # Build web app
npm run web:test         # Test web app
npm run docs:dev         # Start docs site
npm run docs:build       # Build docs site
```

## Known Issues & Quirks

1. **Monorepo Structure**: HD Homey uses npm workspaces with apps in `apps/` directory. Use workspace commands or shortcuts defined in root package.json.
2. **WSL2**: Dev server binds to `0.0.0.0` for WSL2 compatibility
3. **NEXT_REDIRECT**: Server actions that redirect throw `NEXT_REDIRECT` - this is normal, handle with `isRedirectError()`
4. **0.0.0.0 redirects**: Always use relative paths or check `NEXTAUTH_URL` for absolute URLs
5. **Session updates**: Call `router.refresh()` after login/logout to update UI
6. **Build-time DB**: Dynamic routes export `dynamic = 'force-dynamic'` to avoid DB access during build
7. **Transactions**: Avoid using db transactions for simple operations - they can fail with "cannot commit"
8. **Proxy**: Route protection is enforced at the proxy level (`apps/web/src/proxy.ts`). Token-authenticated routes (transcoding) bypass proxy and validate tokens in handlers. Proxy runs on Edge Runtime but works with Better-Auth because it uses JWT sessions (no database access needed for session validation).
9. **Password Hashing**: Better-Auth uses scrypt (not bcrypt) with format `salt:hash`. Do not use bcrypt functions for password operations.

## Testing

### Web App (Vitest)
- Unit tests use Vitest + React Testing Library
- Test files: `*.test.ts` or `*.test.tsx`
- Mock Next.js modules when needed
- Focus on business logic, not implementation details

### Android

**Unit tests** (no emulator needed):
```bash
cd apps/android && ./gradlew testDebug
```

**Instrumentation tests** (require a running emulator).

#### Local Emulator Setup

The environment has a pre-configured Android SDK at `/opt/android-sdk` and an AVD named `test_avd` (API 35, google_apis x86_64). To run instrumentation tests:

1. **Start the emulator** (headless, ~40s boot):
   ```bash
   export ANDROID_HOME=/opt/android-sdk
   export PATH=$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH
   emulator -avd test_avd -no-window -no-audio -no-snapshot -memory 2048 -gpu swiftshader_indirect &
   adb wait-for-device
   adb shell 'while [[ -z $(getprop sys.boot_completed) ]]; do sleep 1; done'
   ```

2. **Run the tests**:
   ```bash
   cd apps/android && ./gradlew connectedDebugAndroidTest --no-daemon
   ```

3. **Stop the emulator** when done:
   ```bash
   adb emu kill
   ```

#### TV Remote-Only Validation and Screenshot Review

The local harness defaults to Android TV mode (`--mode tv`, TV Remote keyevents only, no touch or injected text) on the `hd_homey_tv_avd` Android TV AVD. Run the TV Remote-only pass before any touch-driven validation; the debug-app pass covers every applicable state including the debug-only `ServerList` loading/error fixtures, while `--apk` signed mode covers production-reachable flows/states only and must not contain the debug fixture or any test-only path.

After every material Android UI change, run `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest --tests '*TvScreenshotCaptureTest*' --no-daemon` and the TV harness, then review every captured screenshot (outputs under ignored `apps/android/app/build/outputs/screenshots/tv/` and `apps/android/build/android-harness/runs/`) for visual correctness. Never commit screenshots, harness artifacts, APKs, keystores, or secrets. GitHub prereleases publish automatically from `main` once `validate` and the signed candidate build pass; the TV Remote harness is a local development tool and does not run in CI or gate publication. Never bypass the workflow with a direct release creation.

#### Pre-PR Requirement

**Always run both Android unit tests and instrumentation tests before opening or updating a PR that touches Android code.** CI runs them anyway, but catching failures locally is much faster than waiting for a CI round-trip (1-2 min locally vs 5+ min on CI). A PR that touches Android code is not ready until the change has an entry under [Unreleased] in `apps/android/CHANGELOG.md`.

## Contributing

1. Create/update spec in `.specify/features/` FIRST
2. Implement feature following spec
3. Update spec status as you progress
4. Add/update tests
5. Run Android tests (unit + instrumentation) if Android code changed
6. Ensure linting passes: `npm run lint`
7. Update the changelog for what changed: `apps/web/CHANGELOG.md` for web changes, `apps/android/CHANGELOG.md` for Android changes
8. Commit with descriptive messages

## Releases

### Current Version
**1.1.0** - Minor release adding the program guide: now/next lines on channel cards and favorite tiles, and a channel detail panel with the current program and up-next list. Releases are now created automatically when the version in `package.json` changes on `main`.

### Release Process

1. **Pre-release validation**:
   ```bash
   npm test              # Run all tests (must pass)
   npm run build         # Verify build succeeds
   ```
   
2. **Update version**: Bump the version in the source of truth (`package.json`):
   ```bash
   npm version <version> --no-git-tag-version
   ```

3. **Propagate version** to all hardcoded files:
   ```bash
   npm run sync-version
   ```
   The script auto-detects the old version from git HEAD and replaces it across `README.md` (the version badge) and `AGENTS.md` (the Current Version prose). Files that derive version dynamically (`apps/docs/.vitepress/config.ts`, `apps/web/src/lib/version.ts`) need no manual update.

4. **Update apps/web/CHANGELOG.md**: Add a new release section with notes under the [Unreleased] header.

5. **Commit and push to main**:
   ```bash
   git add -A
   git commit -m "chore: release v<version>"
   git push origin main
   ```

6. **GitHub Actions**: The `release.yml` workflow runs on pushes to `main`, checks whether the `package.json` version has a published release yet, and when it does not:
   - Runs the full CI suite (`test.yml`)
   - Creates and pushes the `v<version>` tag
   - Creates the GitHub Release with changelog notes and Docker instructions
   - Dispatches `docker.yml` for the tag to publish images to ghcr.io/shaunburdick/hd-homey

### Manual Trigger
```bash
gh workflow run release.yml
```
Releases the current `package.json` version if it has no published release yet.

### Version Strategy
- **Alpha**: Early testing, incomplete features
- **Beta**: Feature complete, needs testing
- **RC**: Release candidate, final testing
- **Stable**: Production ready

## Security Considerations

- All passwords hashed with scrypt (Better-Auth native)
- Better-Auth handles session tokens via JWT
- Proxy protects routes at Edge Runtime level
- Always verify admin status server-side
- No sensitive data in client components
- Stream URLs protected with HMAC-SHA256 tokens

## Resources

- [Next.js 16 Docs](https://nextjs.org/docs)
- [React 19 Docs](https://react.dev/)
- [Better-Auth Docs](https://www.better-auth.com/)
- [Drizzle ORM Docs](https://orm.drizzle.team/)

### SiliconDust HDHomeRun API

This project interfaces directly with HDHomeRun devices. A detailed reference is available in the local skill at `skills/hdhomerun-api/SKILL.md`.

**Primary documentation sources:**
- **GitHub Wiki** (Guide API, Tuner API, UI) — https://github.com/Silicondust/documentation/wiki
- **HTTP API Guide** (lineup, streaming, tuning) — https://info.hdhomerun.com/info/http_api
- **Discovery API** (UDP device discovery) — https://info.hdhomerun.com/info/discovery_api
- **hdhomerun_config** (CLI reference) — https://info.hdhomerun.com/info/hdhomerun_config
- **libhdhomerun** (C library) — https://github.com/Silicondust/libhdhomerun
- **Developer Portal** — https://www.silicondust.com/hdhomerun/developers/

**Known device quirks (learned from real-world testing):**
- `/tuner{N}/streaminfo` is a **native-protocol-only** endpoint (not available under HTTP on most models). The native `hdhomerun_config` CLI command always works.
- `lineup.json` is universally supported and newer firmwares include `VideoCodec`/`AudioCodec` fields.
- `atsc3/plpinfo` and `atsc3/l1info` endpoints only work when the tuner is locked to an ATSC 3.0 channel.
- Signal counters reset on channel change — use deltas over time for diagnostics.
- For full details, see the `hdhomerun-api` skill: `skills/hdhomerun-api/SKILL.md`

---

**Quick Start for Agents**: Review `.specify/memory/constitution.md` and relevant feature specs in `.specify/features/` before making changes. Always update specs to match implementation.

**Spec-Kit Commands**: Use `/speckit.specify` to create specifications, `/speckit.clarify` to resolve ambiguities, `/speckit.plan` for implementation planning, `/speckit.tasks` to break down work, and `/speckit.implement` to execute.
