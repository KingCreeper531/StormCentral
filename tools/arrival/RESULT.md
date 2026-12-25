# Does the storm come when the app says?

Counted 2026-12-25 by RULES.md, code of main at 82624b6c. 240 random moments of 2021 and 2022, 3,000 random places of the lower 48, 7,371 places with a storm line that a radar sees. Ranges are 90%, whole days drawn again. All tables: `results/`.

## The answer
**"11 min: heavy rain here, about 2:28 AM" says too much. The storm usually comes near and brings rain. Heavy rain at the place itself is rare.**

| Of 100 places told "heavy rain here", within 10 minutes of the time told | Told 0 to 15 min | 16 to 30 | 31 to 60 |
|---|---|---|---|
| any rain (20 dBZ) | A 93, B 93 | 16 to 45 min: 84, 85 | 46 to 60 min: 71, 76 |
| 40 dBZ, about 12 mm an hour | 31, 27 | 18, 15 | 14, 12 |
| 45 dBZ | 16, 11 | 8, 5 | 6, 5 |
| heavy by the app's own word on the map (50 dBZ) | 6, 4 | 3, 1 | 2, 1 |

- **It often rains already.** At 58 of 100 of these places some rain was over the place when the line was shown.
- **Even moderate rain (35 dBZ) doesn't come at 65 of 100** within 30 minutes of the time told, where it wasn't there yet.
- **The line isn't useless.** It had announced 68 [60 to 75] of 100 places where 50 dBZ arrived within the hour, and heavy rain is some 65 times likelier there than at any place at any time. As a "may" it is good, as a "here" it isn't.

## Why
1. **The list's 50 dBZ isn't the picture's.** It is the strongest spot anywhere in the storm, often high up. At the very middle of such a storm, at that very moment, the picture reaches 50 dBZ over 4 square km at 16 of 100, 45 at 49, 35 at 90 (14,103 storms).
2. **The corridor is 10 km to each side.** On A, for lines up to 15 minutes, 40 dBZ came at 38 of 100 with the track within 4 km, at 22 beyond 8 km.
3. **Three in ten of these storms are under 50 dBZ in the list,** told for a little rotation or a chance of hail. 40 dBZ came at 5 of 100 of them (A, up to 15 minutes).

## The minutes
Where moderate rain did come within 30 minutes of the time told and wasn't there yet:

| Told | Within 10 minutes of it | So |
|---|---|---|
| 1 to 15 min | A 78, B 77 of 100 | "about 11 min" is fair |
| 16 to 30 min | 60, 61; within 20: 84, 93 | a single minute isn't |
| 31 to 60 min | 44, 50; within 25: 88, 90 | no minute, no clock time |

The middle error is 0: the times aren't too early or too late, only wide. The first light rain comes earlier than told, by 9 minutes in the middle for lines of 16 to 30 minutes and by 20 beyond.

## Rivals, for rain arriving within the hour where it isn't yet
| | 35 dBZ: arrivals announced | announcements wrong | 50 dBZ: arrivals announced | announcements wrong |
|---|---|---|---|---|
| the storm line | 35 | 65 | 68 | 96 |
| the picture moved on as in the last 30 minutes | **46** | **47** | 26 | 61 |
| nothing changes | 0 | | 0 | |

For whether and when it rains, simply moving the picture on is better than the storm line at both. The app has that already in its rain sentence.

## By kind, season and region (35 dBZ wasn't there yet and came by 30 minutes after the time told, of 100)
Alone 19, in a group 43, in a row 46. Summer 42, spring 34, fall 31, winter 31. Southeast 45, South Plains 43, Midwest 38, Rockies and High Plains 36 (139 lines), Northeast 28, West 16. For 50 dBZ no kind, season or region gets above 6. So no group exists for which "heavy rain here" would be right.

## Proposal: the smallest honest change of words
| Now | Then | On what |
|---|---|---|
| "Heavy rain here", any time up to 60 min | **"Storm with rain near you"** (the strength isn't promised) | rain 93 of 100 up to 15 minutes; nothing heavier holds |
| "11 min" and "about 2:28 AM", up to 15 min | **"about 11 min"**, clock time stays | 78 and 77 of 100 within 10 minutes |
| "24 min", "47 min" with a clock time | **"within the hour"**, no minutes and no clock time | rain by 60 minutes at 89 and 90 of 100 |
| (nothing) | up to 15 min and from 55 dBZ in the list, perhaps: "may be heavy" | **not settled:** 52 on A, 45 [36 to 54] on B, needed 50 |

- "Storm near you" alone, moderate rain within 10 km at the time told, was 77 on A and 73 [68 to 77] on B, needed 75: on the edge as well. With "rain" in it, it stands on the 93.
- The order of storms, the map and everything under an official warning stay as they are. **The words for hail and rotation weren't counted.**
- **Where the words stand** (main at 82624b6c): "Heavy rain here" in `lib/opening-tracks.ts:56`; "Strong storm about 2:28 AM" with "arrives in 11 min" in `lib/opening.ts:379` and `:382`; "arrives in about 11 min" for screen readers on a storm's card, `components/radar/storm-detail.tsx:489`. All go by the same time, so they need the same limits.
- The notifications say "Strong storm heading for {place}" (`lib/alerting/extras.ts:334`, `AlertsWorker.java:827`). That promises no rain at the place, so it can stay by these numbers; whatever time goes with it has the same limits.

## Not counted, not shown
- Times on a warned storm's path and for the towns in it (`storm-path.ts`), also up to 60 minutes with clock times. A gap; those storms are stronger and followed by forecasters, so these numbers don't carry over.
- Rain gauges: this is radar against radar. Alaska, Hawaii, Puerto Rico. The years since 2023.
- 40 dBZ was added after A had been seen, before B. The hour's words and the 55 dBZ were chosen on A.
- About 76 of some 11,000 pictures in NOAA's archive are cut short; they count as missing scans.

## Again
`draw.py`, `get_lists.py`, `came.py` (about 11 GB over the line, 45 minutes), then `app.ts` built with esbuild and `--alias:@=<app>/src`, `count.py`, `check.py`. `mrms.py` is main's `research/next-hour/mrms.py`, unchanged. Tests: `test_came.py`, `test_count.py`.
