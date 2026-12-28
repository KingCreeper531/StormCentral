# Readers' findings: first-seconds

Verdict: READY

## 1. (should) A link made while the place has no name tells whoever opens it that a tornado warning is at THEIR place

Seen in a production build of the branch. A newcomer opened /?mode=daily&lat=35.3400&lon=-97.4900&name=My+location, with a test tornado warning at that point. The page was headed "My location" and said "Take cover now. Your area is inside the warning area." The same link with name=Moore, OK correctly said "Moore is inside the warning area." The person who opened the link never gave their own position.

Cause: use-url-sync.ts viewQuery writes the stored word "My location" into the address, and urlLocation takes it back as the place's name.

The fault is on main too (use-url-sync.ts is not changed). There it needed a name that took longer than 1.5 s (question) or 4 s (search, settings), or that never came. Since 84ac762c9 the address says "My location" after every tap until the name comes: 0.3 s here, 8 s when I held the name back 8 s, for good when it failed.

**What to change:** In viewQuery, leave `name` out while it is "My location". In urlLocation, treat a generic name (isGenericPlace in lib/spotter-rank has the test) like no name, so the coordinates are shown. The second part also cures links already sent, and a restored tab at an old position.

## 2. (should) A place whose name didn't come is called "My location" for good, also when it is saved

Browser test: I blocked both naming services and tapped "Use my location". The place was stored as {lat 35.34, lon -97.49, name "My location", source "gps"}. I then let the services answer again and reloaded. The place was still "My location", and the page never asked for a name again (1 request in all). The follower doesn't ask either until the phone is 2 km away: a test with a fix 1.5 km off and a working name service left it unnamed.

A place saved in that time keeps the word too: addPlace stored {name: "My location"}. By the code (engine.ts:167) its notifications then read "Tornado Warning: My location", also when the person is somewhere else by then. In Spanish the word stays English there.

The never-named case is older than this batch. New is that every place starts without a name. Closing or reloading the app before the name comes, or a notification check (1.5 s after the change) that beats the name on a weak line, now leaves the word behind where the old code still waited.

**What to change:** When the app opens, when the connection is back, or on the follower's next fix, ask for the name again if the place is from GPS and still called "My location". When a place is saved without a name, give it its name once it's known, or its coordinates until then.

## 3. (should) The layers of somebody's plugins stay off the map for the whole visit when their file misses once

Browser test with an installed plugin (a tile layer, switched on) and Radar opened: the plugin's tiles were asked for. Then I let the file with plugin-layers answer 502 during the map's start, as when our server restarts. The bundler asks 3 times in quick succession, then nothing more: 0 plugin tiles and no further request in the 32 s I watched, with a connection the whole time. Nothing on the map says so, and the plugin's switch is on.

Cause: map-view.tsx Plugins uses usePart(loadPluginLayers), which tries again only on the browser's "online" event, and `failed` isn't looked at. On main this code came with the map's own file, so it couldn't go missing alone. It also concerns our own wildfire layer, which the fire and smoke panel installs as a plugin. The add-ons' store itself is asked for until it's there (late-store uses untilThere).

**What to change:** const loadPluginLayers = untilThere(() => import("./layers/plugin-layers").then((m) => m.PluginLayers)); the same helper the store uses.

## 4. (small) A second tap on "My location" is dropped when the first one's name arrives in between; a sync at that moment loses the name

Both reproduced with the real hook in vitest.

(a) First fix at 35.2217,-97.4451, name still on its way. A second tap, then the name arrives, then the second fix 5 km away. locate() gives false, the place stays at the first spot, and the search stays open without a word. The name's arrival replaces the place object, and `dropped()` compares objects.

(b) First fix, then settings from the account are taken over (takeSettings on the app store) while the name is on its way. The place keeps "My location", because cleanLocation makes a new object and `location === here` is false.

Both need close timing. With following on (the default), the follower should put (a) right once the phone is 2 km or more from the first spot.

**What to change:** Compare the place by latitude, longitude and source instead of by object, in `dropped()` and before the late name is set.

## Checked

I read both changes and what they touch (late-store, late, addons-store, providers, theme-boot, sync, use-geolocate, follower, address, alert checks, saved places, service worker). I made one production build of 3089bc7ac and drove it in Chromium with test warnings, and ran 31 existing tests in 5 files (all pass).

(1) Themes, plugins, sync
- Installed dark theme with own colors, dot icons and round corners, while the app setting is "light" and the system is light: the look is right from the first paint and never changes, by a log of every change on <html>.
- With the late files blocked for 9 s, the theme stays and what is stored is untouched.
- Without a connection, from the kept app: the theme is there, and every page file the visit had loaded was kept (all but a web worker's).
- No write before reading: the store reads what is saved in the same step in which its code arrives.
- Sync brings the add-ons' store with it before it reads or sends anything (by reading).
- Second tab: a theme installed in another tab doesn't show in a tab that already has the store's code until it's loaded again. The store follows no other tabs on main either. Nothing stored was lost.
- Large text, contrast and reduced motion: I found nothing about them in the parts that now load late (by reading).

(2) Place and question
- Warning at the found place: the block was there 0.3 s after the place was set. With the name held back 8 s it was there just as soon, as "My location", and it stayed when the name came.
- The example's place never led with a red block of its own.
- Title, address and the place button's label (where the keyboard focus goes) are put right when the name comes. By the code the widget, the tray and the push registration follow too.
- A place picked by hand while the position is being found wins.
- Position refused: the right words, and typing comes first.
- Question ignored: shown at about 0.6 s, the map about 0.5 s later. On a slowed phone (4x slower processor, 1.6 Mbit/s): question at 4.4 s, map at about 9 s. It never covered a warning line, also at 600 px height with a warning at the example's place.
- Been here without answering: asked again, no wait for the map. Closed: not asked again. Link to a place: no question, no wait.

Also seen, harmless: android/app/build.gradle has the background-runner line twice (left by a tool), which changes nothing in the build.

## Not checked

Real phones, Safari and Firefox, the Android app and its widget, and the Windows, Mac and Linux apps: only by reading. A real signed-in account syncing between two devices: only by reading and the existing tests. A real screen reader: I only looked at where the focus goes and what the button is called; whether "My location" turning into "Moore, OK" is read aloud is unproven. Real notifications and the push server. A theme that follows the sun, and themes in Broadcast mode or pop-out windows. The Spanish page. How often the name really takes longer than a second in the field. The other changes in this batch (airports, river gauge, map words).
