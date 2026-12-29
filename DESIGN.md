# HD Homey Design Language

> **Canonical source**: Web app (`apps/web/src/app/globals.css`)
> **Platform adaptation**: Android (`apps/android/app/src/main/java/com/hdhomey/app/ui/theme/`)
>
> The web app defines the authoritative design tokens. Android implements
> them in Jetpack Compose (Material 3) — `Color.kt`, `Type.kt`, `Shape.kt`,
> `HdHomeyTheme.kt`, and `ExtendedColors.kt` — **not** in XML resources.
> The only XML color is `hd_homey_blue` (`#FF2563EB`) in
> `res/values/colors.xml`, used by the adaptive launcher icons. Always
> refer to this document when adding UI to either platform to ensure
> visual consistency.

---

## 1. Color System — Dark Theme

Both platforms use a consistent dark theme. Colors are WCAG 2.2 Level AA
compliant with adequate contrast ratios.

### 1.1 Background Colors

| Token               | Web CSS                     | Android (Compose `Color.kt`)        | Usage                                    |
|---------------------|-----------------------------|-------------------------------------|------------------------------------------|
| **Primary**         | `--color-bg-primary`        | `BackgroundDark`                    | Page/screen backgrounds                 |
|                     | `#1a1a1a`                   | `0xFF1A1A1A` (`#1a1a1a`)            |                                          |
| **Secondary**       | `--color-bg-secondary`      | `SurfaceDark`                       | Cards, elevated surfaces, nav           |
|                     | `#2a2a2a`                   | `0xFF2A2A2A` (`#2a2a2a`)            |                                          |
| **Tertiary**        | `--color-bg-tertiary`       | `SurfaceDarkElevated`               | Hover states, active items              |
|                     | `#3a3a3a`                   | `0xFF3A3A3A` (`#3a3a3a`)            |                                          |

**Rules**:
- Use `bg-secondary` / `SurfaceDark` for all cards, panels, and elevated surfaces.
- Use `bg-tertiary` / `SurfaceDarkElevated` for hover/focus states.
- Do **not** use pure black (`#000000`) for backgrounds — the slightly
  lighter `#1a1a1a` reduces eye strain and improves readability.

### 1.2 Text Colors

| Token               | Web CSS                     | Android (Compose `Color.kt`)   | Contrast vs bg-primary |
|---------------------|-----------------------------|--------------------------------|------------------------|
| **Primary**         | `--color-text-primary`      | `TextPrimary` (`0xFFF0F0F0`)   | 13.26:1                |
|                     | `#f0f0f0`                   |                                |                        |
| **Secondary**       | `--color-text-secondary`    | `TextSecondary` (`0xFFB3B3B3`) | 8.59:1                 |
|                     | `#b0b0b0`                   | ⚠️ `#b3b3b3` on Android        |                        |
| **Tertiary**        | `--color-text-tertiary`     | `TextTertiary` (`0xFF909090`)  | 5.45:1                 |
|                     | `#909090`                   |                                |                        |
| **Disabled**        | `--color-text-disabled`     | `TextDisabled` (`0xFF666666`)  | 3.44:1                 |
|                     | `#666666`                   |                                |                        |

**Rules**:
- **Primary text**: Body copy, headings, labels on cards.
- **Secondary text**: Supporting info, timestamps, metadata.
- **Tertiary text**: Placeholders, hints, helper text.

> **Known divergence (the only one)**: Android `TextSecondary` is `#b3b3b3`;
> web `--color-text-secondary` is `#b0b0b0`. Keep new text on the semantic
> role; align the hex if you touch either token.

### 1.3 Brand & Accent Colors

| Token               | Web CSS                     | Android (Compose `Color.kt`)      | Usage                                 |
|---------------------|-----------------------------|-----------------------------------|---------------------------------------|
| **Accent**          | `--color-accent`            | `HdHomeyBlue` (`0xFF2563EB`)      | Primary buttons, links, focus rings  |
|                     | `#2563eb`                   |                                   |                                       |
| **Accent Hover**    | `--color-accent-hover`      | `HdHomeyBlueDark` (`0xFF1D4ED8`)  | Button hover, active links            |
|                     | `#1d4ed8`                   |                                   |                                       |
| **Accent Active**   | `--color-accent-active`     | (use `HdHomeyBlueDark`)           | Button pressed state                  |
|                     | `#1e40af`                   |                                   |                                       |

The platforms have converged on `#2563eb` — there is no longer a
Bootstrap-blue (`#007bff`) divergence. The XML resource
`@color/hd_homey_blue` (`#FF2563EB`) exists only for launcher icons.

**Rules**:
- Use accent blue for **primary action buttons** (connect, save, watch).
- Use accent blue for **focused indicators** (focus rings, selected items).
- Do **not** use accent blue for non-interactive decorative elements.

### 1.4 Semantic Colors

| Token            | Web CSS            | Android (`Color.kt`)                  | Usage                        |
|------------------|--------------------|---------------------------------------|------------------------------|
| **Success**      | `#10b981`          | `SuccessGreen` (`0xFF10B981`)         | Positive status, connected   |
| **Success BG**   | `#064e3b`          | `SuccessContainer` (`0xFF064E3B`)     | Success toast/chip bg        |
| **Error**        | `#ff5555`          | `ErrorRed` (`0xFFFF5555`)             | Errors, disconnected         |
| **Error BG**     | `#7f1d1d`          | `ErrorContainer` (`0xFF7F1D1D`)       | Error toast/chip bg          |
| **Warning**      | `#f59e0b`          | `WarningYellow` (`0xFFF59E0B`)        | Degraded state, caution      |
| **Warning BG**   | `#78350f`          | `WarningContainer` (`0xFF78350F`)     | Warning toast/chip bg        |
| **Info**         | `#3b82f6`          | `InfoBlue` (`0xFF3B82F6`)             | Informational status         |
| **Info BG**      | `#1e3a8a`          | `InfoContainer` (`0xFF1E3A8A`)         | Information chip bg          |

Values have converged between platforms. On Android these semantic colors
are exposed beyond the Material 3 scheme via `MaterialTheme.extendedColors`
(`ExtendedColors.kt`).

**Rules**:
- Semantic colors on **light backgrounds** use the main hex value.
- Semantic colors on **dark backgrounds** use the `*-bg` / `*Container` variant for chip/tag
  backgrounds and the main hex for icons/text.
- Do **not** use raw semantic colors for interactive elements — use accent blue.

### 1.5 Border Colors

| Token               | Web CSS               | Android (Compose `Color.kt`)     | Usage                     |
|---------------------|-----------------------|----------------------------------|---------------------------|
| **Border**          | `--color-border`      | `ColorBorder` (`0xFF404040`)     | Card, panel, input edges  |
|                     | `#404040`             |                                  |                           |
| **Border Hover**    | `--color-border-hover`| `ColorBorderHover` (`0xFF505050`)| Hovered card/input edges  |
|                     | `#505050`             |                                  |                           |
| **Border Focus**    | `--color-border-focus`| `HdHomeyBlue` (accent)           | Focused input rings       |
|                     | `#2563eb`             |                                  |                           |

---

## 2. Typography

### 2.1 Font Family

| Platform | Font                     | Source                    |
|----------|--------------------------|---------------------------|
| **Web**  | `'Fira Code', monospace` | Loaded via `next/font/google` in the root layout |
| **Android** | System default      | Material 3 `Typography` (no custom font family) |

**Rules**:
- Web uses a monospaced font (`Fira Code`) as its primary typeface for the
  developer-oriented UI aesthetic. (The published docs site intentionally
  uses a sans stack for body text and reserves monospace for code.)
- Android uses the system font for all text, including device codes and
  server URLs — sizes, not family, carry the hierarchy.
- Android TV: use the larger TV type scale (`tvTypography()`).

### 2.2 Type Scale

Web tokens are defined in `globals.css` (`--font-size-*`). Android sizes
live in `Type.kt`: phone/tablet uses Material 3 styles, TV overrides the
large sizes for 10-foot UI.

| Web token  | Web size       | Android phone (`PhoneTypography`) | Android TV (`tvTypography()`) | Usage                        |
|------------|----------------|-----------------------------------|-------------------------------|------------------------------|
| `--font-size-4xl` | 36px / 2.25rem | `displayLarge` 36sp (bold)        | 96sp                          | Page titles (web) / display (TV) |
| `--font-size-3xl` | 30px / 1.875rem | `displayMedium` 30sp (bold)    | 48sp                          | Section headings               |
| `--font-size-2xl` | 24px / 1.5rem  | `headlineLarge` 24sp (bold)       | 48sp                          | Sub-headings                   |
| `--font-size-xl`  | 20px / 1.25rem | `headlineMedium` 20sp (bold)   | 32sp                          | Card titles                    |
| `--font-size-lg`  | 18px / 1.125rem | `titleLarge` 18sp (bold)      | 32sp                          | Large body / player messages   |
| `--font-size-base`| 16px / 1rem    | `bodyLarge` / `titleMedium` 16sp  | `bodyLarge` 20sp, `bodyMedium` 18sp | Body text         |
| `--font-size-sm`  | 14px / 0.875rem | `bodyMedium` / `labelLarge` 14sp | (inherits phone)         | Captions, labels               |
| `--font-size-xs`  | 12px / 0.75rem | `bodySmall` 12sp                  | (inherits phone)              | Fine print, timestamps         |

### 2.3 Font Weights

| Weight | CSS token                  | Android                       | Usage                   |
|--------|----------------------------|-------------------------------|-------------------------|
| 400    | `--font-weight-normal`     | `FontWeight.Normal` (default) | Body text               |
| 500    | `--font-weight-medium`     | `FontWeight.Medium`           | Emphasized body/labels  |
| 600    | `--font-weight-semibold`   | `FontWeight.SemiBold`         | Labels, headers         |
| 700    | `--font-weight-bold`       | `FontWeight.Bold`             | Titles, headings        |

### 2.4 Line Heights

| Style     | Token                        | Value |
|-----------|------------------------------|-------|
| **Tight** | `--line-height-tight`        | 1.25  |
| **Normal**| `--line-height-normal`       | 1.5   |
| **Relaxed**| `--line-height-relaxed`     | 1.75  |

- Headings always use `tight` (1.25).
- Body text uses `normal` (1.5).
- Android `Type.kt` sets explicit line heights per style (e.g. `bodyLarge` 16sp/24sp ≈ 1.5).

---

## 3. Spacing System

Both platforms use a **4px/dp base unit** for spacing. Web tokens are in
`globals.css`. Android has **no centralized spacing/dimens token file**
(there are no `tv_margin_*` or `touch_target_min` resources) — layouts use
literal dp values in 4dp increments (4, 8, 12, 16, 24, 32, 48…).

| Token       | Value    | Android equivalent   | Usage                            |
|-------------|----------|----------------------|----------------------------------|
| `space-1`   | 4px      | 4dp                  | Tight spacing (icons + text)     |
| `space-2`   | 8px      | 8dp                  | Adjacent elements, gap between   |
| `space-3`   | 12px     | 12dp                 | Card padding (compact)           |
| `space-4`   | 16px     | 16dp                 | Default padding, card margins    |
| `space-5`   | 24px     | 24dp                 | Section spacing, button padding  |
| `space-6`   | 32px     | 32dp                 | Large gaps, modal padding        |
| `space-8`   | 48px     | 48dp                 | Page margins (large screens)     |
| `space-10`  | 64px     | 64dp                 | Major sections                   |
| `space-12`  | 96px     | 96dp                 | Page-level spacing               |

**Rules**:
- Consistent spacing creates visual rhythm. Don't invent arbitrary values.
- On Android TV, keep generous margins so focus indicators are never clipped.
- On mobile Android, use the base-unit values (4dp, 8dp, 16dp) matching web.

---

## 4. Layout Patterns

### 4.1 Card-Based Surfaces

Both platforms use cards as the primary building block for content items.

**Web** (`Card.tsx` — inline styles referencing the tokens below):

```tsx
// apps/web/src/components/Card.tsx (abridged)
style={{
  backgroundColor: 'var(--color-bg-secondary)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-lg)',   // 12px
  padding: 'var(--space-5)',          // 24px
  boxShadow: 'var(--shadow-sm)',
  transition: 'all var(--transition-fast)',
}}
```

**Android**: Compose `Card` components styled through `HdHomeyTheme`
(Material 3 `Shapes` + `darkColorScheme`); there is no XML `CardView`
layout. Use `MaterialTheme.shapes.medium` (8dp) for standard cards.

**Consistent card pattern**:
| Property        | Web                   | Android                |
|-----------------|-----------------------|------------------------|
| Background      | `--color-bg-secondary`| `SurfaceDark` (surface)|
| Border          | 1px solid `--color-border` (`#404040`) | `ColorBorder` outline |
| Corner radius   | `var(--radius-lg)` (12px) | `shapes.medium` 8dp (cards/inputs); `shapes.large` 12dp (dialogs/TV cards) |
| Content padding | `var(--space-5)` (24px) | 16–24dp per layout     |

### 4.2 Lists

- Web uses semantic HTML lists with CSS styling.
- Android uses Compose lazy lists (`LazyColumn`/`LazyRow`) with card items.
- Both present channel lists with: channel number → name → HD badge → favorite icon.

### 4.3 Error / Loading / Empty States

Every data-displaying screen supports three overlay states:

```mermaid
flowchart LR
    A[Loading] -->|success| B[Content]
    A -->|fail| C[Error]
    B -->|empty| D[Empty]
    C -->|retry| A
    D -->|data arrives| B
```

| State     | Web pattern                               | Android pattern                        |
|-----------|--------------------------------------------|----------------------------------------|
| **Loading** | Shimmer skeleton (`shimmer` in `globals.css`) | Shimmer placeholder colors (`ShimmerPlaceholder`/`ShimmerHighlight`) + progress indicators |
| **Error**   | Error message + retry button            | Error text + retry action             |
| **Empty**   | Empty state message                     | Icon + title + description + hint      |

### 4.4 Top Bar Pattern

Both platforms use a sticky/visible top bar pattern:
- **Web**: Sticky `<header>` with logo + nav links + mobile menu
- **Android**: Compose top app bar with screen title and actions

---

## 5. Border Radii & Elevation

### 5.1 Border Radius

Web tokens (`globals.css`) and Android `HdHomeyShapes` (`Shape.kt`):

| Token          | Web value | Android shape        | Usage                      |
|----------------|-----------|----------------------|----------------------------|
| `extraSmall`   | —         | 4dp                  | Badges, tags               |
| `small`        | —         | 4dp                  | Small buttons              |
| `radius-sm`    | 4px       | —                    | Small badges, tags (web)   |
| `radius-md`    | 8px       | `medium` 8dp         | Cards, inputs, buttons     |
| `radius-lg`    | 12px      | `large` 12dp         | Dialogs, modals, TV cards  |
| `radius-xl`    | 16px      | `extraLarge` 16dp    | Bottom sheets, large cards |
| `radius-full`  | 9999px    | —                    | Pills, circular elements   |

### 5.2 Elevation & Shadows

| Token        | Web CSS                                    | Android |
|--------------|---------------------------------------------|---------|
| Shadow SM    | `0 1px 2px 0 rgba(0,0,0,0.5)` (`--shadow-sm`) | Material 3 tonal elevation (surface tones) |
| Shadow MD    | `0 4px 6px -1px rgba(0,0,0,0.5)` (`--shadow-md`) | Material 3 tonal elevation |
| Shadow LG    | `0 10px 15px -3px rgba(0,0,0,0.5)` (`--shadow-lg`) | Material 3 tonal elevation |
| Shadow XL    | `0 20px 25px -5px rgba(0,0,0,0.6)` (`--shadow-xl`) | Material 3 tonal elevation |

- Android uses Material 3 surface tones + elevation (via `HdHomeyTheme`'s
  `darkColorScheme`); there is no `card_lift.xml` animator. Focus/selection
  states are handled in Compose.
- Web uses CSS `box-shadow` — always use the `--shadow-*` CSS variables.

---

## 6. Button Styles

### 6.1 Primary Button

| Property      | Web                                   | Android (Compose Material 3)       |
|---------------|---------------------------------------|-------------------------------------|
| Background    | `--color-accent` (`#2563eb`)          | `primary` = `HdHomeyBlue`           |
| Text color    | White (`--color-text-primary` on accent)| `onPrimary` = `TextPrimary`       |
| Border        | None / transparent                    | None                                |
| Min height    | `--button-height` (44px)              | Material 3 defaults (no `touch_target_min` token) |
| Border radius | `--radius-md` (8px)                   | `shapes.medium`/`small`             |
| Hover         | `--color-accent-hover` (`#1d4ed8`)    | (state handled by Material 3)       |

### 6.2 Secondary Button

| Property      | Web                                   | Android                             |
|---------------|---------------------------------------|-------------------------------------|
| Background    | `--color-bg-tertiary` (`#3a3a3a`)     | `surface`/`surfaceVariant`          |
| Text color    | `--color-text-primary`                | `onSurface` = `TextPrimary`         |
| Border        | 1px solid `--color-border`            | `outline` = `ColorBorder`           |

### 6.3 Danger Button

| Property      | Web                                    | Android              |
|---------------|----------------------------------------|----------------------|
| Background    | `--color-error` (`#ff5555`)            | `error` = `ErrorRed` |
| Text color    | White                                  | `onError` = `TextPrimary` |
| Hover         | `#ff4444`                              | (darker tint / Material 3 state) |

---

## 7. Iconography

- **Web**: Uses unicode characters, CSS shapes, and inline SVGs.
- **Android**: Uses Material icons / Compose vector drawables and system resources.
- **Channel logos**: Loaded via Coil (`coil-compose` 3.5.0, see
  `gradle/libs.versions.toml`) on Android or `<img>` (web). Placeholder
  fallback uses system assets.

Semantic icon colors match text role hierarchy:
- Active/normal icons: `TextPrimary` / `--color-text-primary`
- Supporting icons: `TextSecondary` / `--color-text-secondary`
- Muted icons: `TextTertiary` / `--color-text-tertiary`

---

## 8. Animation & Transitions

### 8.1 Transition Durations

| Token                | Value    | Usage                |
|----------------------|----------|----------------------|
| `--transition-fast`  | 150ms    | Hover, focus, toggle |
| `--transition-base`  | 250ms    | Slide in, expand     |
| `--transition-slow`  | 350ms    | Page transitions     |

Android animations are Compose animations defined in UI code (there is no
`card_lift.xml`); the legacy `res/anim/shimmer.xml` (alpha + translate,
800ms/1200ms, infinite repeat) still exists in resources.

### 8.2 Key Animations

| Name        | Web CSS                           | Android                       |
|-------------|------------------------------------|-------------------------------|
| **Shimmer** | `shimmer` (1.5s gradient sweep)    | Compose shimmer using `ShimmerPlaceholder`/`ShimmerHighlight`; legacy `res/anim/shimmer.xml` |
| **Spinner** | `spin` (0.75s rotation)           | `CircularProgressIndicator`    |
| **Fade in** | `fadeIn` (250ms)                   | Compose fade transitions       |
| **Focus state** | box-shadow / border transitions | Compose focus states (no XML animator) |

### 8.3 Reduced Motion

Both platforms must respect user motion preferences:
- **Web**: `@media (prefers-reduced-motion: reduce)` disables animations.
- **Android**: honor system animator-duration settings in Compose animations (verify per-screen before adding new motion-heavy transitions).

---

## 9. Platform-Specific Adaptations

### 9.1 Android TV (10-Foot UI)

When running on Android TV, `HdHomeyTheme` applies `tvTypography()`:

| Element          | Adaptation                                                   |
|------------------|--------------------------------------------------------------|
| **Touch targets** | Generous targets suitable for D-pad focus (no separate dimens token) |
| **Focus**        | Compose focus states with visible indication                |
| **Text sizes**   | `tvTypography()`: displayLarge 96sp, displayMedium/headlineLarge 48sp, headlineMedium/titleLarge 32sp, bodyLarge 20sp |
| **Margins**      | Wider content margins so focus indicators are never clipped |
| **Navigation**   | D-pad focus handling defined in Compose screens             |
| **Scrolling**    | Lazy lists with D-pad-compatible scrolling                   |

### 9.2 Phones & Tablets

When running on phones or tablets, apply web-like spacing:

| Element      | Adaptation                                             |
|--------------|--------------------------------------------------------|
| **Margins**  | Use base-unit dp values (16dp ≈ web `space-4`)         |
| **Text sizes** | `PhoneTypography` (bodyLarge 16sp, bodyMedium 14sp) |
| **Touch**    | Touch-native scrolling (no D-pad focus management)      |
| **Layout**   | Portrait/landscape aware Compose layouts                |

---

## 10. Design Principles

1. **Dark theme first**: Both platforms ship dark-only. No light theme planned.
2. **Card-based layouts**: Content lives in elevated cards with consistent
   radius, padding, and background.
3. **Three-state screens**: Every data view supports Loading, Error, and Empty
   states in addition to the happy path.
4. **Accent blue for interaction**: Blue is reserved for interactive elements
   only — buttons, links, focus rings, selected states.
5. **Respect platform conventions**: Web uses CSS custom properties; Android
   uses Compose Material 3 tokens (`ui/theme/`). Map concepts, don't force
   cross-platform implementation.
6. **Accessibility first**: All colors meet WCAG 2.2 AA contrast ratios.
   Focus indicators are visible. Touch targets are generous.

---

## Appendix: Map Web CSS Variables → Android Tokens

Android tokens live in `apps/android/app/src/main/java/com/hdhomey/app/ui/theme/`
(`Color.kt`, `Type.kt`, `Shape.kt`, `ExtendedColors.kt`), wired together by
`HdHomeyTheme.kt` (`darkColorScheme` + `MaterialTheme`). The only XML color,
`@color/hd_homey_blue` (`#FF2563EB`), is for launcher icons.

```yaml
Web CSS variable                     Android token (Compose)
──────────────────────────────────────────────────────────────────
--color-bg-primary: #1a1a1a     →   BackgroundDark: 0xFF1A1A1A
--color-bg-secondary: #2a2a2a   →   SurfaceDark: 0xFF2A2A2A
--color-bg-tertiary: #3a3a3a    →   SurfaceDarkElevated: 0xFF3A3A3A
--color-text-primary: #f0f0f0   →   TextPrimary: 0xFFF0F0F0
--color-text-secondary: #b0b0b0 →   TextSecondary: 0xFFB3B3B3   ⚠️ (only divergence)
--color-text-tertiary: #909090  →   TextTertiary: 0xFF909090
--color-accent: #2563eb         →   HdHomeyBlue: 0xFF2563EB
--color-accent-hover: #1d4ed8   →   HdHomeyBlueDark: 0xFF1D4ED8
--color-success: #10b981        →   SuccessGreen: 0xFF10B981
--color-success-bg: #064e3b     →   SuccessContainer: 0xFF064E3B
--color-error: #ff5555          →   ErrorRed: 0xFFFF5555
--color-error-bg: #7f1d1d       →   ErrorContainer: 0xFF7F1D1D
--color-warning: #f59e0b        →   WarningYellow: 0xFFF59E0B
--color-info: #3b82f6           →   InfoBlue: 0xFF3B82F6
--space-4: 16px                 →   16dp (literal, no token file)
--radius-md: 8px                →   shapes.medium: 8dp
--radius-lg: 12px               →   shapes.large: 12dp
--radius-xl: 16px               →   shapes.extraLarge: 16dp
```

> ⚠️ = The single remaining divergence (`TextSecondary` `#b3b3b3` vs web
> `#b0b0b0`). Everything else listed here has converged; earlier versions of
> this document described an XML-resource system (`colors.xml` names,
> `tv_margin_*`, `touch_target_min`) that no longer exists in the app.

---

## Version History

| Date       | Change                        |
|------------|-------------------------------|
| 2026-06-29 | Initial design language doc   |
| 2026-12-28 | Android half rewritten against the Compose theme (`ui/theme/*.kt`); XML `colors.xml`/`dimens` mappings removed (they no longer exist); web card example corrected to match `Card.tsx` |
