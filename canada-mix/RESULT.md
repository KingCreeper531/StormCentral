# The US mix in Canada: it passes

Counted once on December 29, 2026, by [RULES.md](RULES.md); every row is in [result.txt](result.txt). Average miss, plain best match → our mix, with 90 % ranges of the gain. All days ahead together (1, 2, 3, 5 and 7).

| | A: fall 2026, 71 stations, 27 days | B: spring and summer 2026, 110 stations, 37 days |
|---|---|---|
| Highs, °F | 3.75 → 3.11, nearer by 0.65 (0.53 to 0.76) | 4.58 → 3.19, nearer by 1.39 (1.27 to 1.51) |
| Lows, °F | 4.56 → 3.78, nearer by 0.78 (0.64 to 0.92) | 3.92 → 3.05, nearer by 0.87 (0.77 to 0.97) |
| Rain yes or no, days wrong of 100 | 22.5 → 21.2, not clear | 28.6 → 25.4, fewer by 3.2 (1.5 to 4.8) |

Every single day ahead is nearer in highs and lows, in the East and in the West, in spring, in summer, and in lows on cold days. Highs under 32 °F: 0.18 nearer, which could be chance.

- **Not in it:** winter (December to February) apart from three weeks of December; snow; wind and gusts, which GHCN-Daily hasn't for Canada; hours. In test B the best match is the one of before November 2026 (HRRR, then GFS).
- **Two days of A are missing:** Open-Meteo's archive has no RRFS of 00 UTC for October 16 and 19.
- **Without the Blend** and so left out: Sydney (Nova Scotia) and Gander, in B also St. John's.
- **Where the Blend ends:** in the north at about 54° on the Pacific coast, 56.5° in Alberta, 57° in Manitoba, 56° in Quebec and 54.5° in Labrador; in the east on a line from Labrador (59° W) to just east of Halifax (63° W): Prince Edward Island and Halifax are in,
  Cape Breton and Newfoundland aren't. Fort McMurray lies just beyond the edge and was counted with the last square, a few kilometers away.
- **With ECMWF's 9 km model averaged in** (shown, didn't count): highs another 0.09 °F nearer (0.02 to 0.15), lows the same.

**Test C, today's high seen from 12 UTC:** passes. 2.85 → 2.09 °F, nearer by 0.76 (0.62 to 0.91), 2,773 cases on 27 days; East 0.89, West 0.60 ([today.txt](today.txt)).

**What is built from it** (branch `canada-mix`): temperatures only. For rain only yes or no by the amount was counted, and in the app a chance, an amount, an icon and snow belong to it, from one source; that needs its own test.

**Test D, deep winter:** passes ([winter.txt](winter.txt)). December 2025 to February 2026, 22 days, 110 stations: highs 4.55 → 3.47 °F, nearer by 1.08 (0.87 to 1.30), lows 5.84 → 4.51, nearer by 1.33 (1.05 to 1.65), on every day ahead, East and West.
Lows forecast under -4 °F: 7.33 → 5.23; the best match is 3.0 °F too cold there, the mix 0.6. Under -22 °F: 7.73 → 5.90 (256 cases on 18 days; the third day by itself isn't clear). So beside a warning of extreme cold the mix shows milder and truer numbers than today. Wind chill wasn't measured.
