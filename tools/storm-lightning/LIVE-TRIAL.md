# Lightning: a live trial nobody sees

A plan, written 2026-12-25. Nothing is built, nothing runs, no code for the app. The frozen version (`final/`) stays as it is.

**What for:** the check days were counted from an archive. Live, files come late, break off or don't come at all. The trial asks whether the same numbers come out then, and how often there is none. It does **not** ask again how good they are: one day is far too little for that.

## Before it starts
1. **The keeper of the days must say yes.** Nothing of 2026 may be opened, and a live day is one. Either the keeper frees the days of the trial, or it starts in January 2027. Days of the trial are used up afterwards.
2. **Where:** a machine like the one that made the counts, not the owner's server: 0.9 GB for one run on one core, 1.6 GB on four, about 180 MB an hour. It must stay on for the whole trial; if it is switched off in between, the gap is written down as a gap of ours, not of the files.

## How it runs
- **Every 5 minutes, a run for the whole country,** with the files that are there at that second. 288 runs a day. The check days had 12 moments a day at even hours, so other minutes are new and are shown apart.
- **Written down for each run:** when it began and ended, memory, MB; for each file its own time, when it was first seen, and whether it was whole; the reason when there is no number; the chances.
- **40 minutes later** the ground network's grid says what came.
- **A day later, the twin:** the same moments made again from the archive with the unchanged `look.py`. Live and twin must be the same.

## When something is missing
**"No number now", never a low one.** Missing or more than 15 minutes old radar or strokes: no number. On the open and check days a missing satellite or MRMS chance didn't stop the count, so a chance came out all the same. How good it is then was never counted by itself. **So live the rule is stricter: without the satellite's flashes there is no number either.** Tried on purpose, once for each of the six kinds of files: taken away, cut off in the middle, 20 minutes old.

## What it must reach (one week is better than a day; a day is the least)
| | Goal | From the archive |
|---|---|---|
| Runs that end within 60 seconds | 99 of 100 | 9 to 17 s on one core, right beside the archive |
| Moments without a number | at most 6 of 100; the longest gap is told | 4 of 100 on open days, 3 of 100 on check days |
| Radar file seen after its own time, middle | under 2 minutes | 46 to 84 s |
| The same for strokes | under 3 minutes | 2 minutes |
| Places where live and twin differ by more than half a point | under 1 of 1,000 | |
| A missing file that gave a number all the same | **0** | |

Missing one is no small thing to be explained away: it is repaired in the live part, never in the frozen version, and the trial starts again.

**Printed, not judged:** first strokes seen beside the MRMS chance as it is and moved along, and said and came. The check days: 19, 32 and 43 of 100; at most 4.0 points off.

## In which season
In winter there is little lightning. A trial now tells about files, seconds and gaps, not about storms with half the country lit up, when a run takes longest. So **two parts:** a week in January 2027 for the technique, and at least 20 days with lightning from April 2027 on for the counts. Only the second can show that live is as good as the check days.

## What may ever be said with it
It misses 57 of 100 first strokes. So it may say "lightning is likely soon", **never "no lightning"**, never "all clear", and nothing at all when it has no number. "Likely" at the earliest where it says 55 and more: there 51 of 100 came on the check days. Thunder heard means go inside, whatever the number says.
