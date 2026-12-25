# path-that-warns, as a patch

The app's change that follows from `../RESULT-PATH.md`: under a warning a storm can be here any minute, and its path names more of the towns it reaches. One commit on main at `27f7fd83`; it also applies cleanly to main at `2e265f21` (2026-12-25, 10 UTC). Nothing here runs by itself.

```
git fetch origin tornado-together
git switch -c path-that-warns 27f7fd83
git show origin/tornado-together:tools/arrival/path-that-warns/0001-Under-a-warning-a-storm-can-be-here-any-minute-and-i.patch | git am
```

- **On 27f7fd83:** types, lint, 7,574 tests and a production build pass. Not run again on 2e265f21.
- **Looked at** with a made-up warning: 390 px, 200 % text, desktop with the card and the town list. Spanish and an old motion line on the version before the rebase, whose words are the same. **Not looked at:** on air.
- **Radar's first load** had 0.1 KB of room left and this needed 0.3. So the path's layer now loads only when a warned storm is moving (`radar-map.tsx`), and Radar starts with 526.3 KB instead of main's 527.9. If that file can't be loaded, the warning, its outline and the place's own line are there, but not the path and its towns.
- Two test files outside this change failed once each on a busy machine and passed alone and in the last full run: `src/lib/auth/password.test.ts`, `src/lib/forecast-load.test.ts`.

**Corrected 2026-12-25, about 12 UTC:** the 200 % pictures were made by enlarging the text with a style. The app tells large text by the browser's own setting (`max-width: 17rem`), and with that it shows less: on Radar one line instead of the whole note. Looked at again that way, the danger and what to do stay on top. But under a storm warning without a radar time that one line says only "Storm tracking", which this patch should have changed and didn't. The reason given for the shorter sentence ("Norman is inside it." out of sight) came from the wrong way of enlarging; the shorter sentence is right all the same.
