# Storm Central design system

Storm Central should read like a **professional instrument**: RadarScope, Windy, an aircraft EFB, Linear. It is a tool people trust during dangerous weather, so the UI stays quiet and the data carries the visual weight. Colour lives in data (radar, charts, warnings, status), not in chrome, with four narrow exceptions (§3.1): the navy frame, the yellow mark in it, the act-now slab and the quiet-day sky.

Tokens live in `src/app/globals.css` (`@theme`). Primitives live in `src/components/ui/`.

---

## 1. Principles

1. **Data is loud, chrome is quiet.** Panels are flat neutral surfaces. Never decorate a container to make it look premium.
2. **Hierarchy comes from type and space**, not from borders inside borders, glows, or gradients.
3. **One accent** marks interactivity and selection only: focus rings, the active tab underline, toggles, links. It is `accent`, a blue, on the page, and `frame-mark`, a yellow, inside the frame. Modes do not get their own colours.
4. **Status = icon + plain label.** Use `<StatusText>`. Never a filled pill, never colour alone.
5. **Plain, factual copy.** Sentence case everywhere, with no cute phrasing or exclamation marks. Write "Sign in", not "Welcome back, spotter". Write "No reports nearby", not "Nothing on radar here".
6. **Mobile is a first-class layout,** not a squeezed desktop (see §6).
7. **Every theme add-on recolours the whole app.** Use tokens for anything that isn't data. A hex colour in a component is a bug in thirteen themes.

## 2. Banned patterns ("vibe-coded" tells)

Remove these wherever they appear:

- `glass`, `glass-strong`, `backdrop-blur-*` on content panels. (`overlay` is allowed only for UI floating over the map.)
- Gradient fills on panels, buttons or text, and `bg-gradient-*` / `linear-gradient` in chrome. Gradients are OK inside data viz, e.g. a temperature range bar or legend.
- Glows: `shadow-[...]` with colour, `drop-shadow` glows, coloured `boxShadow`, `blur-3xl` decorative blobs (except the weather background itself).
- Letter-spaced uppercase eyebrows (`uppercase tracking-[0.14em]`, `tracking-wide uppercase`) used as section labels. Use the panel `title` (sentence case) and an optional `subtitle`.
- Pills everywhere: `rounded-full` on buttons, chips, badges, inputs or nav items. Buttons and inputs use `rounded-[var(--radius-control)]` (6 px). `rounded-full` is reserved for avatars, dots, toggle knobs, the sheet handle and the user-location marker.
- Pulsing rings, spring "pill" animations behind tabs, hover scale-ups (`hover:scale-*`).
- Floating action buttons with glow.
- Emoji or decorative glyphs in UI copy (⚡ ★ ✨). Use lucide icons.
- Middot-chained eyebrow strings like "MODEL FIELD · CAMS VIA OPEN-METEO".
- `font-extralight` giant numerals with negative tracking beyond `tracking-tight`.

## 3. Tokens

| Token | Use |
|---|---|
| `bg-page` | The page itself: one flat surface, the same as `surface-1`, so dialogs and pages match |
| `bg-canvas` | Behind maps and the workstation's panels |
| `bg-surface-1` | Boxes that need an edge (`surface` utility, or the `<Panel>` component): dialogs, menus, cards over a map |
| `bg-surface-2` | Inputs, segmented control track, hovered rows, secondary buttons |
| `bg-surface-3` | Selected/pressed state, meter tracks |
| `border-line` / `border-line-strong` | Hairlines (1 px) / emphasised hairlines |
| `text-ink` / `text-ink-2` / `text-ink-3` | Primary / secondary / tertiary text (all ≥ 4.5:1 on surface-1/2). Don't put `ink-3` text on `surface-3`. |
| `text-accent` / `bg-accent` / `border-accent` | Interactive emphasis only |
| `go` / `caution` / `nogo` | Status icons and data marks only, never text colour for body copy |
| `series-1/2/3`, `grid` | Charts |
| `rounded-[var(--radius-control)]` (6) / `--radius-panel` (10) / `--radius-sheet` (14) | Corners |

### 3.1 The frame, the slab and the sky

These are the only coloured surfaces that aren't data, and each has one job.

| Token | Use |
|---|---|
| `frame` | Rail, storm column, phone top and tab bars, bars and cards on the map |
| `frame-2` | Raised or selected inside the frame; the phone sheet |
| `frame-line` | Hairlines in the frame |
| `frame-ink`, `frame-ink-2` | Text on `frame` and `frame-2` (≥ 4.5:1 on both) |
| `frame-mark` | The active tab's icon and underline, focus rings in the frame |
| `est` | Estimated times ("our estimate"), on the frame only |
| `warn`, `warn-2`, `warn-ink` | The red slab, its darker row, its text. **Only "take cover now"**: Tornado Warning, Extreme Wind Warning, or any emergency, PDS or destructive tag |
| `urgent`, `urgent-2` | The orange slab and its darker row, text in `warn-ink`: every other act-now warning (severe thunderstorm, flash flood, snow squall) |
| `sky`, `sky-line`, `sky-ink`, `sky-ink-2` | The quiet-day column. **Only when the alert check succeeded and is fresh** (`alertsUnknown()` is false) |

Rules:

- `warn` and `urgent` are the same in every theme. Everything else here follows the theme.
- Watches, advisories and long flood warnings are one frame-coloured row, never a slab. One slab at most is on screen; a second act-now warning is a `warn-2` / `urgent-2` row under it.
- The yellow never marks anything but the current tab, focus and our own estimates. It is not a warning colour.
- Don't restyle components for the frame. Put `on-frame`, `on-frame-2`, `on-sky`, `on-warn` or `on-urgent` on the container: it sets the background and text, and points the ordinary tokens (`ink`, `line`, `surface-*`, `accent`, `go`, `caution`, `nogo`) at that surface's own colours for everything inside. `<Tabs>`, `<Button>`, `<Segmented>` and `<Toggle>` then just work. (`on-warn` and `on-urgent` set text and focus rings only.)
- `src/lib/theme-tokens.test.ts` works out every pair in every bundled theme from `globals.css`. Add a row when you add a pairing.

**Theme add-ons** only define the older slots, so the frame and sky are worked out from those in `globals.css`, under `:root[data-custom]` (set while the theme defines any colour, before first paint by the boot script and later by `applyCustomVars`, both in `src/lib/theme.ts`). Dark themes: the frame is `surface-1`, raised `surface-3`, marks in `accent`. Light themes: the frame is the theme's `ink` with `surface-1` as its text. If a theme fails the test, fix how the colours are worked out, not the theme's file.

**System bars.** The browser's `theme-color` and the Android clock take the colour that is really at the top of the window (`setEdges` in `src/lib/theme.ts`, set by the shell). A page with the sky at its top calls `useFrameTone("sky")`.

**The live sky.** Only themes with `sky: "vivid"` (Sky) draw the animated weather (`<WeatherBackground>`, which is a no-op in every other theme and never part of the server's HTML). There, `page-section` becomes a card on it and `page-head` a veil; in every other theme both are plain. Use `useVividSky()` in code or the `vivid:` variant in classes for anything else that has to differ. On paper there is no sky.

**The icon.** A storm seen from above, cut along a bolt: two arms run out of its tips, and the opening goes down in steps like a radar's range rings. The drawings are in `branding/`, each for its own sizes. Don't scale one down where the next one is meant:

| File | Where |
|---|---|
| `icon.svg` | From 96 px |
| `icon-small.svg` | Under 96 px |
| `icon-16.svg` | 16 px |
| `icon-mono.svg` | One colour, from about 32 px (Android's themed icon) |
| `icon-mono-small.svg` | One colour, smaller (status bar, Mac menu bar) |

`public/icon.svg` has the two small ones on the rounded tile and picks by size. The app, the website, the live stream and the Shorts' header bars show it. `src/app/icon.svg` and `website/assets/icon.svg` are the same file. It picks by the size in the page, not by the screen's pixels: an `<img>` of 20 px or less needs `srcset` with the small drawing for sharp screens, as in the website's example alerts (`website/assets/icon-small.svg`).

### 3.2 Layout variables

| Variable | Meaning |
|---|---|
| `--rail-w` | The rail: 84 px from 768 px, 60 px on short windows, plus the notch. 0 wherever no rail is drawn: phones, broadcast, print, pop-out windows |
| `--topbar-h` | Phones: the top bar. From 768 px: the slim place bar, or only the safe area where the page has its own `<PlaceHeader>` |
| `--tabbar-h` | The phone tab bar; 0 from 768 px |
| `--place-h` | A `<PlaceHeader>`: 56 px, 48 on short windows |
| `--safe-l` | The left notch that content still has to clear: 0 beside the rail, which covers it. Use it, not `env(safe-area-inset-left)`, in page content |

The body is padded by `--rail-w`, so content in the page's flow needs nothing. Fixed elements that shouldn't lie under the rail use `left-[var(--rail-w)]`.

Utilities: `surface`, `overlay`, `label` (12 px caption, ink-3), `note` (13.5/19 small print, ink-2), `tabular`, `skeleton`, `no-scrollbar`. The `pointer-coarse:` variant targets touch devices.

## 4. Typography

| Role | Classes |
|---|---|
| Hero temperature | `text-7xl sm:text-8xl font-light tracking-tight tabular` |
| Page title | Comes from `<PageHead title>` (`PAGE_TITLE`, 26/32) |
| Section title | Comes from `<Section title>` (`SECTION_TITLE`, 18/24) |
| Panel title | Comes from `<Panel title>` (`text-sm font-semibold`) |
| Lead figure of a page / other figures | `LEAD_FIGURE` / `<Figure label value sub>` |
| Body | `text-sm` (14 px) / `text-[0.8125rem]` in dense lists |
| Caption / stat label | `label` utility (12 px, ink-3, sentence case) |
| Stat value | `text-lg font-medium tabular` (`<Stat>`), larger readouts `text-3xl font-light tabular` |
| Technical codes (N0B, KTLX, timestamps) | `font-mono text-xs` |

Numbers that update or align use `tabular`.

## 5. Components (`src/components/ui`)

- **`<PageHead title back action>`**: a page's title, with the way back above it. **`<BackLink>`** is that link on its own.
- **`<Sections cols rule>`** and **`<Section title subtitle action>`**: a page's content, open on the page with a thin rule between sections; side by side from the breakpoint in `cols`. This is the default. A box around part of a page needs a reason.
- **`<Panel title subtitle action padded>`**: a box, for what isn't a page: dialogs, sheets, things over a map. Map `eyebrow` → `subtitle`, and make the title descriptive ("Hourly forecast", subtitle "Next 24 hours").
- **`<Button variant="primary|secondary|ghost|danger" size="sm|md">`**, **`<IconButton label>`** and `buttonClass()` for `<Link>`s. `TEXT_LINK` for a link or a quiet action in text: 44 px tall under a finger.
- **`<Segmented>`**: rectangular radio group (`stretch` for full width on mobile).
- **`<Tabs>`**: underline tabs for in-panel navigation.
- **`<StatusText status label>`** replaces `StatusBadge`. `statusColor()` remains.
- **`<ScoreReadout score color caption label>`** and **`<Meter>`** replace `ScoreRing`.
- **`<Stat>`**, **`<Row>`** (dense key–value line), `EmptyState`, `ErrorNote`, `Skeleton`, `Toggle`, `Avatar`.
- **`<Sheet detent onDetentChange header ariaLabel desktopClassName>`**: a bottom sheet with peek/half/full detents on phones, and a side panel on desktop.
- `WeatherIcon`: Makin-Things illustrations are for **weather data** (current conditions, hourly, daily, report category). Don't use them as navigation or decoration icons; use lucide icons there.
- `useIsDesktop()` (`hooks/use-media-query.ts`): the md (768 px) breakpoint in JS, for behaviour that differs, not just layout.

- **`<Rail>`** (`components/shell`): the menu from 768 px. It gives things up as the window gets shorter (the `rail-*` variants in `globals.css`): Spotters and News, the name, the labels and units, the logo; then the modes scroll. Whatever goes is in the account menu.
- **`<PlaceHeader tone right>`** (`components/shell`): place, local clock and search in one row. The slim bar on most pages; at the top of their own column on pages with `ownPlaceHeader` in `modes/registry.ts`.

Recipes:

- **List of things**: rows separated by `divide-y divide-line`, not a card per item.
- **Inputs**: `h-9 w-full rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 text-sm outline-none placeholder:text-ink-3 focus:border-accent pointer-coarse:h-11`.
- **Selected list row**: `bg-surface-2` plus a 2 px left border in accent (`border-l-2 border-accent`).
- **Tags/chips** (e.g. "PDS", report category): `rounded-[4px] border border-line px-1.5 py-px text-[0.6875rem] font-medium text-ink-2`. A hazard colour may appear as a 6–8 px square swatch beside the text, not as the chip fill.

## 6. Mobile (< 768 px)

- Layout widths: 16 px side gutter (`px-4`), no horizontal page scroll. Every grid declares explicit tracks (`grid-cols-1`, `minmax(0,1fr)`) so wide content can't stretch the page.
- **Navigation:** a fixed bottom **tab bar** (`--tabbar-h`, safe-area padded) with the 5 modes (lucide icon + `short` label; a sixth with Professional Mode), and a compact top bar (`--topbar-h`): logo, place and search, report, settings and account. Both in the frame's colours. Page content pads by both heights. From 768 px the rail takes over.
- **Touch targets ≥ 44 px** (`pointer-coarse:` variants are built into Button/Segmented/Toggle). No hover-only affordances; anything revealed on hover must also work on tap.
- **Map-first screens (Severe):** the map fills the space between top bar and tab bar. Controls, warnings and details live in a `<Sheet>`. The radar transport sits just above the sheet peek. Nothing permanently covers more than ~40% of the map.
- Dialogs (search, report composer) are full-height sheets on phones.
- **Professional mode:** at most two panels on a phone, stacked upright and side by side on its side. On an upright tablet the side panel sits under the panels. A panel's name gives way before its product code does (container widths in `pro/pane-header.tsx`).
- Charts: tap-to-inspect works (pointer events) and vertical page scroll is never blocked (`touch-action: pan-y`).
- Test at 360 × 740, 390 × 844, 430 × 932 and landscape 844 × 390.

## 7. Motion

Motion explains change; it doesn't decorate. Use short (150–250 ms) opacity/translate transitions for appearing panels and mode changes, no springy overshoot on UI chrome, and no hover scale. The Sky theme's live sky may animate; `prefers-reduced-motion` turns it static.
