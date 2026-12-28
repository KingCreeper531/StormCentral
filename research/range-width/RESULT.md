# Ranges by region: the answer on 2026
Asked: should the range around a high or low 8 to 10 days ahead be as wide as the forecast is usually off **in that region and season**, instead of one width for the whole country? Rule: `RULES.md`, "The second part". Run once, December 28, 2026.
104 airports, days from May 14 to November 30, 2026, 119,663 cases of forecast and measured (the 119,767 in the printed verdict still hold 104 from before May 14; no number of the test has them in). The ranges were made from 2021 to 2025 and not touched. Every case stayed in.

**Answer: yes, for summer and fall.**

1. **It fits, 13 of 14 numbers** between 75 and 85 of 100 (one was allowed to miss). Missed: lows on the plains, 74.8, a little too narrow.

| of 100 inside | coast | east | mountains | plains | west |
|---|---|---|---|---|---|
| highs, by region | 80.8 | 80.8 | 79.1 | 79.9 | 79.1 |
| highs, one width | 88.1 | 81.8 | 75.7 | 71.7 | 82.3 |
| lows, by region | 80.2 | 77.9 | 78.0 | 74.8 | 79.4 |
| lows, one width | 85.9 | 77.7 | 76.2 | 70.3 | 86.7 |

Summer 81.3 (highs) and 77.5 (lows), fall 79.5 and 78.0.
2. **It's better:** score 20.83 against 21.16 for one width from the same years (difference -0.33, 95% range -0.45 to -0.21) and 21.11 for the old one width (-0.29, -0.42 to -0.15). Lower is better. That's about 1.5 in 100: small, but sure.
3. **On today's version of the Blend** (runs from July 29 on, 72,360 cases): -0.30 (-0.44 to -0.16) and -0.32 (-0.48 to -0.15).

## Where the gain sits (looked at afterwards, not part of the rule)
Score by region minus one width from the same years, all days together:

| | coast | east | mountains | plains | west |
|---|---|---|---|---|---|
| highs | -0.41 | 0.01 | -0.25 | **-0.97** | 0.04 |
| lows | -0.24 | -0.32 | -0.15 | -0.50 | -0.16 |

Most of it comes from the plains. **For highs in the east and in the west there's no gain.** For lows on the plains "8 of 10" needs "a little under".

The keeper of the days loaded the eight western airports again and counted them with a program of their own: 4,414 highs and 4,789 lows, the same shares, scores and cells. The other four regions weren't counted a second time.

## What it doesn't say
- **Winter and spring** rest on 2021 to 2025, on the older versions of the Blend. The two and a half weeks of spring in here: highs 76.1, lows 79.2, shown only. The part of January to the middle of May 2026 had been seen before and was the old version (`STOPPED.md`).
- One summer and one fall.
- How many of 100 are inside on today's version alone wasn't part of the rule and isn't worked out.
- Days 5 to 7 weren't tested. Airports, not towns. The range is around the Blend's bulletin; the app's own number from day 8 on is a mix, mostly the Blend.
- The high of day 8 is missing in the bulletins until June 18, so that day has fewer cases (15,906 of about 20,800).
- The check of the days was replaced before this test was run, after the old one had proved unable to tell and five small differences had been seen (`STOPPED-2.md`, `RULES.md`).

Files: `test26/verdict-second-part.txt` (as printed), `test26/cells-second-part.csv`.
