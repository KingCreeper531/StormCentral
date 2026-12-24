# The result: which swirl of a line makes the tornado?

The closed days were opened once, on 2026-12-24, by the rules in `FINAL-RULES.md` (pushed before; a fresh reader had said OPEN). No rule was changed after opening. The verdict is from `final.py`: **YES**, all nine conditions hold (`closed-final.txt`).

## In the words fixed beforehand
> In lines with several places of strong turning wind at once, height and rain core, taken together, were higher at the place that made the tornado 8 to 13 minutes later than at the others of the same line, also at the same strength (odds **2.02, from 1.62 to 2.64**, 314 lines on 179 days). Which of the two counts isn't settled. Most of those places, 72 of 100 of the others, were a stronger spot on a long band of wind change and no swirl of their own; with that accounted for the odds are **1.84 (1.49 to 2.44)**. Among swirls of their own only, 52 sets, it was 2.13 (from 1.14 to 6.78).
>
> It doesn't help to pick the right one: the strongest was the one in 68 of 100 lines, and in the other 32 it was NOT. With both signs added it's 72.
>
> **This holds for a small part only:** about 1 in 8 of the tornadoes in lines 15 to 100 km from a radar (339 of 2,865). The others had no clear swirl ten minutes before (975), came from a swirl that already had a tornado (831), had no other swirl to compare with (474), or dropped out by eye or by the check (228) or for too few scans or no line yet (18). Nothing is said about them, or about anything farther than 100 km.
>
> **No swirl is harmless.** Swirls that stayed low, with little rain, made tornadoes too, and many tornadoes in lines had no swirl to see ten minutes before. In a warning, take shelter, whatever the radar picture shows.

It says "goes together with", never "causes". It doesn't go into the app as a hint about any storm on the map.

**What the odds mean:** for one ordinary step (one SD among the other swirls) more of height and rain core together, the odds of being the tornado's swirl are about twice as high. "Lines" are sets: one tornado swirl with the other swirls of its line at that minute. A long line can give more than one.

## The nine conditions
| | odds or share | sets |
|---|---|---|
| 1. main: strength and distance accounted for | 2.02 (1.62 to 2.64) | 314 |
| 2. nothing accounted for | 2.43 (1.98 to 3.05) | 314 |
| 2. strength measured as shear | 2.21 (1.78 to 2.83) | 314 |
| 2. without the biggest spell | 1.94 (1.58 to 2.49) | 303 |
| 2. no warning out | 1.99 (1.58 to 2.62) | 242 |
| 3. only others of about the same strength | 2.10 (1.63 to 2.85) | 202 |
| 4. among many people | 2.24 (1.53 to 3.93) | 109 |
| 5. the warning accounted for | 1.96 (1.59 to 2.59) | 314 |
| 6. strength just before the tornado accounted for | 1.96 (1.44 to 2.79) | 314 |
| 7. the fake (a wrong swirl called the tornado's) | 1.01; the real one is clearly more | |
| 8. false swirls by eye, two readers | tornado swirls 3 and 2 of 100, others 7 and 5 | |
| 9. a swirl of its own accounted for | 1.84 (1.49 to 2.44) | 314 |

## Shown beside it, no findings
- **On days that no other test here had used: 1.50 (0.76 to 3.41), 50 sets.** Too few to say anything alone. The other days were used by other tests, never for swirls of lines.
- 2013 to 2015 1.83 (1.22 to 3.51), 2016 to 2020 1.94 (1.40 to 2.78), 2021 to 2025 2.37 (1.64 to 4.11). The weaker later years of the open days were not seen again.
- EF1 and more: 2.39 (1.80 to 3.42), 192 sets.
- Height by itself 1.91 (1.55 to 2.44), rain core by itself 1.62 (1.33 to 2.09). With the other sign accounted for 1.72 (1.38 to 2.26) and 1.37 (1.10 to 1.82).
- A swirl of its own: 36% of the tornado swirls, 13% of the others. By itself, strength and distance accounted for, 1.50 (1.29 to 1.78): a lead for another test.
- If 10, 20 or 30% of the others were tornadoes nobody found: 2.14, 2.37, 2.57.
- The planned fake "merely getting stronger" had 13 and 14 sets and can't say anything (`closed-getting.txt`).
- Narrower 1.16 (0.98 to 1.37), more shear across the front 1.32 (1.01 to 1.79): neither reaches the bar (`closed-main.txt`; ranges there are partly calculated, not redrawn).

## Made after the verdict (`after.py`, `closed-after.txt`)
- A blind reader noticed two pictures of nearly the same place. Two tornadoes in one line can bring the same swirl into two sets: 47 pairs look like that. With each swirl once: 2.01 (1.59 to 2.69), 303 sets. With one line per storm spell: 1.85 (1.36 to 2.80), 128 sets.
- In 71 of 100 sets the tornado's swirl was above the mean of the others; in 29 it was not. 37 of the 339 tornado swirls were below the others' middle value in both height and rain core.

## How it went
- 8,152 tornadoes looked at; 114 couldn't be used at all (radar off 77, no radar within 230 km 11, damaged files 26). 567 sets, 470 after two blind readers of the line (line or not alike in 97.5%), 339 after the check for real swirls (375 had been expected). 25 of them had no height or no rain value for the tornado's swirl or for all others.
- All 1,058 swirls read by two blind readers: swirl of its own or not alike in 92 of 100, kappa 0.74. The readers are AIs, each picture once. 16 swirls had no rain panel in their picture and were judged from the wind alone.
- The step that fetches old warnings from Iowa State broke off several times because the connection dropped, and was started again unchanged.
- The model's wind is missing for 271 of 1,659 swirls (2013 to July 2014, and 13 of 2017 and 2018). The verdict doesn't use it.

## What wasn't tested
- Whether it helps anybody live. All sets start from a known tornado: how many swirls with these signs make no tornado, and false alarms, weren't counted.
- Lines whose swirls made no tornado at all, farther than 100 km, nearer than 15 km, swirls first seen less than 8 minutes before, tornadoes from a swirl that already had one.
- 13 to 18 minutes before: on the open days the rain core wasn't shown there; not looked at on the closed days.
- Why. Height and rain core may both stand for something else, such as a stronger updraft.
- Official start times and places are off by minutes and kilometers, and some tornadoes are never found.
- **It isn't new as such:** search excerpts of a 2024 study say the same two signs go with tornadoes in lines (`KNOWN.md`). Here it's tested among swirls of the same line at the same minute. That study couldn't be read in full: the papers' sites were refused from this machine.
