# Readers' findings: terrain

Verdict: NOT YET

## 1. (must) If the 3D ground's own file doesn't arrive, the whole Radar page goes down, the tornado warning with it (in ef5f66558 and in the newer tip 216aa2993)

basemap-style.tsx lines 27-28: `const Terrain3dLayer = dynamic(loadTerrain, { ssr: false })`, with no second try and nothing that catches the failure. Before this branch the terrain code sat in the map's main file (3d8e1834f, basemap-style.tsx lines 175-192), so 3D terrain needed no extra file. Tried in a browser on both commits: Boulder inside a Tornado Warning, 3D terrain saved as on, only that one file blocked. Result: 'This page couldn't load. Reload to try again, or go back.', with ChunkLoadError from terrain-3d-layer.tsx. On 216aa2993 I also tried: (a) reloading with the file still missing gives the same page again, and since the 3D setting is saved, every visit fails until the file comes; (b) with the page open and the warning showing, switching 3D terrain on with the file missing makes the page and the warning disappear at once. Tried on the development server, not on a production build. The 3D buildings file is loaded the same way (that is older than this branch), and the new 3D button now puts it one tap away for everybody once zoomed in; I read that one but did not try it.

**What to change:** Load both files the way the app already loads other late map layers: `LayerPart` (src/components/map/layers/layer-part.tsx) or `untilThere` (src/lib/until-there.ts). Then the map stays flat and usable and the file is asked for again. Also let the shading appear when the ground's file fails: `grounded` only becomes true through that file. Add a test in which the import fails and the page stays.

## 2. (must) Commit ef5f66558 does not work with main's MapLibre 6.23.1; the newer tip 216aa2993 cures this, so only that one may be merged

Merging ef5f66558 into main (91c4275ee) gives no text conflict, so nothing warns. But `npx tsc --noEmit` then fails with 8 errors in terrain-tuning.ts lines 45-50: elevationFreeze, _requestedCameraState, transform, _elevationStart, _elevationTarget and applyTerrainChange no longer exist on the camera. There is no fallback. In a browser on 6.23.1: (1) the first step of the rise throws 'camera.applyTerrainChange is not a function' and the ground stays stuck at a chance height (0.0006 in one run, 0.49 in another, instead of 1.5); (2) moving the Height setting to 2 with 3D on takes the whole page down, the tornado warning included. The other private names it uses are still in 6.23.1 (qualityFactor, rttSize, tileSize, releaseAllRTT, meshSize, _meshCache, markTerrainDepthDirty, coverage.exaggeration, resetElevationCache, triggerSymbolPlacement).

While I was reading, the branch was rebuilt on main and force-pushed: its tip is now 216aa2993. There the camera part is rewritten, the names are checked before use with MapLibre's own way as fallback, and terrain-tuning.test.ts is new. I ran it on 6.23.1: types clean, 39 tests in three files pass, the ground rises to 1.5, zoom and a flight work, Height 2 works, no page errors.

**What to change:** Don't merge ef5f66558. Take 216aa2993 or later, after the first finding is cured there.

## Checked

All in a browser with software graphics, on development servers. Unless said otherwise on ef5f66558 with its own MapLibre 6.13; '6.23.1' means the newer tip 216aa2993.

ORDER AND PLACE: compared with the old version (3d8e1834f) by layer order at three views near Boulder: far (zoom 9.3), a mountain slope (12.2) and near (15.3). By picture against the old version only on the dark map; light and satellite by looking at the new pictures. Tornado, severe and spotter warning outlines, fills, the spotter label, the place's dot and the names are in the same places, and the warning layers have the same order. One harmless change: in 3D the storm-track lines now lie under the place names and the spotter label. The dark map is a little lighter in 3D, on purpose; the outlines stay clear.

HEIGHT: at zoom 9.3, 14.6 and 15.2 the branch's height was compared with MapLibre setting the terrain anew: 0 pixels apart near, at most 5 far out. Height falls as planned (1.39 at 14.6, 1.18 at 15.2, 1.14 at 15.3).

TAPS: 1,190 points on the tilted map asked for their warning: always the right ones. The 7 differences were the same warning listed twice. A real click in the part only the tornado warning covers opened the tornado warning, on both versions.

NEW WARNING while in 3D: it appeared in the right order without a reload, on both versions (36 seconds in my slow test on ef5f66558).

3D OFF: terrain, its source and its pictures are gone and the layer order is back, on both. On again: works, no errors.

HEIGHT DATA BLOCKED: the map stands flat with both warnings, roads and names, not black. The button says 'Flat map' and works.

STEPS UP AND DOWN (by reading, plus the branch's tests): they can go down and up again, but each return waits longer, 15 seconds up to 4 minutes, and only at rest. The ground doesn't stay coarse for good, because every rest starts the wait again.

BUTTON: named '3D view' / 'Vista 3D', then 'Flat again, north up' / 'Plano otra vez, con el norte arriba', 'Tilt the map' / 'Inclinar el mapa'. Tapped at 390 and 344 pixels wide: free, 44 pixels, covers nothing needed. In flat Kansas it offers 'Mountains in 3D', which tilts the map and shows no mountains; harmless. In the newer tip that offer is gone from the button and it only says to zoom in. There, under a tornado warning at 390 pixels, the button stands clear of the outline; its line covers the outline's lower edge until closed. At 344 pixels it is hidden while the map is framed on the warning, on purpose.

SETTINGS: turning on 3D switched shading from 0 to 0.5 by itself. Shading can't be set to 0 while 3D is on (by reading).

TESTS: ef5f66558, 4 files, 30 tests pass.

## Not checked

- Storm marks, storm reports and lightning with real data on slopes: only their layer order was read, no storms were on the map. Hospital and airport signs: order only.
- Pictures while the radar loop plays, and at the very moment the quality steps down or up with a warning on the map: the radar pictures were blocked in my tests. The steps are read and unit-tested, not watched.
- Whether the place's dot lags behind the ground during the 0.7 seconds it rises: by reading it may, not measured.
- A real phone or real graphics chip: speed, smoothness and graphics memory were not measured, only that MapLibre's own objects are gone after 3D goes off.
- Taps where aviation areas, outlooks or flood layers lie over or under a warning in 3D, and Broadcast mode's marks.
- Shading going back to its old value when 3D is switched off: by reading only.
- A production build, and whether the app's offline copy would supply the missing 3D file in the first finding: not tried. That finding was seen on the development server.
- The newer tip 216aa2993 was only checked at the points named above; it was not read in full, and light and satellite were not looked at there.
- The full test suite (as asked, single files only).
