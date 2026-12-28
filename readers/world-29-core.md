# World warnings beside the US ones: the server's cache and the order of layers

# Reader: READY

Read at 2c1c7ad62, alone and merged in my own worktree with origin/update-29 at 05cdbc171 (newer than 1eeb4613a, with horizon-29 in it).

**1. cache.ts: no difference found.**
- The old class was our own `src/lib/lru.ts`, used only with a limit on how many entries it holds. So no age limit, byte limit, updateAgeOnGet or dispose was lost. The rest of the file is unchanged.
- About 45 files use it, only through `cached`, `refreshing`, `keepWarm` and `warmFor`.
- My property test compared the class alone, old against new: sizes 1, 2, 3, 5, 17 and 250, 540,000 steps, with contents and order.
- It also compared the whole `cached()`, old against new, as server, server kept warm and browser: 34,990 calls each and about 24,700 loads (3.3 million in the kept-warm run). About 3,300 to 3,500 loads failed in each. It included slow loads, undefined and null values, and the clock set forward and back. Every load, answer and moment was the same.
- The limits of 250 and 2,000 hold. An entry pushed out while it is being loaded again causes one load and gives the new value.
- With "reading refreshes the order" taken out on purpose, the test fails, so it does test something.

**2. Order of layers: holds.**
- Foreign layers go in at `slot-tropical`, all US and Canadian warnings at `slot-warnings` or higher.
- I tested the real `dressStyle` with CARTO and our own map (dark, light, streets; English and Spanish), all 24 load orders, safe colors on and off, terrain on and off, and a US or foreign part arriving late while terrain is on. The foreign layers were always under the US fills, casings, lines, selected warning, watches, TVS, storm track and report marks, and under the new edge drawn over 3D ground and at the horizon. They were always over the radar and under town names.
- With the wrong slot put in on purpose, the test fails.
- In a real browser (dev server, made-up US and Mexican warnings overlapping at Brownsville) the US one was on top with the US list 9 s late, with the foreign one 9 s late, after dark, light, dark, with 3D on, and in Spanish. I looked at two of the pictures.

**3. The US page with the foreign part off, dead or slow: same.**
- Same browser setup. A tornado warning at the place was told after 2.8 s and drawn after 5.1 s with the switch off. It was 2.1 and 3.8 s with error 500, 2.9 and 4.8 s with the line cut, 2.0 and 4.0 s with no answer ever, and 2.4 and 3.9 s with a web page instead of data. Lost or broken shapes did no harm either.
- With the switch off nothing is asked of the foreign part.
- With the US list down, "We can't check warnings right now" stands with the switch on and off.
- Answers of the wrong form are the one exception (first finding).
- `website/lifeboat.html` differs only by two Spanish words and is identical when built anew.

**4. Merge: clean.** Only `ARCHITECTURE.md` and `radar-map.tsx` were changed on both sides. Types pass. 253 test files with 2,298 tests pass (cache, world, hooks, map layers, radar, opening, dictionaries, store, map, weather, app).

**Not checked:**
- Whether the foreign warnings themselves are right.
- Real tiles and real radar pictures in the browser: these were blocked, so "over the radar" comes from the layer test only.
- Satellite, a black and white map, a 3D storm, watches, TVS and hail in the browser; these by the layer test or by reading only.
- 3D switched on and off by the button in the browser. I loaded a page with 3D on; switching was only calculated.
- Flood hatching: by reading only.
- The phone layout in the browser, and the Android and desktop apps.
- How long the server's main thread is held when it receives large foreign shapes from the helper process, and any load test of my own. I only ran the branch's `wait.test.ts`, which passes.
- Production build, lint, and the full test suite.

My worktree, test files and dev server are gone. Nothing was changed in any branch and nothing pushed.

## (misleads a little) An answer of the wrong form from /api/world-warnings takes down the whole Radar page, with the US tornado warning on it

Run in a real browser at Brownsville, TX, with a tornado warning over the place and the switch on (the default). The answers `{}`, `{"sources":null}`, `[]` and a source without `tells`, each with status 200, all ended in "This page couldn't load. Reload to try again, or go back." In three of the four the warning had been on the map and was gone 0.2 to 1 s later. Error: "Cannot read properties of undefined (reading 'find')" in src/components/map/layers/world-warnings-layer.tsx (`data?.sources.find(...)`); `askAgain` in src/hooks/use-world-warnings.ts has the same weakness. In radar-map.tsx the layer is not inside a PanelBoundary, unlike auto-outlook and next-hour a few lines above, and the app has no error.tsx.

Why it doesn't block: today's server never gives such an answer, and error 500, a cut line, no answer, a web page and `null` are all harmless. The page also already fell the same way when I had every other optional question answer `{}` with the world switch off, so the weakness isn't new. It matters later: the Android and desktop apps ask our website for this, so a changed answer would take Radar from installed apps and from pages left open. It only reaches people with one of the twelve countries in view, for example near Mexico or zoomed far out.

**Proposed:** In `ask()` (src/hooks/use-world-warnings.ts), throw when a map or place answer has no `sources` array: it then counts as failed, which the page handles well, for all who use it. Also put `<PanelBoundary name="world-warnings">` around the LayerPart in radar-map.tsx, and around WorldKey in key-panel.tsx and WorldPart in opening/world-part.tsx (with `otherwise` as the fallback). Add a test with `{}`.

## (small) Germany's warnings are gone from the maps in Daily, Professional and Broadcast mode

By reading. `useHazards` (src/hooks/radar-queries.ts) now leaves out `dwd` unless `OLD_GERMANY` is set, and only WorldWarningsLayer sets it, which is mounted on Radar only and not on air. Daily's radar (components/daily/radar-stage.tsx:155) and Professional (components/pro/professional-workspace.tsx:157) use the same `useMapAlerts` and so draw neither the old nor the new German warnings. The comment beside OLD_GERMANY says no version of the app may be without warnings that were there before. US and Canadian warnings on those maps are unaffected.

**Proposed:** Mount the world layer on those maps too, or keep asking for `dwd` wherever it isn't mounted. If it's meant to be so, say it in the comment and in docs/WORLD-WARNINGS.md.

## (small) State and island names lie under a foreign warning's fill

Listed from the finished styles: `place_state` (CARTO and our own map) and `place_island` (our own map) come before `slot-tropical`. Where a foreign shape reaches over the border, its fill (13 percent) and its line lie over a name such as "Texas". US warnings already do the same to these names, by design (dress.test.ts). Towns, roads and all other basemap names stay on top. By reading, the quiet county names share the foreign warnings' slot, so which of the two is on top depends on which loads first.

**Proposed:** None needed for the state names. For the county names, a fixed place in the slot would settle it.

## (small) Within their slot, foreign warnings have no fixed order with hurricane tracks and lightning

By reading. The National Hurricane Center's cone, track and forecast points, lightning and our automatic outlook also go in at `slot-tropical`. Whichever loads last lies on top, so off Mexico a foreign fill or line can lie over a hurricane's cone, or the other way round. Both stay visible, as the fill is 13 percent. US and Canadian warnings, watches and TVS lie higher and are not affected.

**Proposed:** Give the foreign warnings a slot of their own right under `slot-tropical`.

## (small) Near the border, a tap just beside a US storm warning can open the foreign one

By reading `beside()` in src/components/map/layers/use-layer-click.ts: a tap up to 14 px outside a US storm warning's outline opens it only when the tap hit nothing else. Over a foreign fill it now hits that, so the foreign card opens. A tap inside a US warning still opens the US one: the layer looks for `warn-fill` first.

**Proposed:** Don't count `world-fill` as a hit in `beside()`, so that the nearby US outline still wins.
