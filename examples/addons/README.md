# Storm Central add-ons

Themes and plugins are a single JSON file named `stormcentral.json`, hosted in a
public GitHub repository (or gist). Add-ons are data only: colours, looks and map
layers. They can't run code.

## Install one

In the app: **Settings → Add-ons → Install from GitHub**, then paste any of:

- `owner/repo` (reads `stormcentral.json` from the default branch)
- a repository or folder link: `https://github.com/owner/repo/tree/main/my-theme`
- a file link: `https://github.com/owner/repo/blob/main/stormcentral.json`
- a gist: `https://gist.github.com/user/<id>`

Everything in this folder is also built into the app under **Settings →
Add-ons → Featured**, one tap each:

- Themes: Sky (animated, see below), Nord, Paper, Dracula, Solarized Dark and Light, Midnight Blue,
  Forest, Sunset, Ocean, High Contrast, Halloween (`themes/`).
- Plugins (`plugins/`): Rainfall totals (1, 24, 48 or 72 hours), Wildfires,
  Earthquakes, Map boundaries, Earth from space (true colour, city lights,
  sea temperature). After adding one, choose which of its layers to show.

## Share yours

Add the topic **`stormcentral-theme`** or **`stormcentral-plugin`** to your
repository. It then shows up under **Browse community add-ons** in the app
(forks included). The repository must be public, and GitHub's search can take a
few minutes to pick up a new topic; **Search again** in the app checks again.

## Theme format

```json
{
  "type": "theme",
  "name": "Nord",
  "author": "you",
  "description": "Optional, shown in the list.",
  "version": "1.0.0",
  "base": "dark",
  "colors": { "canvas": "#242933", "surface-1": "#2e3440", "ink": "#eceff4", "accent": "#88c0d0" }
}
```

- `"sky": "vivid"` (optional) turns on Storm Central's built-in vivid sky:
  full, saturated animated backgrounds that follow the live weather and time
  of day (sun and moon, drifting clouds, rain, snow, lightning), with
  bright, airy day skies and deep starry nights. With `"sky": "vivid"`,
  `colors` may be empty to keep Storm Central's own light and dark colours,
  as the Sky theme does.
- `"font": "dot"` (optional) sets the big readouts (the current temperature,
  scores), page titles and panel titles in a dot-matrix font with round dots,
  and small labels and timestamps in the monospace font, the type of Nothing
  OS. The font (Doto, SIL Open Font License) ships with Storm Central.
- `"icons": "dot"` (optional) swaps the colour weather artwork for flat
  dot-grid icons in the text colour (lightning in the accent).
- `"corners": "pill"` (optional) rounds buttons, fields and switches off
  fully and gives cards 16 px corners. The Dot Matrix themes use all three.
  Or sizes of your own: `"corners": { "panel": 14, "control": 8 }` (up to 28
  and 20 px).
- `base` is `"dark"`, `"light"` or `"auto"` (light while the sun is up at the
  selected location, dark at night). It picks the basemap, and any colour you
  leave out comes from that built-in theme.
- Colours are hex (`#rgb`, `#rrggbb`, `#rrggbbaa`), or names and sums of them
  (see [Theme API](#theme-api)). Slots:

| Slot | Used for |
| --- | --- |
| `canvas` | Page background |
| `surface-1`, `surface-2`, `surface-3` | Panels, controls, pressed controls |
| `line`, `line-strong` | Hairlines and borders |
| `ink`, `ink-2`, `ink-3` | Primary, secondary and muted text |
| `accent` | Links, focus, active tabs |
| `go`, `caution`, `nogo` | Good, watch and bad states |
| `series-1`, `series-2`, `series-3` | Chart lines |
| `grid` | Chart grid lines |

The menu, the top bars, the storm column, the bars over the map and the
quiet-day column take their colours from these slots too; there is nothing
extra to set:

| Part of the app | With light text on dark | With dark text on light |
| --- | --- | --- |
| Menu, bars and storm column | `surface-1` | `ink` |
| Selected or raised in them | `surface-3` | `ink` with a little `surface-1` |
| Hairlines in them | `line-strong` | `ink` with some `surface-1` |
| Text in them | `ink`, and `ink-2` with a little `ink` | `surface-1`, and `surface-1` with some `ink` |
| Current tab's icon | `accent` | Storm Central's yellow |
| Estimated times | `caution` with a little `ink` | Storm Central's yellow |
| Quiet-day column | a little `series-1` in `surface-1`, text in `ink` and `ink-2` | the same |

- Use solid colours for `surface-1` and `ink`: the page scrolls behind the bars.
- Text needs a contrast of at least 4.5:1: `ink` and `ink-2` on `surface-1` and
  `surface-3`. In a light theme the bars are your `ink`; one paler than about
  `#333333` is darkened there.
- `series-1` tints the quiet-day column: left out, it's the built-in blue,
  whatever your `accent` is.
- With `"base": "auto"` the bars go by your own `surface-1` and `ink`, so one
  set of colours looks the same by day and at night. Set every slot then: what
  you leave out changes with the sun.
- The browser's bar and the Android status bar follow the menu's colour.
- The red and orange of act-now warnings are the same in every theme, and so
  are the radar, warning and outlook colours on the maps.
- A theme with no colours at all, like Sky, keeps Storm Central's navy menu.

## Theme API

More than colours: gradients, gloss, shadows, a page background and a night
version. Write it in the app under **Settings → Add-ons → Make a theme**: you
see it at once on every page, and the app says what it left out and why.

### Colour names and sums

`palette` holds names of your own. Wherever a colour goes, you can write:

| Write | Get |
| --- | --- |
| `"$aqua"` | The colour called `aqua` in `palette` |
| `"mix($aqua, #ffffff, 30%)"` | `$aqua` with 30% white in it |
| `"lighten($aqua, 20%)"`, `"darken($aqua, 20%)"` | 20% of the way to white or black |
| `"alpha($aqua, 60%)"` | 60% solid |

They can stand in each other, and a palette colour can use another one.

### Page and parts

```json
{
  "type": "theme",
  "name": "Glass",
  "base": "auto",
  "font": "humanist",
  "corners": { "panel": 14, "control": 8 },
  "palette": { "main": "#0b74c4" },
  "colors": {
    "canvas": "#dff1fb", "surface-1": "#ffffff", "surface-2": "#eaf5fc",
    "ink": "#0c2f4a", "ink-2": "#2b4a61", "ink-3": "#3d5a70", "accent": "darken($main, 15%)"
  },
  "page": {
    "fill": [
      { "type": "radial", "at": [20, 25], "radius": 80, "stops": ["alpha(#ffffff, 60%)", "alpha(#ffffff, 0%)"] },
      { "type": "linear", "angle": 180, "stops": ["#9fdcff", ["#eefaff", "60%"], "#c8efb4"] }
    ]
  },
  "parts": {
    "panel": {
      "fill": "alpha(#ffffff, 84%)",
      "border": "#ffffff",
      "shadow": [
        { "y": 6, "blur": 20, "color": "alpha($main, 25%)" },
        { "inset": true, "y": 1, "color": "#ffffff" }
      ]
    },
    "bar": { "gloss": 0.2, "blur": 12 },
    "button": { "fill": "lighten($main, 75%)", "gloss": 0.7, "border": "$main" },
    "primary": { "fill": "darken($main, 15%)", "text": "#ffffff" }
  },
  "night": {
    "colors": {
      "canvas": "#04121f", "surface-1": "#0a2236", "surface-2": "#103049",
      "ink": "#eaf7ff", "ink-2": "#a9c9dd", "ink-3": "#86a9bf", "accent": "lighten($main, 40%)"
    },
    "page": { "fill": { "stops": ["#03101c", "#0a3a5a"] } },
    "parts": {
      "panel": { "fill": "alpha(#0a2236, 88%)", "border": "#1d4763" },
      "button": { "fill": "#123a57", "gloss": 0.1, "border": "#2a5f85" }
    }
  }
}
```

`page` is the ground behind everything; on it, sections are cards.

- `fill`: a colour, a gradient, or a list of up to 12 of them, the top one
  first. With see-through gradients you can build bubbles, light and hills.
  - `{ "type": "linear", "angle": 180, "stops": [...] }`; 180 runs from the
    top down, 90 from left to right.
  - `{ "type": "radial", "at": [50, 50], "radius": 120, "stops": [...] }`:
    `at` in percent of the area, `radius` in pixels. Without `radius` it fills
    the area.
  - `stops`: 2 to 8 colours, each alone or with its place, `["#eefaff", "60%"]`.
- `image`: a PNG, JPG, WebP or AVIF under the fill. It has to be on GitHub:
  a file name beside your `stormcentral.json`, or a
  `raw.githubusercontent.com` link. Everybody who wears the theme loads it, so
  keep it small.

`parts` gives a part of the app its look:

| Part | What it is |
| --- | --- |
| `panel` | Sections, cards and page titles |
| `overlay` | Panels over a map |
| `bar` | The menu and the bars along the edges |
| `button` | Buttons and links that look like one |
| `primary` | The main button of a form, and what is picked in a switch |
| `field` | Text fields and lists |

| In a look | What it does |
| --- | --- |
| `fill` | As for the page. Left out, it's the part's own colour |
| `gloss` | 0 to 1: a bright upper half, like polished glass |
| `border` | A colour |
| `shadow` | One or up to 4 of `{ "x", "y", "blur", "spread", "color", "inset" }`, in pixels. `inset` ones stay along the edge |
| `blur` | 0 to 24 px of frosted glass, for `bar` and `overlay` |
| `text` | The words, for `button` and `primary`. Left out, the app takes a colour that can be read |

`night` needs `"base": "auto"`. It takes `colors`, `page` and `parts`; what you
leave out is as by day.

`"font": "humanist"` uses the friendly sans the device has (Segoe UI, Myriad or
Noto Sans).

### CSS of your own

For what the parts don't cover, a theme can carry CSS: a file beside your
`stormcentral.json` (`"css": "theme.css"`), or the text itself, best as a list
of lines. The editor has a box for it. Up to 32 KB, and 48 KB for
all the themes on a device together.

```css
.display-num { text-shadow: 0 1px 0 #ffffff, 0 3px 10px rgb(31 182 255 / 45%); }
.page-section { position: relative; overflow: clip; }
.page-section::before {
  content: ""; position: absolute; inset: 0 12px auto; height: 2px;
  background: linear-gradient(90deg, #ffffff00, #ffffff, #ffffff00);
}
:root[data-theme="dark"] .page-section::before { opacity: 0.3; }
```

These selectors stay the same from version to version:

| Selector | What it is |
| --- | --- |
| `.surface`, `.page-section`, `.page-head` | Cards, sections, page titles |
| `.overlay` | Panels over a map |
| `.on-frame[data-chrome]` | The menu and the bars |
| `.bg-surface-2[class*="radius-control"]`, `.bg-ink` | Buttons, main buttons |
| `.display-num`, `h1`, `h2`, `.note` | Large numbers, titles, small print |
| `:root[data-theme="dark"]`, `:root[data-theme="light"]` | At night, by day |

People install themes of people they don't know, so the app reads the CSS and
keeps only this (the editor tells you what it left out):

- On the app's own things: colours, backgrounds, borders, outlines, shadows,
  the kind of letters and their spacing, padding, gaps, transitions and
  animations. Also `position: relative` and `overflow: clip`. Nothing that
  hides or moves them.
- On ornaments (`::before` and `::after`) also size, place, `transform`,
  `opacity`, `filter`, `mask` and the like. They hold signs but no words and
  can't be tapped. Their `z-index` is -1 or 0; at 0 they lie over plain text, so
  keep them thin or see-through.
- `@media` and `@keyframes`. Your keyframes and your own properties begin with
  `my-`: `@keyframes my-float`, `--my-glow`.
- Pictures only inside the text: `url("data:image/png;base64,…")`. Nothing is
  loaded from elsewhere, and there's no `@import`, `@font-face`, escape (`\`)
  or `!important`.

While a red or orange warning is on the page, or the app says that it can't get
the warnings, the CSS rests. It never reaches the rows of other warnings, or the
maps.

A theme went wrong? Open the app with `?theme=off` at the end of the address,
and Storm Central's own colours are back.

Two things a theme can't do:

- **Change a warning.** Warnings, and the colours on the maps, look the same
  in every theme.
- **Hide words.** Text needs a contrast of 4.5:1 on every spot of its fill,
  whatever shines through. A part that misses it is left out, and the editor
  shows the numbers. Glass needs to be about 80% solid for that.
  Colours set by CSS aren't measured: look at every page yourself.

### From a script

`window.stormcentral.theme` puts colours and themes on from the browser's
console, a user script or a stream tool. It's there as soon as an add-on is
installed or Settings → Add-ons was opened. It takes the same data, with the
same checks, and nothing stays after a reload unless you keep it.

```js
const { theme } = window.stormcentral;
theme.colors({ accent: "$hot" }, { hot: "#ff5a1f" }); // some colours of the theme that's on
theme.try({ base: "dark", colors: { canvas: "#101820" }, corners: "pill" }); // a whole theme
theme.check(myTheme);  // { ok, notes }: what would be left out, and nothing changes
theme.keep();          // keep what is being tried on this device: { ok, notes }
theme.reset();         // back to the theme before
theme.current();       // the theme that's on, as a file
const stop = theme.on((t) => console.log(t?.name)); // each time another one is put on
theme.slots; theme.parts; theme.version; // the names it knows
```

## Plugin format

A plugin adds up to 8 layers to the Radar and Air maps.

```json
{
  "type": "plugin",
  "name": "My overlays",
  "layers": [
    {
      "type": "raster",
      "name": "Tiles",
      "tiles": ["https://example.com/tiles/{z}/{x}/{y}.png"],
      "tileSize": 256,
      "minzoom": 0,
      "maxzoom": 12,
      "opacity": 0.7,
      "attribution": "Source name"
    },
    {
      "type": "geojson",
      "name": "Points or shapes",
      "url": "https://example.com/data.geojson",
      "color": "#ff9f0a",
      "opacity": 0.9
    }
  ]
}
```

- **raster**: an https tile URL with `{z}`, `{x}` and `{y}` (any order, so
  WMTS `{z}/{y}/{x}` works), `{quadkey}`, or (for WMS) `{bbox-epsg-3857}`.
  List each subdomain as its own URL; `{s}` isn't supported. For daily
  imagery, `{date}` becomes yesterday's UTC date (`2026-10-11`) and
  `{date-2}` … `{date-7}` go further back.
- **visible**: `false` to install a layer switched off. People choose which
  layers of a plugin to show under Settings → Add-ons.
- **geojson**: an https URL that allows cross-origin requests. Polygons are
  filled and outlined, lines drawn, points shown as dots.
- **position** (raster only): raster layers sit above the radar and below
  warning polygons. Pictures of the ground (satellite or aerial imagery,
  relief, city lights) would hide the radar there: give them
  `"position": "below-radar"` and they go under the radar and the GOES
  clouds instead.
- **version**: bump it when you change the file. The app's bundled examples
  replace older installed copies of themselves.

The file must be under 64 KB. Users can turn each plugin on or off and set its
opacity under Settings → Add-ons.
