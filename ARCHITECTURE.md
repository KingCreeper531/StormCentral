# Storm Central — System Architecture

Storm Central is a Next.js 16 (App Router) application. The browser does the heavy lifting where free APIs allow it (forecasts, radar tiles); a thin server layer proxies, reshapes and caches the feeds that need a User-Agent, shared caching or heavy computation. Community features (accounts, reports, photos) run on an embedded libSQL/SQLite database.

```mermaid
flowchart LR
  subgraph Browser
    UI[React UI<br/>modes · charts · sky] --> Z[(Zustand store<br/>mode · location · units · radar)]
    UI --> Q[(TanStack Query cache<br/>persisted to localStorage)]
    MAP[MapLibre GL<br/>frame-pool radar] --> SW[[Service worker<br/>radar tile cache]]
  end
  Q -- CORS --> OM[Open-Meteo<br/>forecast · air · geocode]
  SW -- tiles --> IEM[(IEM NEXRAD tiles)]
  Q --> API
  subgraph Next.js server
    API[/api routes/] --> C[(Coalescing LRU<br/>stale-if-error)]
    C --> NWS[NWS alerts]
    C --> IEMJ[IEM scan index]
    C --> SWPC[NOAA SWPC Kp]
    C --> USGS[USGS gauges]
    C --> CT[CelesTrak OMM → SGP4]
    C --> SPC[SPC outlook]
    API --> DB[(libSQL / SQLite<br/>users · sessions · posts · media)]
  end
```

---

## 1. State management

State is split three ways, and each kind lives in exactly one place:

| Kind | Where | Why |
|---|---|---|
| **UI and preference state**: active mode, location, units, radar settings, drone profile | `src/store/app-store.ts` (Zustand + `persist`) | Tiny and synchronous. Any component can subscribe to one slice without context re-render cascades. |
| **Server state**: forecasts, alerts, scans, gauges, posts | TanStack Query (`src/hooks/queries.ts`) | Deduplication, background refetch, retries, `keepPreviousData` for flicker-free location changes. |
| **Shareable view state**: `?mode=&lat=&lon=&name=` | URL, two-way synced by `useUrlSync` | Any view can be linked. Sync uses `history.replaceState`, so it causes no router re-render. |

**Hydration safety.** The store is created with `skipHydration` and rehydrated in a client effect, so server HTML and the first client render match. A `hydrated` flag gates every query, which avoids fetching the default location before the user's saved location is restored.

**Modes are projections, not pages.** `src/modes/registry.ts` defines each mode's identity (label, short mobile label, line icon, hotkey, whether it is map-first) and a **polling policy** per feed:

| Feed | Daily | Severe | UAV | Angler | Air |
|---|---|---|---|---|---|
| Forecast (Open-Meteo) | 10 min | 5 min | 10 min | 10 min | 10 min |
| Local alerts | 5 min | **60 s** | 5 min | 5 min | 5 min |
| National warning polygons | — | **45 s** | — | — | — |
| Radar scan index | 2 min | **60 s** | — | — | — |
| Kp / GNSS | — | — | 15 / 10 min | — | — |
| River gauges | — | — | — | 10 min | — |
| Air quality | 30 min | — | — | — | 15 min |

All modes read the same normalised forecast (a columnar struct-of-arrays, stored in SI units), so switching modes never refetches cached data. Hovering or focusing a mode tab calls `prefetchMode()` to warm that mode's feeds, so the switch lands on data instead of skeletons. Each mode is a separate chunk (`shell/mode-parts.ts`): the one about to open is asked for as soon as the first script runs, and the others' code comes in one at a time once the screen in front is done and nothing is loading, but not for someone who saves data or is on a slow connection.

**What the start loads.** The order is the words, the warnings, the temperature and the hours, then the map: Daily asks for the map's code (the largest part of the app) once the warnings have answered. Every page loads what `providers.tsx` and `app-shell.tsx` import, so three things are kept out of it: the validation library (request schemas live in `community-schemas.ts` and `chasers-schema.ts`, for route handlers only), the Spanish words (`lib/i18n/words.ts` loads them for a page in Spanish, which waits for them before it draws or fetches anything; what isn't a page imports `lib/i18n/all.ts`) and the monospaced font.

**Modes.** Mode changes are a short opacity cross-fade. The UI uses one constant accent (see `docs/DESIGN.md`); colour is reserved for data and status, not per-mode theming. On phones, modes switch from a bottom tab bar, and Severe mode's controls live in a draggable bottom sheet.

Units are a presentation concern. Data stays SI and `formatters(units)` converts at render time, so toggling °F/°C is instant and never triggers a network request.

## 2. API polling and caching layers

There are four cache tiers, from the user outward:

1. **TanStack Query** keys round coordinates to about 1 km, so GPS jitter doesn't bust the cache. Refetching pauses in background tabs, and 4xx errors are never retried. Small location-scoped feeds (forecast, air, Kp) are persisted to `localStorage` for 24 h, so a cold start renders the last known conditions instantly.
2. **Service worker** (`public/sw.js`) serves timestamped radar tiles cache-first. They are immutable, so this is safe. The cache is bounded to 4,000 entries and 6 hours.
3. **Server coalescing cache** (`src/lib/feeds/cache.ts`) is a process-local LRU with **request coalescing**: during an outbreak, thousands of concurrent misses for the national warnings feed collapse into one upstream request. It is **stale-if-error**, so a flaky NWS endpoint keeps serving the last good payload. For data nobody acts on within minutes (stream gauges, camera lists), `behindMs` also answers with the older copy at once while the next one loads behind it; the gauges mark such an answer `refreshing`, it is kept nowhere else, and the page asks again 10 seconds later. USGS counts our requests (50 an hour for the whole server without a free key), so refreshing a place asks it for one thing, and after a refusal it is left alone for 5 minutes. Never use it for warnings, storm cells, arrival times, lightning or storm reports.
4. **CDN**: every proxy response sets `s-maxage`, so a deployment behind Vercel/Cloudflare absorbs most traffic at the edge. Cloudflare makes the first visitor after that time wait for a new copy; for the few feeds in `src/lib/server/edge-cache.ts`, none of which matters in danger, it shows the old one meanwhile. Browsers keep a copy for a minute at most and then wait for the new one too, except for those feeds and what no longer changes (the past, an address): with `stale-while-revalidate` on a feed the page polls, each poll would get the answer to the one before. Cloudflare keeps the page itself the same way, but shows an old one for five minutes at most, so a server that is down soon looks down (`next.config.ts`; `vps/setup.sh` adds the cache rules). Each version's files outlive it by three days (`vps/app-deploy.sh`). Feed responses also carry an **ETag**, so a poll that finds the data unchanged gets an empty 304. Location-keyed request URLs are rounded like their query keys, so nearby users share one cached response.

On Vercel, only `main` deploys (`vercel.json` `git.deploymentEnabled`), and a commit that only touches the Shorts, live stream, server setup, website, docs, workflows or native-app folders skips the app's build (`scripts/vercel-ignore.sh`).

Server routes also **reshape** the data. National alerts are filtered to storm-based polygons, enriched with NWS hazard colours, impact tags (PDS / emergency / destructive / observed), a severity rank and a parsed storm-motion vector. USGS series are downsampled to hourly values with computed 24 h change. CelesTrak elements are propagated server-side, so the browser receives about 3 KB of sky geometry instead of about 80 KB of orbital elements plus an SGP4 library.

Each route's logic is a **feed** (`src/lib/feeds/`): fetch, parse, cache, with no dependency on Next.js. The route handlers are one-line wrappers (`feedRoute(alertsFeed)`), and the Android app runs the same feeds on the phone (§8).

**Every hazard polygon** (`src/lib/feeds/hazards.ts`, `/api/hazards`). Besides storm-based warnings, the radar maps draw the rest of the watch/warning/advisory map. The NWS's own WWA map service (`mapservices.weather.noaa.gov`, the layer behind weather.gov's hazard map) supplies zone- and county-based products already drawn as polygons. The NWS API sends those without geometry, so this is the only practical source. Pieces of one product (one per zone) are joined by CAP id and generalised. Asked for every shape at once, that service takes 14 to 40 seconds, so the shapes are **kept** (`held-shapes.ts`): a list without shapes says what's out, and only new alerts' shapes are loaded, the most dangerous first, 4 small requests at a time (at the start, when nearly everything is missing, the whole map in one request as well, in case that's quicker). The storm-based polygons come from the NWS API, in full, and a storm-based alert the API has dropped (cancelled, or replaced by one with a new polygon) is left out at once, though the map service goes on listing it for up to 10 minutes (one replaced by an alert without a polygon stays until the map service has that one). The server refreshes its copy every minute, until 10 minutes after someone last asked for it, and answers from it at once while the list is no older than normal running makes it; otherwise the answer waits up to 3 seconds for the refresh. The browser asks the server first, and does the work itself when the server can't be reached, doesn't begin to answer within 5 seconds, or twice in a row doesn't know what's out. The released apps load the hosted site, so they get its copy too. One built to run on its own (§8) does the work itself: on Android always, on the desktop its own server does, starting without a copy at every launch. Every few minutes the service loads its data anew: for up to half a minute it then answers with an empty list (taken for a failure, never for "no alerts") and its row numbers change (so shapes are asked for by CAP id). While shapes are missing the answer lists them in `missing` and has `nws` in `failed`, and the screen says so. When the list can't be loaded, the last one stands in for 6 minutes, with its time in `asOf`; the screen keeps what it has for up to 15 minutes from that time, and after 10 says that something may be missing. The layer has no text, so these alerts go out **lean**, and the full text is fetched when one is opened (`/api/alerts?id=`). The same feed adds SPC mesoscale discussions and watch boxes and WPC precipitation discussions (from IEM), plus the national warnings of Canada (ECCC's OGC API) and Germany (DWD's WFS). Each source is cached, loaded and drawn on its own, and fails on its own. Every product is categorised (warning, watch, advisory, statement, marine, discussion) with the NWS hazard-map colour. The radar settings pick which categories every radar view draws: the radar mode, the daily preview and every Pro pane share `useMapAlerts`.

**News** (`src/lib/feeds/news.ts`, `/api/news`, `src/app/news/`, `components/news/`; the website's own copy is `website/news.js`). Every story has a page of ours, `/news/read?id=`, and what it may hold follows from whose it is. Our own stories, NOAA's, NASA's, the Storm Prediction Center's outlook (`news-spc.ts`) and the Weather Service offices' picture stories are read whole. An outlet's story shows its headline, outlet, time and the short summary its feed gives, our own story when both name the same storm, or the same fire and its state (`namesEvent`: never a guess), related stories you can read here, and one button to the outlet; its text and pictures are never copied or loaded. `newsList()` keeps places for each kind, so neither our stories nor the outlets' can fill the list. A story without a place keeps its page: `/api/news?id=` finds every one there still is (`freshNews`), and one that is open stays open when a refresh no longer has it (`useNewsStory`). Feed text is parsed into blocks (`news-parse.ts`) and never put in as HTML. A picture (`news-pictures.ts`) is shown only when every part of its credit is a U.S. government body and its address is a government one, or when it is one of ours: `stories/pictures.ts` finds the official map a story is about when it is written and keeps it in three sizes on the stories-pictures branch, which `/api/news/pictures/<name>` hands on. An office's picture is kept only after a look at it (`stories/look.ts`) found no photograph and nobody else's name in it. Each has its size, so nothing jumps while it loads, and loads only near the screen; one that fails leaves its description in its place. Our own words around them (`PICTURE_WORDS`) are translated, stories are not.

Every parser in `src/lib/feeds/parse.ts` is pure and tolerant of both legacy and current upstream layouts (for example, both SWPC JSON shapes). Each one is unit-tested against fixtures.

## 3. Memory-safe radar tile caching and animation

The radar pipeline has four stages:

```
IEM scan index ──► immutable frames ──► MapLibre frame pool ──► playback clock
 (/api/radar/scans)   (lib/radar/frames)   (lib/radar/layer-manager)   (hooks/use-radar-loop)
```

- **Frames are immutable.** Each frame is a RIDGE tile pyramid addressed by scan time, e.g. `ridge::TLX-N0B-202610071423/{z}/{x}/{y}.png`. Its id never changes, so frames are diffed by id, and the service worker can cache tiles forever (bounded by size and age).
- **Pre-buffered layer pool** (`RadarLayerManager`). Every frame gets its own raster source and layer at `raster-opacity: 0`. MapLibre fetches and uploads tiles for zero-opacity layers but skips drawing them, so the whole loop is prefetched into GPU textures at zero per-frame render cost. Animating is then a paint-property flip, with an optional cross-dissolve via `raster-opacity-transition`. No network requests or texture uploads happen on the hot path, so there is no stutter.
- **The newest frame is requested first.** Layers are added newest-first, so the current scan's tiles head the request queue.
- **Smaller reflectivity pictures.** NOAA's national and single-radar reflectivity is asked for as 8-bit PNG (`format=image/png8`), about 60 % smaller than full colour and as quick for the server to make. It always fits the 256 colours; one shade (the green of 26 dBZ, or a weak echo's where there is none) comes back up to a dBZ off, and transparency is the same. Velocity, composite reflectivity and echo tops stay in full colour, because an 8-bit palette changes values people can read there. One tiny test picture per session decides (`noaaTilesUsable`), and full colour takes over if the server refuses the small format.
- **Buffer-aware playback.** The manager tracks per-frame readiness from `sourcedata`/`idle` events. The clock (`nextPlayableIndex`) only advances onto buffered frames, so viewers never see a half-loaded frame. The timeline shows buffer state per tick, the last frame dwells 3.2× longer so "now" registers, and the cross-fade is clamped to 45 % of the frame interval so frames never double-expose at 4×.
- **Bounded memory.**
  - Frames are capped by `navigator.deviceMemory`: 8 frames at ≤2 GB, 12 at ≤4 GB, 20 above, 15 where the browser doesn't say. The setting offers only what fits (`frameChoices`). A new volume scan adds exactly one source and evicts the oldest, freeing its GPU textures immediately, so memory stays flat no matter how long the loop runs.
  - Source `maxzoom` is 8 for the mosaic and 10 for single sites. Beyond that MapLibre over-zooms existing textures instead of fetching new tiles.
  - The map's `maxTileCacheSize: 48` caps each source's off-screen tile cache.
  - Worst case: 20 frames × (≈24 visible + 48 cached tiles) × 256 KB is bounded by design, and typical usage is far lower.
- **Graceful degradation.** If the IEM index is unreachable, the national mosaic falls back to IEM's rolling `-m05m…-m55m` composite layers, which need no index.
- **Discovery-driven product UI.** Available products and tilts per site come from IEM (`operation=products`), so the UI never offers a tilt or dual-pol product the radar isn't producing.
- **Future radar, extrapolated** (`lib/radar/nowcast.ts`, run in `nowcast.worker.ts`, driven by `hooks/use-nowcast.ts`; what the page needs of it is in `nowcast-view.ts`, so only the worker loads the Stormy programs). On the device, with no server involved, so it also works in the Android app:
  1. The worker draws the newest reflectivity scan and the one ~15 minutes before it onto a Web Mercator grid over the view, plus a 15 % margin, up to 768 px across. It uses the loop's own tiles, or one WMS image for NOAA. Drawing is nearest-pixel, so palette colours stay exact.
  2. It turns the colours into an echo-intensity proxy and block-matches it (in Stormy, below) on a grid coarsened to ≥ 2 km pixels: 24 px blocks, ±14 px search, a sub-pixel parabola through the best match, and blocks without texture rejected.
  3. It cleans the vectors: a 3×3 median, inverse-distance fill for blocks without echoes, and the mean motion when the field disagrees with itself.
  4. Semi-Lagrangian advection traces each pixel back along the field, one 10-minute step further per frame, to make +10 … +60 minute PNGs that fade slightly with lead time.

  These frames are MapLibre image sources in the same frame pool, after the live scans, marked green on the timeline. The HRRR model frames (orange) pick up after them. The forecast is redone for each new scan, or when the view moves a quarter of its size or zooms ¾ of a level. The previous set stays up until the new one is ready. It's reflectivity only, and silently absent when there's too little echo, a scan's tiles didn't load, or the browser has no `OffscreenCanvas` in workers. Echoes keep their strength: no growth, decay or initiation, which the toggle says.

**Stormy** (`lib/stormy/`, guide in [docs/STORMY.md](docs/STORMY.md)) is the app's own small language for the loops over millions of numbers. `npm run stormy` compiles each `lib/stormy/kernels/*.stormy` to a committed `.ts` file that holds WebAssembly with SIMD and plain JavaScript with the same answers, bit for bit. `runtime.ts` uses the JavaScript when WebAssembly is blocked, missing, too old for SIMD, or fails halfway. It lets go of an instance whose memory grew over 16 MB, and of a smaller one after 5 seconds without work. Browsers allow WebAssembly only because of `'wasm-unsafe-eval'` in the content policy (`next.config.ts`). The compiler never runs in the app. Written in it: the radar files' bzip2, velocity unfolding, NROT, the debris probability, the levels of worked-out sweeps, and future radar's block matching and frames. All of them run in the workers.

Overlays (warnings, storm tracks, SPC outlook, radar sites, spotter reports, AQI heat raster) are null-rendering React components that insert into named **z-order slots**: invisible marker layers created on map load. Stacking is therefore deterministic regardless of mount order, and radar renders beneath the basemap's place labels. Selections from map clicks go to React state and render in overlay panels (a bottom sheet on phones); user content is never injected into map popups as HTML.

The **satellite map** (`satellite-map-layer.tsx`, a toggle in the radar's layers and each Pro panel's settings) puts cloud-free pictures of the ground in place of the plain basemap: EOX's Sentinel-2 cloudless 2016 mosaic (10 m, worldwide, CC BY 4.0; the USGS imagery is sharper over the US but serves solid white tiles just across the borders). MapView records the style's own layer ids when it loads; the imagery goes just above the basemap's background, and the basemap's area fills (land, water, parks, buildings), which would cover it, are hidden while it's on (by the map style, below). Its borders, roads and labels stay above, and nothing of ours is touched. Plugin imagery marked `"position": "below-radar"` goes into the `base` slot, under the GOES clouds and the radar.

**Map style** (`lib/map/style.ts`, `components/map/basemap-style.tsx` and `map-style-controls.tsx`, `store/map-style-store.ts`). One look for every map, set under the radar's layers or in Settings:
- **Basemap**: dark, light (both following the theme on "auto") or streets: CARTO's dark-matter, positron and voyager, or MapTiler's with a key. Changing it rebuilds the map like a theme switch.
- **Restyling the basemap**: its layers are sorted into groups by the data they draw (OpenMapTiles `source-layer` and the classes and admin levels in their filters), not by id, so both providers work. `basemapOps` works out every managed paint and layout value from a copy of the layers taken at load. Turning a choice back off restores the basemap as it was, and the dark basemap's near-black land and water and the satellite map's hiding and white labels go through the same function. The person can choose:
  - country, state and county lines (colour, width ×0.5–3);
  - highways only or every road (with a road colour);
  - each kind of label, and label size;
  - water and land colours;
  - parks and buildings.
- **Presets** (`lib/map/presets.ts`, `map-presets.tsx`): built-in ones (Standard, Chaser, Broadcast, Terrain, Minimal, Light) and up to 20 of the person's own. Saving under an existing name replaces that preset. Your own preset is shown as picked over a built-in one with the same style.
  - **Sharing**: a style travels as a share code holding only what differs from the default, as base64url JSON. A link to the hosted app (`NEXT_PUBLIC_APP_URL`, so links from the apps work) carries it as `?mapstyle=`.
  - **Opening a link** (`hooks/use-map-style-link.ts`) applies the style, saves it as a preset, and removes the parameter from the address. Pasting a link or code works too.
  - Everything read from a code goes through `normalizeMapStyle`, and names are plain text.
- **What CARTO's newer styles leave out** (`lib/map/style.ts`): state lines below zoom 6 (their filter is widened, the tiles have them), a picked road colour below zoom 10 (roads are only outlines there, which take it until their fill starts), and the names of airports and peaks (two layers of our own over the same tiles, under the basemap's names). A border's soft outline never takes the picked colour or width.
- **County lines when zoomed out**: the basemap's tiles only carry them from zoom 9. On "always", lines for the whole US are drawn below that zoom: the borders between counties of the same state, from the Census Bureau's 1:10M boundaries via us-atlas, built into `public/vendor/us-county-lines.json` on install (`scripts/vendor-county-lines.mjs`, ~150 kB gzipped, fetched only when needed).
- **Terrain**: AWS's open Terrarium elevation tiles (to zoom 12) feed a hillshade under the water, borders and roads, and, on the radar map only (`allow3d`), MapLibre 3D terrain:
  - The tiles are cleaned on their way to MapLibre (`lib/map/elevation.ts`, `components/map/elevation-protocol.ts`): the sea floor is held at the sea's surface, and single wild values at the shores of reservoirs are replaced by the ground around them.
  - The shading (`lib/map/shading.ts`) leaves flat ground alone. MapLibre counts slopes as up to 6 times steeper when zoomed out, which made plains look like hills; the lights stand so that nothing under a slope of 1.5% (zoom 6) to 4% (zoom 11) is shaded. A light map gets shadows, a dark one lit slopes, and the satellite map a little of both.
  - Turning it on turns on the shading too (50%, see "Settings that need another" below), unlocks tilting and turning up to 60° (right-drag, two fingers, Shift with the arrow keys) and adds a sky.
  - While it's on, the zoom buttons have one more (`hooks/use-map-tilt.ts`, `TiltButton`): an arrow to the north that lays the map flat, and "3D" on a flat one to tilt it again.
  - Turning it off levels the map, gives the shading back as it was and locks tilting and turning again.
  - A map that starts with 3D on is created tilted, so the first fly to the location keeps the tilt.
  - Pro panels stay flat: their decoded radar is a 2D custom layer that wouldn't drape over terrain.
- **Settings that need another** (`lib/needs.ts`): turning one on turns on what it can't be seen without, and turning it off gives that back as it was unless the person changed it since. What is there already is left alone. A store lists its needs (`NEEDS` in `lib/map/style.ts`: 3D terrain needs shading; `RADAR_NEEDS` in `lib/radar/needs.ts`: storm tracks need warnings, future radar needs reflectivity or the mosaic, and those stay when it goes off) and makes its changes through `changeWithNeeds`; what was borrowed is saved with them, and syncs with the map style, so turning it off on another device gives it back too. When only the needed setting goes off, the other keeps the person's choice and its switch is drawn hollow with what it waits for (`Toggle`'s `waiting`); a switch that can't work here is greyed out with why (`blocked`). `normalizeMapStyle` does the same for a style saved, shared or synced with 3D on and no shading.

**Broadcast mode** (`/broadcast`, `components/broadcast/`, `lib/broadcast/`, `store/broadcast-store.ts`). The radar view as a clean feed for streaming or recording, on a page of its own: the radar has no button for it, so visitors don't land in on-air graphics by accident; Settings links to it, and leaving opens the radar. The page renders `SevereMode` with `studio`, which always shows the stage. The app's chrome is hidden: a `data-broadcast` attribute on `<html>` zeroes `--rail-w`/`--topbar-h`/`--tabbar-h`, hides elements marked `data-chrome` and the zoom buttons, and the radar view drops its panel, dock and map padding.
- **Graphics** follow the 24/7 stream's look and warning colours (`stream/overlay.ts`, `stream/plan.ts`), with the person's own name, tag line, logo (shrunk to a 256 px PNG on this device) and accent colour: the station bug, the clock with the active-warnings counts, the lower third (a warning picked on the map with a countdown to its end, else the scene or the view) and the warnings ticker. Official tornado, extreme wind, severe thunderstorm and flash flood warnings only, each once.
- **Scenes and tours**: saved views to step through or play as a tour; dragging the map leaves the scene.
- **Controls**: a bar that hides itself while on air and comes back when the pointer moves or on a tap (phones, where it stays 5 s). It wraps to fit a phone's width, so its way out is always on screen.
- **Export**: the loop export takes an `overlay` that draws the same graphics into every frame (`lib/broadcast/canvas.ts`) in place of the caption bar, with HD (1280 px) for video.

**Drawing on the map** (`lib/draw/shapes.ts`, `components/draw/`, `store/draw-store.ts`). A telestrator on the radar map and in broadcast mode:
- **Shapes**: pen, line, arrow, circle and text, pinned to map coordinates so they stay on the storm when the map moves. Strokes are simplified (Douglas–Peucker in screen pixels) before they're saved; arrowheads are icons turned by the line's on-screen bearing.
- **Input and history**: an overlay takes the pointer only while a drawing tool is picked, and the "move" tool hands the map back. Undo and redo keep 50 steps; the shapes, colour and width are kept on the device.
- **On the live stream**: moderators and developer accounts (`isPresenter`, reported by `/api/auth/me`) can put their drawing on the live stream. While it's on, each change goes to `/api/live-drawing` (one database row, stale after 6 hours) a moment later.
- **The stream's page** is opened with `scl_draw=1`. It reads that drawing every two seconds, and `window.stormcentralDraw` takes the director's own marks: on a warning scene, a ring on the storm where its TIME...MOT...LOC puts it now and an arrow to where it will be in 30 minutes (`stream/plan.ts annotateWarning`).
- **Validation**: everything from outside goes through `cleanShapes`, which allows only known kinds, the palette's colours, bounded sizes and plain text.

**Custom layers** (`lib/gis`, "Your layers" in the radar's layers and the Pro inspector) are GRLevelX placefiles, KML and GeoJSON that people add by link or from a file (`store/gis-store`; a file's text is kept under its own key). All three parse into one kind of GeoJSON feature with flat style properties, drawn by one set of map layers per placefile threshold (`gis-layers.tsx`): fills under the warnings, lines, points, icons and text above the radar; a click shows the item's hover text in a small card. Links load straight from the source when it allows cross-origin reads, else through `/api/gis` (SSRF-checked: public addresses only, redirects re-checked, 5 MB, served as plain text or an image); the Android app reads them natively. Placefile icons are cut from their sheets with the hotspot on the point (and their offset drawn into the image, since MapLibre can't offset icons per feature); sheets with no transparency lose their black background, and a sheet that can't be read shows pins. Spotter Network's plain coloured dots become person badges coloured by the age of each report, with heading arrows, and a legend (`lib/gis/symbols`, `symbol-art`). Phone numbers and emails never reach the hover text, so they can't end up on screen or the stream. Live links are hidden while looking at the archive.

## 4. Science modules (all pure, all unit-tested)

| Module | What it does |
|---|---|
| `astro/*` | Sun and moon ephemerides, refraction, twilight crossings, moon phase/illumination, solunar major and minor periods |
| `science/wind` | u/v vector math, bulk shear and veer, log-height wind interpolation |
| `science/atmosphere` | Magnus dew point, LCL, BKN/OVC ceiling estimate, density altitude, water-temperature estimate |
| `science/pressure` | Met Office/WMO 3-hour tendency terms |
| `science/dop` + `gnss` | SGP4 propagation, look angles, GDOP/PDOP/HDOP/VDOP |
| `science/storm-motion` | Parses NWS `eventMotionDescription`; projects storm tracks and computes an ETA corridor |
| `science/scores` | UAV flyability (encodes 14 CFR 107 visibility and cloud-clearance minimums) and angler Bite Index, each explaining its factors |
| `science/air` | EPA AQI (2024 PM2.5 breakpoints), NAB pollen scales, cleanest outdoor window |

## 5. Auth and community security model

- **Passwords:** Node's built-in scrypt (N=2^15, r=8, p=3), self-describing encoded parameters, `timingSafeEqual`, and a dummy verification for unknown users so response timing can't enumerate accounts.
- **Sessions:** a 256-bit opaque token in an `HttpOnly`, `SameSite=Lax`, `__Host-` cookie (production). Only its SHA-256 is stored. Sessions are sliding (30 days, extended in the second half of their life), and expired sessions are purged opportunistically.
- **CSRF:** every mutating route requires `Origin` to match `Host`, in addition to SameSite.
- **Rate limits:** sliding-window limits per IP and per account for login (stuffing and spraying), registration, posting, verifying and commenting.
- **Uploads:** client re-encodes photos to ≤1600 px WebP, which drops metadata. The server **does not trust the client**: it sniffs magic bytes, strips JPEG APP1/APP13/COM, PNG text/eXIf chunks and WebP EXIF/XMP chunks (fixing VP8X flags and the RIFF size), and serves media with `nosniff` and a sandboxing CSP.
- **Privacy:** report coordinates are rounded to about 1 km unless the user opts in to precise GPS.
- **Confirmed by NWS** (`src/lib/nws-match.ts`, `src/lib/server/nws-sync.ts`): a report whose kind, place (within 15 km) and time (the NWS event up to an hour before posting or half an hour after) match one of the NWS's Local Storm Reports (IEM's archive, the storm-reports feed) is marked confirmed, keeps that report's type, size, place and time, and counts as 5 confirmations toward its author's rank. The match runs after posts and activity requests (`after()`), at most every 10 minutes per server instance, over the last day's unconfirmed reports, so there is no cron job or secret. The author hears about it through report activity notifications.
- **mPING** (`src/lib/mping.ts`, `src/lib/server/mping.ts`): with `MPING_TOKEN` set (mPING grants tokens on request), the composer offers "Also send to NOAA's mPING" for the kinds mPING takes, with mPING's detail (hail size, wind damage, flood type, precipitation or visibility type). After the report is posted, the server sends mPING the type, the time and the same rounded position everyone sees, never the name, and keeps mPING's id. The ids for each type come from mPING's own description list (cached a day) by name, so nothing hard-codes them. Without a token nothing is offered or sent.
- **CSP:** an allow-list of the upstream origins the browser talks to directly (scripts, frames and fonts stay on it), with images and connections also allowed to any HTTPS host so map plugins can add their own tiles; plus `frame-ancestors 'none'` and `object-src 'none'`.
- **Without the database**, radar, warnings and forecasts still work, so `/api/health` reports it beside `ok` (`database`, `src/lib/db/status.ts`) and never in it. Asking the address starts at most one look at the database a minute, after the answer has gone out. The daily check (`shorts/health.ts`) fails on a dead one.
- Cascading deletes are explicit (batch) because libSQL's connection pool doesn't guarantee `PRAGMA foreign_keys` per connection.
- **Roles:** built in by username (`MODERATORS`, `DEVELOPERS`, `WARNGEN_ISSUERS`, `TRUSTED_SPOTTERS` and the lists in `auth/session.ts`), or given in the app on the moderation page's Roles panel (`user_roles`, `lib/server/roles-repo.ts`): Trusted Spotter by any moderator; WarnGen and Moderator only by those in `MODERATORS`; never your own. A moderator role given in the app is read with each session, so taking it away works at once; Trusted Spotter badges read a set cached for 30 seconds.
- **Spotter warnings (WarnGen, §9):** members only. Listing them requires a session (401 otherwise), so they never reach the public. Issuing takes the WarnGen role, given by a moderator named in `MODERATORS` on the moderation page or by username in `WARNGEN_ISSUERS` (Trusted Spotter alone isn't enough); `WARNGEN_MIN_REPUTATION` can open it by confirmations instead (0: every member). Moderators and developers always can. Issuing is rate-limited (8 per 15 minutes) and capped at 6 active warnings per spotter. The server re-validates every field: the polygon's size, corner count and self-intersection; the product's criteria; and place names as plain text. Only the issuer updates a warning; the issuer or a moderator cancels it. A suspended account's warnings are hidden like its reports.
- **Storm chasers (live positions):** opt-in, off by default, per device (Settings → Account: share for 1, 4 or 12 hours). While it's on and the app is open, `ChaserBeacon` watches the GPS and sends `PUT /api/chasers` at most every ~50 s, sooner after a 300 m move, never within 20 s (the server takes one update per 15 s per account). Only signed-in members can list positions (401 otherwise, `private, no-store`), with blocked people (both ways) and suspended accounts left out. The server keeps just the latest fix per person, rounded to ~10 m, in `chaser_positions`: no history. A position leaves the map 15 minutes after its last update and is deleted when its window ends (at most 12 hours), when sharing is switched off, on sign-out, and with the account. The switch belongs to the account that turned it on: signed out, or with someone else signed in on that device, it goes off. The map layer (Storm chasers, off by default) polls once a minute only while it's on and the tab is visible. A chaser can link their YouTube channel or live video (checked by `parseStream`: YouTube addresses only); their card then has Watch live, and the map labels them LIVE while that stream is live.
- **Live storm chaser streams** (`src/lib/chaser-streams.ts`, `src/lib/server/chaser-streams.ts`, `/api/chaser-streams`, the radar's Chasers tab): which storm chasers are live on YouTube, to watch in the app. The list is a hand-checked set of chaser channels plus `CHASER_CHANNELS`, plus the channels linked by chasers sharing their position right now (only the links are read, never the positions). Each channel's public RSS feed gives its newest videos, and one YouTube Data API `videos.list` call (1 quota unit per 50 videos, `YOUTUBE_API_KEY`) says which are live; handles become channel ids once a week. The response is public YouTube data, cached two minutes in the server and the CDN, so it stays far under YouTube's 10,000 daily units and costs Vercel one run per two minutes. Without a key, the tab lists the channels to open on YouTube. Streams play in a `youtube-nocookie.com` embed (CSP `frame-src`). Spotter Network positions aren't used: its terms don't allow redistributing them without an agreement.

**Notifications** (`lib/alerting/`, `components/alerts/`, `/alerts`, and `AlertsWorker.java` for Android with the app closed).
- **Places** (`watch.ts`): the selected location counts only while "Watch my selected location" is on, or for a custom alert set to it. When it's within a kilometre of a saved place, only the saved one is watched. The briefing and rain are for one place (`homePlace`): the selected location while it's watched, else the first saved one.
- **Rounds**: warnings every 2 minutes, the other notifications every 5, custom alerts every 30. `roundKeys` names the settings each round goes by, and a round whose settings changed runs about a second later. One open tab does the checking, the others follow its settings.
- **What a switch needs**: turning on any notification or custom alert turns on Notify me, and with no saved place Watch my selected location too (`alertNeeds` in `store/alerts-store.ts`). Turned off again, the others say what they wait for.

**Settings and several tabs** (`store/shared-storage.ts`). Every tab holds its own copy of the settings, so every save writes only what the tab changed since it last loaded or saved them, laid over what is stored by then (`sharedSettings`, around `persist`'s options). Alerts, colour tables, chaser sharing, units, clock, time zone and language also follow a change made in another tab at once. The place, mode, map view and theme stay each tab's own while it's open, so an on-air window isn't changed from another one.

**Settings sync** (`lib/sync/settings.ts` and `client.ts`, `hooks/use-settings-sync.ts`, `components/settings/sync-panel.tsx`, `/api/settings`). Settings follow a signed-in person between the desktop app, the web and the Android app; the released apps load the hosted site, so they share its accounts. It's turned on per device under Settings → Account.
- **Sections**: each section is one saved store, read and written as it sits in local storage. Applying settings from the account rewrites that saved state and rehydrates the store, so its own `merge` checks everything that arrives.
- **What travels**: app preferences, map style (with what 3D terrain borrowed) and presets, colour tables, the Pro workspace, saved places and custom alerts, themes and plugins, custom layers from links, and broadcast graphics.
- **What stays on each device**: the location and mode, the person's Google key, the notifications master switch (it depends on that device's permission), file layers, the broadcast logo, and chaser sharing.
- **When it syncs**: changes go up 2.5 s after they settle. The account is read when the app opens, comes back into view, and every 5 minutes.
- **Conflicts**: a device keeps a copy of the settings both sides last agreed on, and joins its own changes since with the account's (`mergeChanges` in `lib/merge.ts`): setting by setting, and places, alerts and presets one by one by their id. Only a setting both changed goes to the later change. A device says which of the account's settings it joined with (`seen`, their stamp); when another device got there since, the server answers 409 with the newer ones and it joins again. Each device stamps a change with the time it first happened, not when it's sent, and the server clamps stamps to at most 5 minutes ahead of its clock. Turning sync on asks which settings to keep when the account already holds different ones.
- **Server**: the account keeps one `user_settings` row (128 kB at most, known sections only), deleted with the account.

## 6. Rendering the sky

`WeatherBackground` computes the **true solar altitude** at the selected location (refreshed every 5 minutes) to pick night, astronomical, nautical and civil twilight, golden hour or day palettes. All palettes fall to true black at the bottom (OLED-friendly, text-safe). On top of that:

- Motion-driven cloud blobs scaled by cloud cover and pushed by the real east–west wind component.
- A Canvas2D precipitation engine: one batched path per frame, DPR capped at 1.5, particle budget scaled to screen area and to both WMO intensity and measured mm/h. Wind sets the rain slant.
- Procedural lightning for convective codes, plus fog banks and twinkling stars.

The loop parks when the tab is hidden, pauses under immersive map modes, and renders a single static frame under `prefers-reduced-motion`.

## 7. Testing

`npm test` runs Vitest across astronomy (validated against real 2024 moon phases and a Chicago solstice sunset), wind and pressure science, scoring, DOP, storm-motion ETA, radar frame/playback/layer-manager logic (with a mock map), upstream parsers, image metadata stripping, password hashing, chart geometry and a schema-drift test that runs every table through Drizzle on a database created from the bootstrap DDL. A registry test checks that every feed route is also available to the Android app's in-app dispatcher, so the two can't drift apart.

## 8. Desktop and Android apps

```
                 ┌─ web ──────► next build ──────────────► Node host / Vercel
src/ (one app) ──┼─ desktop ──► standalone server ─► Electron (desktop/) ─► NSIS installer, Store .appx, macOS .dmg
                 └─ mobile ───► static export ────► Capacitor (android/) ─► APK
```

`BUILD_TARGET` in `next.config.ts` selects the output; `scripts/build-native.mjs` drives the native builds.

**Windows (Electron).** `desktop/server.mjs` runs the `standalone` Next.js server in an Electron utility process, bound to `127.0.0.1:47613`. The port is fixed so the UI keeps one origin, and with it its localStorage and query cache, across launches. Because the app's own server runs locally, every feature works offline from any hosting, including accounts: the SQLite database lives in the user's app-data folder, outside the install directory that updates replace. Running on loopback HTTP needs two server settings. `SESSION_COOKIE_SECURE=false` drops the `__Host-`/Secure cookie, which plain HTTP can't carry. `ALLOWED_HOST` pins the Host header for writes, so a DNS-rebinding page can't reach the local database. The window is sandboxed with context isolation and no Node integration, navigation is locked to the app's origin (other links open in the default browser, outlets' news stories in a window of their own, below), and only geolocation, notifications, clipboard-write and fullscreen permissions are granted. electron-updater checks GitHub Releases on launch and every 4 hours, downloads in the background, and asks before restarting.

**macOS (Electron).** The same shell as one universal (Apple silicon + Intel) `.dmg` for macOS 13 or newer, built without an Apple Developer ID: ad-hoc signed (`mac.identity: "-"`; an unsigned arm64 app won't open) and not notarized, so the first launch needs System Settings → Privacy & Security → Open Anyway. Squirrel.Mac only installs Developer ID–signed updates, so instead of electron-updater, `desktop/release-check.mjs` checks the latest release on launch and every 4 hours and offers the .dmg, like the Android app. Release builds are hosted and leave the server out (its native module is built for one architecture). The shell adds the Mac app menu, stays in the Dock when the window closes, and shows the temperature as text beside a template icon in the menu bar.

**Android (Capacitor).** A static export can't include route handlers, cookies or server-rendered pages. Its build uses `pageExtensions: ["tsx"]`, which drops every `route.ts` along with pages named `*.server.tsx` (profiles and moderation). `getJson()` sends `/api/*` requests to `lib/native/local-api.ts` instead, which runs the matching feed in-process with `CapacitorHttp`, the platform's HTTP stack. That way NWS, SPC, USGS and CelesTrak work despite missing CORS headers, and the NWS User-Agent can be set. The cache keeps CelesTrak elements in localStorage for 6 hours, which honours CelesTrak's re-download etiquette across app restarts. GNSS needs SGP4 in the browser, so `lib/science/sgp4.ts` imports satellite.js's pure-JS modules directly, bypassing its WASM entry. The spotter network needs the shared database. `COMMUNITY_ENABLED` is false in this build, which hides its entry points. The web view runs edge-to-edge, and the layout pads its fixed chrome with `env(safe-area-inset-*)`. The app checks the latest GitHub release at most every 6 hours and offers the new APK.

**Other sites' pages in the apps** (`src/lib/native/outside.ts`, `OutsideLink`). An outlet's story opens without leaving the app. On Windows and Mac that is a window (`desktop/outside.mjs`) with the page and, above it, a bar of ours with its address, a way back and a button for the person's own browser. The page has no preload and so no bridge, runs in a session of its own that is gone when the app quits, gets no permissions, downloads or WebGL, and loads https only and nothing from this computer or the home network, where the local server answers (`outside-url.mjs` decides, tested on its own). On Android it is a Custom Tab (`OutsidePagePlugin.java`): the phone's own browser on top of the app, which shares nothing with the web view. On the web, and in apps from before 0.8, which don't have either, the same link is an ordinary one.

**Hosted mode.** Release builds load the hosted site (`STORMCENTRAL_URL`, https://app.stormcentralwx.com by default): Electron loads the URL, Capacitor uses `server.url`. Every user shares one spotter network, and web changes reach the apps on deploy, without a new release. Local builds without it run standalone as described above. When the site doesn't load (no signal, or a VPN or private DNS that can't look it up), Electron shows its own offline page, and Android shows `public/offline.html` through Capacitor's `server.errorPath` instead of the WebView's error page, whose dark text is invisible on the app's black background. When the backup server (`STORMCENTRAL_BACKUP_URL`, Vercel by default, allowed to open inside the app) answers and the main site doesn't, often a VPN or private DNS that can't look the address up, it opens the backup by itself; with neither, it explains, retries, and opens the app once the site answers. A server opened in the last 20 seconds that sent the app back is passed over, so it can't bounce. `build-native.mjs` writes both addresses into it. Capacitor's bridge only reaches the main address, so on the backup the app runs as the website does; the app's user agent carries `StormCentralApp` (`inAppWebView()`), which keeps the website-only "get the app" banner away.

**Releases.** `.github/workflows/release.yml` checks the code (typecheck, lint, tests). It then builds the installer on Windows and smoke-tests the bundled server's native database module there, builds the universal `.dmg` on an Apple silicon runner (checking it holds both architectures, is ad-hoc signed and starts), and builds the APK on Linux. For a `v<version>` tag matching `package.json`, it publishes one GitHub release with `StormCentral-Setup-<version>.exe`, its blockmap, `latest.yml` (the electron-updater feed), the Microsoft Store package (`.appx`), `StormCentral-<version>.dmg` and `StormCentral-<version>.apk`, deletes all but the two newest releases, and republishes the GitHub Pages download site (Windows and Android files).

The builds need no signing keys: without them the APK is signed with the shared development key in `android/app/`, and the Windows installer isn't code-signed. The settings a fork can give the workflow are listed at the top of the file.

## 9. Professional mode

An AWIPS II / CAVE-style workspace, off by default (**Settings → General → Professional mode** adds the **Pro** mode, hotkey `6`). It lives in `src/components/pro/` and `src/lib/pro/`, and loads as its own chunk like the other map modes.

```
ProfessionalWorkspace          sync bus (zustand/vanilla) + pane registry + tool actions (React context)
├─ ProToolbar                  layout 1×1 · 1×2 · 2×2 · 3×3, radar site, tool, loop transport (Zulu clock)
├─ Pane × 1–9                  one MapLibre map each
│  ├─ FrameSource              per product kind: site (useRadarLoop) · decoded L2/L3 · mosaic · MRMS · other countries · server · satellite
│  ├─ ProFrames                RadarLayerManager frame pool, stepped by the sync clock
│  ├─ CameraSync, CursorSync   imperative subscriptions: jumpTo / crosshair transform
│  ├─ WarningsLayer (all hazards + spotter warnings), StormCellsLayer, ToolOverlay (A–A′, vector, TOA fan), WarnGenOverlay, ToolClicks
│  └─ PaneHeader               product, tilt, opacity, overlays; frame time written to the DOM
├─ side panel                  SoundingPanel (SkewT + Hodograph) · MeteogramPanel · CrossSectionPanel · StormToolsPanel · WarnGenPanel · IbwInspector / AlertDetail
└─ ReadoutHud                  lat/lon, ground height, range/bearing, every pane's value, model fields
```

**State.** Settings that should survive a reload (layout, each pane's product/tilt/opacity/overlays, site, frame count, speed) are a persisted Zustand store, `src/store/pro-store.ts`. The fast-changing shared view is a separate **vanilla** store, `src/lib/pro/sync.ts`: camera `{lng, lat, zoom, source}`, the loop `timeline`/`index`/`playing`, the time-basis pane's buffer status, and the cursor. Panes subscribe to it outside React and apply changes straight to MapLibre, so panning a 3×3 layout or stepping the loop renders no React components. Only the small widgets that display these values read them through `useProSync`, and the frame clocks write their text node directly.

**Several monitors.** Any panel, and the analysis panel (sounding, cross-section, storm tools, WarnGen, warning inspector), can be popped out into a window of its own (`/pro-window?view=p2` or `view=panel`), the way AWIPS spreads across three or four screens. The windows stay one workspace over a `BroadcastChannel` (`lib/pro/link.ts`, same origin only):
- The camera and cursor go both ways, tagged with the pane that moved them, so nothing echoes. So do the loop index and play state.
- The timeline comes from the workspace, whose time-basis panel (the first one it still shows) sets it.
- The Pro store's shared settings and tool state go both ways, and so do the analysis tools' points.
- A new pop-out says hello and the workspace sends it everything. Pop-outs then report every two seconds, so the workspace leaves their places empty with a "Bring it back" button, and takes a panel back when its window closes or goes quiet. Only the workspace runs the loop clock.

In the desktop app, a pop-out opens on a monitor other than the workspace's, filling it the first time and where it was left after that. Pop-outs hide, show and close with the main window. In a browser it's an ordinary window to drag across.

**The guide (optional).** The toolbar's Guide button opens a reference in the side panel (`guide-panel.tsx`): the basics, every product and tool (what it shows, how to read it, what to look for), how-tos and a glossary, all searchable. From there an optional tour (`pro-tour.tsx`) walks through the workspace, highlighting each part by its `data-tour` attribute and skipping any that aren't on screen. Nothing opens by itself, and Settings → Professional mode can hide the button. The content lives in `lib/pro/guide.ts` as translation keys; its tests check that every product and tool has an entry, that every string has Spanish, and that each tour stop names an element the workspace marks.

**Meteograms** (`lib/weather/meteogram.ts`, `charts/meteogram.tsx`, the Meteogram tool). For the Sounding tool's spot: every model side by side, or one ensemble as a plume. Both come from Open-Meteo, called from the browser:
- **Models**: one forecast request carries all eight models (ECMWF IFS, GFS, ECMWF's AIFS, HRRR, ICON, GEM, NOAA's AI GFS, NAM 3 km), so showing or hiding one is instant.
- **Ensembles**: the ensemble API, one ensemble and one variable at a time (ECMWF ENS, GEFS, ECMWF's AI ensemble, ICON EPS, GEM, MOGREPS-G). The chart draws every run faintly, the 10th–90th percentile band and the mean.
- **Variables and coverage**: precipitation is drawn as the total from now. A model or ensemble that doesn't carry a variable at that spot is greyed out or says so. The model names, run lengths and variables were checked against the live API; GraphCast no longer returns data there, so the AI models are AIFS and NOAA's AI GFS.
- **Requests**: `past_hours` is paired with `forecast_hours`, because Open-Meteo ignores `forecast_days` alongside it.
- **Display**: colours are the validated `--color-series-1…8`, a fixed one per model, and the table under the chart lists the same numbers every six hours.

**Spatial sync.** A move event that carries user input (`originalEvent`) is published with the pane's id; the other panes `jumpTo` it. Programmatic jumps carry no input event, so they're never re-published, and there's no echo loop or "who leads" logic.

**Temporal sync.** AWIPS-style time matching: the first radar pane is the **time basis** (marked `TB`) and the loop steps through its scan times, waiting on frames that pane hasn't buffered. Every pane shows its newest frame at or before the clock (`frameAt`), so products that scan at different times (super-res reflectivity, IEM dual-pol, 2-minute MRMS, 10-minute GOES) stay on the same moment. Satellite frames are stamped with the loop time they pair with (scan time + GIBS latency).

**Decoded NEXRAD** (`lib/pro/nexrad/`). Products the tile services don't carry are read straight from NOAA's Open Data buckets on AWS, which are public and CORS-open:
- **Level III** (`unidata-nexrad-level3`, a few KB per file, about 5 minutes behind the scan): CC, ZDR, HC and KDP at all six published tilts, reflectivity and velocity above 0.5°, digital VIL and enhanced echo tops. On every device.
- **Level II** (`unidata-nexrad-level2`, 2–20 MB per volume, about 11 minutes behind): any cut of the volume up to 19.5° for Z, V, ZDR and ρHV. Desktop only.
- **Real-time Level II** (`unidata-nexrad-level2-chunks`): the volumes the archive bucket doesn't have yet, published as they're scanned in chunks of about 120 radials (`KTLX/893/20261020-181800-001-S`: volume number 1–999 in a cycle, scan start, chunk number, Start/Intermediate/End). Concatenated in order, the chunks so far are an ordinary Archive II file, so the same decoder reads them and reports whether the requested cut is complete. `liveVolumes` finds the volume being scanned once (the gaps in the cycle of volume numbers narrow it down, the scan times decide), then polls with two small listings; finished volumes are cached. Each poll decodes the newest volume's chunks again until the cut is complete (`liveJob` keeps that decode from then on, and earlier partial decodes are dropped). The lowest tilt is complete about a minute after its scan starts, instead of eleven.

The decoders are our own, with no dependencies: `bzip2.ts` (in Stormy), `level3.ts` (packet 16 digital radials, per-product scaling from the threshold halfwords) and `level2.ts` (Message 31, with the cut list from the VCP in Message 5, and the legacy Message 1 of volumes from before 2008). `volume.ts` opens a volume while it downloads: it unpacks each record as it arrives, stops the download when the requested cut is complete (the lowest tilt takes about an eighth of the file), and goes on from there with a range request when another tilt or the whole volume is asked for. Gzipped files from the older archive are downloaded whole. Of a volume being scanned it loads only the chunks the cut needs. The available npm decoders don't cover the dual-pol Level III products and need Node's `Buffer`. Tests check them against MetPy, value for value, on real KTLX files in `__fixtures__/`.

Decoding runs in a pool of Web Workers (`decode.worker.ts`; everything about one volume goes to the same one, which keeps the last four volumes it was asked for, and more while they're under 36 MB together, so another tilt or product doesn't download them again), which hand back the compact sweep and a colour per raw level. The map draws it on the GPU (`sweep-layer.ts`, a MapLibre custom layer): each sweep in the loop is uploaded once as integer textures (levels as gates × radials, the colour table, a 0.1° azimuth → radial lookup), and a fragment shader takes every screen pixel back to the radar's polar grid by 4/3-earth beam geometry (great-circle distance and bearing, then slant range for the sweep's elevation) and reads the gate under it. Gates stay sharp at any zoom, nothing is rendered to an image or encoded, and stepping the loop only rebinds textures. The frame pool sends frames that carry a sweep (`RadarFrame.sweep`) to one such layer per panel and everything else to raster sources, and the cursor readout reads the exact gate value from the same sweep (`levelAt`, the shader's math on the CPU).

**3D volume** (`lib/pro/volume3d.ts`, `lib/pro/isosurface.ts` and `lib/pro/volume-points.ts` with their worker, both in Stormy: `lib/stormy/kernels/surfaces.stormy` and `points.stormy`, `components/pro/volume-panel.tsx` and `volume-canvas.tsx`, a Pro tool on devices that take Level II). Every tilt of the radar's newest Level II volume around a clicked spot, in 3D:
- **Decoding**: `parseLevel2Volume` decodes every cut of a moment in one pass. The single-cut decoder shares its code and still stops at its cut. A repeated angle (SAILS) keeps its first scan, unless that one was cut well short. The worker's `l2volume` request returns the sweeps, and the client keeps the last two volumes.
- **Surfaces** (the default): the volume is resampled onto a regular grid around the spot (as wide as the view up to 120 km, every 0.5 km up to 60 km wide and 1 km past that, every 0.5 km up to 18 km): each column takes every tilt's gate at its 4/3-earth beam height, blends between tilts by height (gaps over 4 km stay open, each tilt covering half its beam's depth), and is smoothed 1-2-1 across. Marching cubes then builds a closed shell at each of up to three reflectivity thresholds, with normals from the field's gradient. The case table is worked out at load time from face rules (ambiguous faces cut each in-corner off on its own, the same from both sides), so shells have no holes. Optional velocity shells at ± a speed (inbound green, outbound red) come from the velocity volume the same way; the worker dealiases it (`nexrad/dealias.ts`) once, when it arrives. All of it runs in `isosurface.worker.ts`, which keeps the volumes it was sent: about 0.02–0.04 s for four shells and velocity (0.05–0.08 s the first time). The page takes the box and the colours from `lib/pro/surface-look.ts`, so only the worker downloads the program.
- **Points**: each gate at or above the threshold within the circle becomes a point in a local km frame around the spot, at its 4/3-earth beam height above sea level. Gates and radials are thinned evenly past 600,000 points. Where the tilt above also has echo at the same place, the gap is filled at beam-depth steps with blended values (on by default; gaps over 4 km stay open). They're made in the same worker (0.01–0.03 s), or on the page if it can't. Both views follow the sliders without a signal: only the volume has to be downloaded.
- **Drawing**: a small WebGL 2 renderer (no 3D library) draws the shells lit (ambient, diffuse from over the viewer's shoulder, a little shine; their insides darker), solid ones first and see-through ones back faces outermost first, then front faces innermost first; or gate-sized square points with depth. Plus:
  - the ground, its grid, county lines (the map's own file), the circle and the surfaces' box;
  - a height axis at the corner furthest left on screen, in both units, and a height grid on the far walls;
  - the model's 0 °C and −20 °C levels (`freezingLevels` from the Open-Meteo sounding; not shown for the archive) as see-through sheets;
  - a cut-away plane (east or north side, or the top) that hides everything past it;
  - labels and a north arrow on a 2D layer above.
- **Controls**: drag to orbit, right/Shift-drag or two fingers to pan, wheel, pinch or the buttons to zoom, keyboard too. Heights can be exaggerated ×1–5 about the ground. It redraws only on change. A button saves the view as a PNG.
- **Readouts**: the panel lists the highest echo shown and the top of the 50 dBZ core against the −20 °C level, and the surfaces' grid. It can expand over the panels, or move to another window with the side panel.

**Colour tables** (`lib/pro/palettes.ts`, `store/palette-store.ts`, a panel's settings): decoded products can be drawn with a built-in alternative (classic NWS reflectivity, plasma, green–red or blue–orange velocity) or an imported GRLevelX palette.
- **Import**: `.pal` files are parsed into legend stops: `Color` gradients, second colours, `SolidColor` bands, `Color4` alpha, `RF`, and velocity units converted to knots.
- **Recolouring**: the worker colours each sweep in the standard scale; for another table the main thread recolours its levels once per sweep and table (`sweepColors`). Those frames get a new id, so the GPU layer uploads them afresh. The legend and readout use the same scale, and values stay exact.

**Damaged and incomplete volumes.** Feeds drop radials, cut volumes short and occasionally hand over corrupt records, especially on busy severe days. The decoders lose only what's damaged:
- bzip2 checks every block's CRC, so a corrupted download that still parses can't come out as plausible-looking radar.
- A record that fails to decompress loses its wedge of radials and the rest of the volume still decodes. A bad message (a data block pointing past its end, nonsense gate counts or word sizes) loses that radial. A radial whose gate geometry or scaling disagrees with the sweep's is dropped. All of it is counted in `damaged`.
- A file cut short (a dropped download, a volume still arriving) gives what arrived, marked incomplete.
- In the azimuth lookup, gaps up to 1.5° (a dropped radial or two) are filled from both sides. Wider ones (a lost record, a sweep still being scanned) stay empty rather than smearing the nearest radial around the circle.
- A volume without the requested cut, or one that fails outright, is left out of the loop, and the loop plays the frames it has.
- A decode stuck for two minutes, or a worker that crashes, replaces the worker pool, and the jobs it held are retried later.
- The GPU layer skips a sweep it can't hold, catches its own errors (one bad frame can't stop the map drawing), and uploads again after the WebGL context is lost and restored.

**Cursor sampling** for tile products: the tile services return rendered PNGs, not data, so values are read back from colour (`lib/pro/sample.ts`). The tile under the cursor is fetched once (LRU of decoded tiles), and the pixel is matched to the closest point on the colour scale that drew it, interpolating between stops. NOAA's scales (`lib/pro/scales.ts`) were sampled from its own legend images and pinned to their printed values (reflectivity, super-res velocity with range folding, echo tops); IEM's tiles use the radar mode's legends. These values are shown as approximate (≈).

**Lightning** (`lib/server/glm.ts`, `GET /api/lightning/flashes`): every GOES GLM flash of the last 15 minutes from GOES-East and -West, read by the app's own server straight from NOAA's open data on AWS, so it needs no Pro data server.
- Each 20-second `GLM-L2-LCFA` file is fetched once per server and read with jsfive, a pure-JavaScript HDF5 reader. Its flashes are dated at the middle of its 20 s.
- Each satellite is used on its own side of 106°W, so a flash both see counts once.
- The map asks for its view widened to whole 10° squares (answers cached 30 s) and draws a plain white bolt with a black outline per flash. Where bolts would overlap, the newest wins.
- If the flashes can't be had, it shows nowCOAST's strike-density grid itself, ~8 km squares in nowCOAST's colours. The grid doesn't say where in a square the strikes were, and a bolt per square lined up in rows that looked like strikes.

**Pro data server** (`pro-server/`, optional). Some products need channel math or GRIB2 decoding on files too big for a browser:
- GOES Day Cloud Phase Distinction, Nighttime Microphysics (night fog) and IR Sandwich from raw ABI bands.
- MRMS hail size (MESH), rotation tracks and VIL.

A small Python service renders them on a schedule (satpy for the RGB recipes, GRIB2 decoding for MRMS). It publishes `index.json` plus Web Mercator PNGs, and runs on a small server (`pro-server/README.md`). Memory stays flat over long runs: the freed heap goes back to the OS after every frame, everything it keeps (frames, flashes, files seen) is pruned as it goes, and past a memory limit it restarts itself cleanly between cycles. The app uses Storm Central's own server, `https://pro.stormcentralwx.com` (`DEFAULT_PRO_SERVER` in `lib/pro/server.ts`), so every user has the products with no setting anywhere; a panel says when the server can't be reached. A build can name another with `NEXT_PUBLIC_PRO_SERVER` (the `PRO_SERVER_URL` variable in the release workflow), or turn it off with `off`. Without a server the products are left out of the product menus, like Level II on phones, and a saved panel showing one switches to the nearest product that works.

**Other countries' radar** (`lib/radar/intl.ts`). Outside NEXRAD coverage, national weather services' own composites serve CORS-open WMS or XYZ tiles: Canada (ECCC GeoMet, 1 km North American composite, 6 min), Germany (DWD), Finland (FMI), the Netherlands (KNMI) and Japan (JMA's high-resolution nowcast, observed frames only), each verified from a CI runner. `/api/radar/intl` lists each source's times, from WMS capabilities, JMA's time list, or the fixed grid for services whose capabilities are slow to build. In the radar mode they sit under NOAA's radar and are **time-matched** to the loop: each loop frame shows each source's latest scan at or before it, within two scan intervals. Only sources whose coverage is in view are fetched, and raster sources carry `bounds`, so no tiles are requested outside it. In Pro they are products of their own ("Radar (other countries)"), stepped by the same loop clock. Agencies that need an API key (Météo-France, the Met Office, AEMET) or publish only HDF5 files (SMHI, DMI, MeteoSwiss) aren't included.

**Spotter WarnGen** (`lib/warngen/`, `warngen-panel.tsx`, `warngen-overlay.tsx`). A WarnGen-style editor for the built-in spotter network, never the public or the NWS:
- **Pick the storm.** Click it on any pane ("drag me to storm"), then again on another frame to track it, or type the motion in. The pick is carried forward to the present along its motion.
- **The polygon.** Drawn the way AWIPS WarnGen draws it: a box that starts just behind the storm and widens down the projected track for the warning's duration, or an octagon for a stationary storm. Corners can be dragged on any pane, midpoints dragged to add a corner, and corners right-clicked or double-clicked away.
- **Products.** Tornado, severe thunderstorm, flash flood and snow squall warnings, and significant weather advisories. Each takes its IBW tags: source, hail size, wind gust, tornado possible, and a damage threat including PDS and emergency tiers. The editor enforces the NWS criteria; for example, a severe warning needs 1-inch hail or 58 mph wind.
- **The text.** Generated like a WarnGen product (bullets, HAZARD/SOURCE/IMPACT, call to action, `LAT...LON` and `TIME...MOT...LOC`, IBW tags). Towns come from reverse-geocoding points inside the polygon. The text is headed and signed as an unofficial spotter-network product, and is regenerated from the stored fields in each viewer's time zone.
- **Storage and display.** Warnings live in the `spotter_warnings` table with per-year numbers and can be updated (revisions) or cancelled. Every radar view draws them for signed-in members, dashed and labelled "SPOTTER". They open in the same detail panel as NWS alerts, with an unofficial banner.

### Still not covered

| Gap | Why | Path |
|---|---|---|
| Raw GRIB2 in the browser (HRRR native levels, RAP) | No practical browser decoder for JPEG2000/CCSDS-packed fields | Add them to the Pro data server ([ecCodes](https://confluence.ecmwf.int/display/ECC) / `cfgrib`), or keep using Open-Meteo |

## 10. Radar archive

The radar views can look back at any minute since 1995. One app-wide time, `archiveAt` in the app store (not persisted, shared as `?at=2013-05-20T20:00Z` by `useUrlSync`), switches every radar view from live to that moment; `null` is live. `lib/radar/archive.ts` holds the range check (`archiveTime`), wall-clock conversion for the picker (times are entered in the location's zone, like every other time on screen) and the list of notable storms.

| Data | Source | Back to |
|---|---|---|
| National mosaic | IEM's composite tiles (`ridge::USCOMP-N0R-…` until about 2010, N0Q since), listed by `radar.py` with `end` | 1995 |
| Warnings in effect | IEM's storm-based warning archive (`sbw.geojson?ts=`); county-based before October 2007 | 1995 |
| Storm reports | IEM's local storm reports (`lsr.geojson?sts&ets`) | mid-2000s |
| Level II volumes (Pro) | `unidata-nexrad-level2` on AWS: gzipped `AR2V`/`ARCHIVE2` files with Message 1 radials before 2008 | 1995 |
| Level III products (Pro) | `unidata-nexrad-level3` on AWS: N0Q/N0U and dual-pol from April 2020, super-res N0B/N0G from February 2022 | April 2020 |

The feeds take the time as a parameter (`/api/radar/scans?end=`, `/api/storm-reports?end=`, `/api/alerts?at=`) and, once it has settled (an hour; a day for storm reports, which keep arriving), are cached for a day (`archiveMaxAge`). Their hooks stop polling. Archived warnings (`parseIemWarnings`) come out as the same `WeatherAlert`s as live ones, with tags and rank from the shared `impactTags`, and their text loads from IEM's product archive when opened.

- **Radar mode** shows the national mosaic only (IEM's single-site tiles aren't archived), the warnings then in effect and the storm reports of the hours before. Layers with no archive (cells, outlooks, satellite, lightning, other countries, cameras, chasers, spotter reports) are hidden while looking back, and the archive time stands in for "now" in every relative time. The timeline carries an archive button; while looking back, a strip above it shows the time, steps an hour either way and returns to live.
- **Professional mode** reads each product from its own archive: `FrameSource` passes the time to the loaders, which list the AWS buckets up to it (`listLevel2/3(…, until)`). The lowest tilt of reflectivity and velocity comes from Level III too (the live tiles have no archive), falling back to N0Q/N0U before 2022; before April 2020 a desktop reads those panels from the Level II volume instead, at the panel's tilt. Products with no archive (MRMS, the Pro data server, satellite, other countries) say so in the panel (`archiveNote`). Volumes from before 2008 don't carry the radar's location, so jobs pass it from the site table. Model soundings and cross-sections stay current, and WarnGen is live only.

