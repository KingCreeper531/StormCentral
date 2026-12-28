# The rule for the TVS triangle, for whoever builds it into the app

**What it does.** The radars' computers find "tornado vortex signatures" (TVS). Most mean nothing: on 104 days of 2026 a tornado was near only 4 of 100. The app draws a pink triangle for each. This rule says which triangles are drawn **smaller and lighter, never hidden,** because NOAA's ProbSevere sees nothing at that storm.

**What the test showed** (`../RESULT.md`, "The next test"): of 2,301 marks the rule made 888 lighter, and none of those had a tornado near. None of the 85 right marks was made lighter. **That is no promise:** the 85 stand on only 22 days. Counted another way it was 1 of 99, and on earlier days with the same ProbSevere it was 3 of 33. So a lighter triangle can be a real tornado, and the words beside it have to leave room for that.

**The rule is frozen.** Nobody changes a number because of how it looks on the map. Whoever wants another rule needs a new test first.

## The rule
A TVS is **lighter** only if all of this holds. In every other case, and whenever something is missing or can't be read, it **stays as it is today:**

1. **It was tested for this kind:** a TVS (not an ETVS), at most 150 km from its radar, a radar in the 48 states, and no other working radar is nearer to it (by more than 0.5 km). "Working": it has a scan in the storm list within 20 minutes of this one, with or without a TVS.
2. **No Tornado Warning** is in effect at the place where the TVS is now. If the list of warnings isn't here or is old, it counts as if there were one.
3. **There is a ProbSevere file** whose own time is at most 10 minutes ago, that can be read, holds at least one storm and calls itself `ProbSevere 3.0`.
4. **In that file no storm within 10 km has a ProbTor of 1% or more.** Either no storm is that near, or all that are have 0%.

**Where the TVS is:** the storm list gives its place at the scan. It is moved with its storm's motion, to now for the warning (2), to the file's own time for ProbSevere (4). A storm too new to have a motion (`motion` is null) takes the middle direction and the middle speed of the storms on the same radar's list that have one, or stands still if none has. That has to be filled in before `rule.mjs` gets the list.

**The first answer holds for 30 minutes** for the same storm (same id, or within 10 km of where the first one has moved to). In that time it may become strong at once, but never lighter. After 30 minutes the storm is looked at anew. **After a restart** nothing is known, so everything on the list stays strong for 30 minutes.

`rule.mjs` is exactly this, without packages, to be taken over or written anew: `decide()` for the whole list, `look()` for one.

## Inputs as the app has them (main, December 28, 2026)

| The rule needs | In the app |
|---|---|
| id, kind, place, time of the scan, radar, distance from it, motion | `StormCell` in `lib/feeds/storm-cells.ts`: `id`, `tvs`, `lat`/`lon`, `time`, `radar`, `rangeKm`, `motion` (`fromDeg` is where it comes from, as here) |
| the newest scan of every radar | the same list, **all** its cells, before `tvsCells()` |
| where the radars stand | `../radars.json` (144 radars of the 48 states), or the app's own table without Alaska, Hawaii, Puerto Rico and Guam |
| Tornado Warnings | the national list of warnings as `lib/rotation-rule.ts` gets it. **Only Tornado Warnings,** and `known` must be true |
| ProbSevere | **new.** `https://noaa-mrms-pds.s3.amazonaws.com/ProbSevere/YYYYMMDD/MRMS_PROBSEVERE_YYYYMMDD_HHMMSS.json` (UTC), a public bucket of NOAA, no key. The newest name comes from the bucket's list with that prefix. Per storm: `geometry` (outline as [lon, lat]) and `models.probtor.PROB` (a number written as text) |

**About the ProbSevere files:** a new one every 2 minutes, there about 2 minutes after its own time. 180 to 360 kB in the middle, up to 1.6 MB, so **the server reads it, once for everybody,** and only when there is a TVS to ask about. The app gets one word per triangle. In autumn 2026 the newest file was older than 10 minutes 0.5% of the time, once for 86 minutes: then all triangles are strong.

## What it must not touch
- **Nothing is hidden,** and the switch for the triangles stays as it is.
- **Only the look of the triangle and its words change.** Notifications, which storm leads the page (`rotation-rule.ts`), the storm list, the order on the map and every warning go on as if the rule weren't there.
- **A lighter TVS must not look like an ETVS:** it stays filled, not open. It stays easy to see on light, dark and satellite maps, and as easy to tap.
- **Several under one triangle:** it is strong if one of them is.
- **It never says "safe".** No green, no "false alarm", no "nothing here".

## The words
Where the triangle is explained, a lighter one says why. A proposal:

> **Why it's smaller:** NOAA's ProbSevere sees no sign of a tornado at this storm right now. It can be wrong. Warnings come from the National Weather Service.

In the key: "Small triangle: rotation the radar detected, but NOAA's ProbSevere sees no sign of a tornado. Not an all-clear".

Not allowed: that no tornado is there, a percentage of our own, or that it has been proven.

## The ten cases
`cases.json`: made up, with radars "AAA" and "BBB" in the year 2031. No real storm and no real day is in it. `node --test rule.test.mjs` runs them; the app's version has to give the same `expect` for each.

| | lighter? |
|---|---|
| 1. The file is good, the nearest storm begins 12 km away | yes |
| 2. The TVS lies in a storm at 0% | yes |
| 3. The storm has 1% | no |
| 4. 0% at the TVS, 12% in another storm 6 km away | no |
| 5. The storm with 20% is near only once the TVS is moved to the file's time | no |
| 6. The file is 11 minutes old | no |
| 7. A Tornado Warning is in effect where the TVS is now, not where it was scanned | no |
| 8. The list of warnings isn't here | no |
| 9. An ETVS, one 165 km from its radar, one nearer to another radar | no, all three |
| 10. Over 36 minutes: lighter, strong at 3%, strong for the rest of the half hour, looked at anew, strong after a restart | as listed |

16 typical mistakes were planted in `rule.mjs`, such as 5 km instead of 10, no motion, or unknown warnings counted as none. Each is caught by at least one case.

## How it was checked
On nine open days of August and September 2025 `rule.mjs` gives the same answer as the frozen program at all 142 marks (37 lighter, 105 strong), with the same ProbTor at each, and picks the same detections as "tested for this kind" (249 of 365). With the app's own storm ids instead of the ones of the test it begins 140 marks, 135 of them the same.

**What differs from the test, always towards strong:** about a third of all detections aren't of the tested kind and stay strong, so fewer triangles get lighter than in the test. A lighter one becomes strong as soon as there is a sign. A file more than 20 minutes away from the scan isn't used. A file of another version isn't either.

## When it has to be switched off
- **When NOAA replaces ProbSevere 3.0.** The files then name another version, and all triangles are strong by themselves. It needs a new test before the name is changed in the code.
- **When a lighter triangle turns out to have had a tornado near,** write it down with day and place, and tell whoever keeps the tests. One is no reason to change the rule. Several are a reason to switch it off.

**Who builds it** shouldn't build or join tornado models. The days of the test are still secret; this page needs none of them.
