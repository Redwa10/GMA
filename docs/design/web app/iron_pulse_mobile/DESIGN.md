---
name: Iron Pulse Mobile
colors:
  surface: '#f4fbf8'
  surface-dim: '#d5dbd9'
  surface-bright: '#f4fbf8'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff5f3'
  surface-container: '#e9efed'
  surface-container-high: '#e3eae7'
  surface-container-highest: '#dde4e2'
  on-surface: '#161d1c'
  on-surface-variant: '#3c4947'
  inverse-surface: '#2b3231'
  inverse-on-surface: '#ecf2f0'
  outline: '#6c7a77'
  outline-variant: '#bbcac7'
  surface-tint: '#006a63'
  primary: '#006a63'
  on-primary: '#ffffff'
  primary-container: '#09b4a8'
  on-primary-container: '#003f3a'
  inverse-primary: '#50dbce'
  secondary: '#4a6360'
  on-secondary: '#ffffff'
  secondary-container: '#c9e5e0'
  on-secondary-container: '#4e6864'
  tertiary: '#9a4522'
  on-tertiary: '#ffffff'
  tertiary-container: '#ed855c'
  on-tertiary-container: '#662000'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#72f7ea'
  primary-fixed-dim: '#50dbce'
  on-primary-fixed: '#00201d'
  on-primary-fixed-variant: '#00504a'
  secondary-fixed: '#cce8e3'
  secondary-fixed-dim: '#b1ccc7'
  on-secondary-fixed: '#051f1d'
  on-secondary-fixed-variant: '#324b48'
  tertiary-fixed: '#ffdbce'
  tertiary-fixed-dim: '#ffb59a'
  on-tertiary-fixed: '#370e00'
  on-tertiary-fixed-variant: '#7b2e0c'
  background: '#f4fbf8'
  on-background: '#161d1c'
  surface-variant: '#dde4e2'
typography:
  display-lg:
    fontFamily: Inter
    fontSize: 36px
    fontWeight: '800'
    lineHeight: 44px
    letterSpacing: -0.03em
  display-lg-mobile:
    fontFamily: Inter
    fontSize: 28px
    fontWeight: '800'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
    letterSpacing: -0.02em
  headline-sm:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: '700'
    lineHeight: 28px
    letterSpacing: -0.01em
  title-md:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: 0em
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: 0em
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: 0em
  body-bold:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: 0em
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.04em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '700'
    lineHeight: 14px
    letterSpacing: 0.06em
  currency-display:
    fontFamily: Inter
    fontSize: 28px
    fontWeight: '800'
    lineHeight: 32px
    letterSpacing: -0.02em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-sm: 0.75rem
  margin: 1rem
  margin-lg: 1.5rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

The design system establishes a light-mode, high-energy, authoritative, and direct visual identity tailored for modern fitness facilities in East Africa. Balancing the raw intensity of iron athletics with a clean digital membership experience, the UI communicates reliability, prestige, and velocity through vibrant rainbow inspired accents.

### Design Principles & Aesthetic Direction
- **High-Contrast Modernism:** Stark typographic hierarchies paired with crisp borders and deep teal and cyan accents cut through low-light gym environments and high-glare outdoor light alike.
- **Arm's Length Legibility:** Fast optical scanning for users mid-workout. Data fields, countdown timers, QR codes, and session counts require prominent weights and uncompromised clarity.
- **Multilingual Resilience:** Engineered from the foundation up to gracefully accommodate both Latin and Ethiopic scripts (Amharic translation expansion), utilizing dynamic horizontal auto-layout containers, non-rigid button structures, and scalable line-heights.
- **Tactile Trust:** Tactile micro-interactions with definitive visual confirmations for gate access, payment verifications in Ethiopian Birr (ETB), and renewal transactions.

## Colors

The palette relies on deep teal authority, muted interactive targets, and unambiguous semantic status indicators against light luminous slate backdrops in a light color mode.

### Palette Application
- **Primary Teal (`#09b4a8`):** Reserved for top-level brand chrome, high-priority interactive CTAs, headers, and active state highlights.
- **Secondary Accent (`#627c78`):** Emphasizes active tabs, progress tracking bars, scan beam indicators, and interactive highlights.
- **Neutrals & Surfaces:**
  - `Canvas Ground`: `#f4f6f6` and light surface containers.
  - `Card / Sheet Surface`: Clean light surfaces with explicit micro-borders.
  - `Text Primary`: High contrast dark text ensuring minimum contrast against light cards.
  - `Text Secondary`: Muted slate for metadata, labels, and timestamps.
  - `Border / Hairline`: Muted neutral tones for inputs and inactive states.

### Semantic Status Tokens
Each status color pair is applied strictly to badge chips, alert banners, and member pass states:
- **Active / Valid:** Fill `#DCFCE7`, Stroke `#86EFAC`, Text/Icon `#16A34A`
- **Expiring Soon / Warning:** Fill `#FEF3C7`, Stroke `#FCD34D`, Text/Icon `#D97706` / `#F59E0B`
- **Expired / Terminated:** Fill `#FEE2E2`, Stroke `#FCA5A5`, Text/Icon `#DC2626`
- **Informational / Utility:** Fill `#DBEAFE`, Stroke `#93C5FD`, Text/Icon `#2563EB`

## Typography

The type system is powered entirely by Inter for its neutral clarity, robust tall x-height, and legibility at varying scales and distances.

### Typographic Guidelines
- **Arm's Length Scanning:** Primary statistics (e.g., remaining check-ins, membership expiration dates, workout duration) must use `headline-lg` or `currency-display` with weight `700` or `800`.
- **Amharic & Latin Dual-Script Accommodations:**
  - Amharic strings expand visual line width by approximately 15% to 30% compared to English. Ensure all label containers employ fluid widths (`min-width` rather than fixed `width`).
  - Maintain a minimum line-height multiplier of `1.35` for body text to avoid clipping Ethiopic diacritics and character marks.
- **Localization Formatting:**
  - **Currency:** Ethiopian Birr values are structured with bold numeric figures followed or preceded by the clean unit denominator: `2,450 ETB` or `ብር 2,450`.
  - **Calendar Dates:** Display both Ethiopian civil calendar formats (`Tahsas 5, 2019`) and Gregorian dual notations seamlessly across schedule cards.

## Layout & Spacing

A compact mobile-first fluid grid anchors all layouts to touch ergonomics while guaranteeing generous vertical rhythm.

### Layout Philosophy
- **4-Column Mobile Grid:** Standard mobile viewports run on a 4-column system with `margin: 1rem` (16px) and `gutter: 1rem` (16px). For large screens and tablets, the system scales to an 8-column layout with `margin-lg: 1.5rem` (24px).
- **Physical Touch Target Threshold:** All tap zones are enforced at a strict minimum size of `48px × 48px`. Secondary icons and pills utilize expanded hit-slops to meet this threshold without bloating visual density.
- **Rhythmic Stacking:** Group related items with `space-sm` (8px), card container content with `space-md` (16px), and standalone screen sections with `space-xl` (32px).

## Elevation & Depth

Visual hierarchy combines stacked card tiers, hairline outlines, and crisp ambient shadows tailored for a light-mode environment.

### Layering Strategy
1. **Canvas Level (Elevation 0):** Background foundation in light slate tones. Zero elevation, non-interactive.
2. **Surface Level (Elevation 1):** Primary membership cards, activity modules, and list containers rendered in light surfaces. Wrapped in a 1px perimeter border paired with a sharp, low-spread drop shadow.
3. **Elevated Card & Sheet (Elevation 2):** Floating filter pills, active QR access passes, and bottom navigation.
4. **Modal / Overlay Level (Elevation 3):** Check-in QR code enlargements, payment confirmation drawers, and gate pass scanners.

## Shapes

The design system standardizes on a structural 16px radius (`rounded-2xl` equivalent) for core elements, establishing a friendly yet athletic aesthetic.

### Geometry Specifications
- **Cards, Modals, & Bottom Sheets:** Formed with `16px` (`rounded-xl` token) corners, conveying an organized, modular container architecture.
- **Buttons & Interactive Bars:** Set to `16px` border radius matching the cards, maintaining unified vertical profiles across inputs and triggers.
- **Status Badges & Pill Chips:** Fully rounded (`9999px` / `rounded-full`) to clearly distinguish informational metadata from actionable rectangular triggers.
- **Check-in Access QR Containers:** Nested within `16px` inner frames with an exterior `24px` border wrapper to create concentric visual balance.

## Components

### Buttons & Actions
- **Primary Button:** Background `#09b4a8`, Text `#FFFFFF`, font weight `600`, minimum height `48px` (default `52px` on mobile), horizontal padding `1.25rem`. Must never have forced text-wrapping; allow width to expand based on Amharic character length or fill container dynamically.
- **Secondary / Ghost Button:** Background transparent/surface, border `1.5px solid`, text high contrast.
- **Accent Action:** Background `#627c78`, text `#FFFFFF`, used exclusively for high-intent workout start or direct payment actions.

### Membership Status Badges
- **Dimensions:** Minimum height `28px`, padding `0.25rem 0.75rem`, radius `rounded-full`.
- **Text:** `label-sm` font token, uppercase tracking `0.06em`.
- **Visuals:** Left-aligned 6px status dot icon preceding label text.

### Input Fields & Selectors
- **Height & Frame:** Minimum `50px` height, `16px` border radius, light surface background, border `1.5px solid`.
- **Focus State:** 2px border `#09b4a8` with a soft outer glow.
- **Labels:** Fixed above input using `label-md`. Error text rendered appropriately.

### Cards & Access Pass Modules
- **Gym Pass Container:** Light background, 1px border, 16px corner radius, interior padding `1.25rem`. Top tier highlights Iron Pulse Gym branding; middle tier features the high-contrast gate QR access code; bottom tier displays current membership validity dates with dynamic ETB balances.
- **Divider:** Subtle perforated dash border between the pass code and validity breakdown.

### Lists & Activity Rows
- **Layout:** Row height `64px`, horizontal padding `1rem`.
- **Separators:** 1px hairline border. Right-aligned metadata features punchy typography (`body-bold`).