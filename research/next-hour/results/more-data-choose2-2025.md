# A network that sees more: is it clearly better?

**No.** Measured on 25 December 2026 by the rules of NEXT.md, 2, on 25 days of 2025 that were never scored before (200 starts, 8 a day). Rule 1, the one people would notice, is missed, so the 36 proof days of 2026 stay closed and `net_a` stays.

At the same share of false alarms, within the hour:

| | caught of 100, `net_a` | caught of 100, `more` | difference | asked for |
| --- | --- | --- | --- | --- |
| rain (20 dBZ) | 69.7 | 71.2 | 1.5 (1.1 to 2.0) | 2 |
| storms (35 dBZ) | 59.5 | 61.6 | 2.1 (1.4 to 2.6) | 4 |

- **It is better, but a little.** Its Brier score is 1.9 % (1.3 to 2.3) better for rain and 2.1 % (1.7 to 2.5) for storms, it loses nowhere, its chances are honest, and new storms are slightly better (CSI 0.116 and 0.109). Rules 2 to 6 are met. Rule 7 (time, memory, downloads) wasn't measured, as it no longer mattered.
- **Most of that is four more hours of learning, not the new data.** `twin`, trained just as long without it, is 1.3 to 3.8 % better than `net_a` by lead and threshold. What the echo at other heights, lightning and the weather model add to that: 0.6 to 1.1 % for rain, nothing to 0.2 % for storms.
- **What people read hardly changes.** Where it says 60 % or more, rain came 81 times in 100 with both, storms 80 and 78. A storm that comes to a place with none within 40 km is told 8.4 minutes ahead on average, now 7.6: 0.9 minutes more (0.0 to 1.9).

It fits with question 1: what's missed is mostly detail finer than some 50 km, and none of the extra data says which cell will grow.

What it doesn't show: both networks went on from `net_a`, which had learned to do without the extras, for 4 hours, on the same 240 days. One that starts from nothing with them, a much larger one, many more days or satellite pictures weren't tried. The model's run was an hour older than the full hour before the start; a newer one doesn't exist in time. Table and cut-offs of `more` were counted on days it hadn't learned from, those of `net_a` are the ones it runs with; if that favors anybody, it's `more`.

The weights aren't kept here.

## All numbers

net_more against net_a, 25 days, 200 starts
- 1. NO: 20 dBZ caught 0.712 (0.695 to 0.726) and 0.697 (0.676 to 0.714), difference 0.015 (0.011 to 0.020); false 0.384 (0.374 to 0.395) and 0.385 (0.376 to 0.395), difference -0.001 (-0.004 to 0.002)
- 1. NO: 35 dBZ caught 0.616 (0.571 to 0.648) and 0.595 (0.550 to 0.629), difference 0.021 (0.014 to 0.026); false 0.544 (0.529 to 0.563) and 0.545 (0.528 to 0.568), difference -0.001 (-0.009 to 0.006)
- 2. yes: 20 dBZ within the hour, Brier score better by 1.9 (1.3 to 2.3) %
- 2. yes: 35 dBZ within the hour, Brier score better by 2.1 (1.7 to 2.5) %
- 3. yes: 20 dBZ, 10 min, Brier score better by 4.1 (3.8 to 4.3) %
- 3. yes: 20 dBZ, 20 min, Brier score better by 2.8 (2.6 to 3.0) %
- 3. yes: 20 dBZ, 30 min, Brier score better by 2.7 (2.4 to 2.9) %
- 3. yes: 20 dBZ, 44 min, Brier score better by 2.6 (2.4 to 2.8) %
- 3. yes: 20 dBZ, 60 min, Brier score better by 2.4 (2.1 to 2.7) %
- 3. yes: 35 dBZ, 10 min, Brier score better by 3.8 (3.3 to 4.1) %
- 3. yes: 35 dBZ, 20 min, Brier score better by 2.6 (2.3 to 2.8) %
- 3. yes: 35 dBZ, 30 min, Brier score better by 2.4 (2.1 to 2.6) %
- 3. yes: 35 dBZ, 44 min, Brier score better by 2.0 (1.7 to 2.2) %
- 3. yes: 35 dBZ, 60 min, Brier score better by 1.9 (1.6 to 2.3) %
- 3. yes: 20 dBZ within the hour, winter, Brier score better by 0.1 (-3.0 to 2.2) %
- 3. yes: 35 dBZ within the hour, winter, Brier score better by 2.7 (0.2 to 9.0) %
- 3. yes: 20 dBZ within the hour, spring, Brier score better by 2.4 (1.8 to 3.0) %
- 3. yes: 35 dBZ within the hour, spring, Brier score better by 2.2 (1.7 to 2.7) %
- 3. yes: 20 dBZ within the hour, summer, Brier score better by 1.8 (1.4 to 2.2) %
- 3. yes: 35 dBZ within the hour, summer, Brier score better by 1.9 (1.4 to 2.2) %
- 3. yes: 20 dBZ within the hour, fall, Brier score better by 2.8 (2.1 to 3.5) %
- 3. yes: 35 dBZ within the hour, fall, Brier score better by 2.4 (1.2 to 3.1) %
- 3. yes: 20 dBZ within the hour, West, Brier score better by 0.3 (-3.3 to 2.1) %
- 3. yes: 35 dBZ within the hour, West, Brier score better by 1.7 (0.5 to 3.0) %
- 3. yes: 20 dBZ within the hour, Rockies and High Plains, Brier score better by 1.1 (-0.1 to 1.9) %
- 3. yes: 35 dBZ within the hour, Rockies and High Plains, Brier score better by 2.1 (1.5 to 2.7) %
- 3. yes: 20 dBZ within the hour, South Plains, Brier score better by 1.5 (0.7 to 2.1) %
- 3. yes: 35 dBZ within the hour, South Plains, Brier score better by 1.7 (0.7 to 2.8) %
- 3. yes: 20 dBZ within the hour, Midwest, Brier score better by 2.5 (2.1 to 3.1) %
- 3. yes: 35 dBZ within the hour, Midwest, Brier score better by 1.6 (1.0 to 2.4) %
- 3. yes: 20 dBZ within the hour, Southeast, Brier score better by 2.0 (1.6 to 2.6) %
- 3. yes: 35 dBZ within the hour, Southeast, Brier score better by 2.4 (1.7 to 3.2) %
- 3. yes: 20 dBZ within the hour, Northeast, Brier score better by 3.0 (2.5 to 3.6) %
- 3. yes: 35 dBZ within the hour, Northeast, Brier score better by 3.1 (2.0 to 4.5) %
- 4. yes: new storms, 60 min, CSI 0.116 (0.075 to 0.148) and 0.109 (0.068 to 0.144), difference 0.007 (0.002 to 0.012)
- 5. yes: 20 dBZ, said and came: 7: 6 (6 to 7); 14: 14 (13 to 14); 24: 24 (23 to 25); 35: 35 (34 to 36); 45: 44 (44 to 45); 55: 55 (54 to 56); 63: 64 (63 to 65); 75: 74 (73 to 75); 86: 86 (85 to 87); 97: 96 (96 to 97)
- 5. yes: 35 dBZ, said and came: 7: 7 (7 to 7); 14: 13 (13 to 14); 24: 23 (22 to 24); 35: 32 (31 to 33); 44: 44 (42 to 46); 56: 57 (54 to 60); 67: 68 (65 to 70); 84: 84 (81 to 86); 95: 95 (94 to 96)
- 6. yes: 20 dBZ within the hour with every extra missing, Brier score better by 0.6 (-0.4 to 1.3) %
- 6. yes: 35 dBZ within the hour with every extra missing, Brier score better by 2.0 (1.7 to 2.3) %
Rules met: 1 NO, 2 yes, 3 yes, 4 yes, 5 yes, 6 yes
What people read (decides nothing)
- 20 dBZ, net_more says 60 % or more: came 81 (80 to 82) %; 47 (44 to 49) % of all that came was there
- 20 dBZ, net_a says 60 % or more: came 81 (80 to 82) %; 45 (42 to 47) % of all that came was there
- 35 dBZ, net_more says 60 % or more: came 80 (78 to 81) %; 26 (22 to 29) % of all that came was there
- 35 dBZ, net_a says 60 % or more: came 78 (77 to 80) %; 26 (22 to 29) % of all that came was there
- new storms, net_more: told 8.4 (5.9 to 10.8) minutes ahead on average; share told of those that came after 10, 20 ... 60 minutes: 5, 3, 8, 22, 22, 24 % (1525 places)
- new storms, net_a: told 7.6 (4.9 to 9.8) minutes ahead on average; share told of those that came after 10, 20 ... 60 minutes: 5, 1, 7, 20, 20, 22 % (1525 places)
- net_more minus net_a: 0.9 (0.0 to 1.9) minutes
net_twin against net_a, Brier score better by %: 20 dBZ, 10 min 3.3 (3.0 to 3.5); 20 dBZ, 20 min 2.2 (2.0 to 2.4); 20 dBZ, 30 min 1.9 (1.7 to 2.1); 20 dBZ, 44 min 1.8 (1.6 to 2.0); 20 dBZ, 60 min 1.3 (1.0 to 1.6); 35 dBZ, 10 min 3.8 (3.4 to 4.1); 35 dBZ, 20 min 2.6 (2.3 to 2.7); 35 dBZ, 30 min 2.3 (2.1 to 2.5); 35 dBZ, 44 min 1.9 (1.6 to 2.1); 35 dBZ, 60 min 1.7 (1.3 to 2.1)
net_more against net_twin, Brier score better by %: 20 dBZ, 10 min 0.8 (0.7 to 0.9); 20 dBZ, 20 min 0.6 (0.5 to 0.8); 20 dBZ, 30 min 0.8 (0.7 to 1.0); 20 dBZ, 44 min 0.8 (0.7 to 1.0); 20 dBZ, 60 min 1.1 (0.9 to 1.2); 35 dBZ, 10 min 0.0 (-0.1 to 0.2); 35 dBZ, 20 min 0.0 (-0.1 to 0.1); 35 dBZ, 30 min 0.1 (-0.1 to 0.2); 35 dBZ, 44 min 0.1 (-0.1 to 0.3); 35 dBZ, 60 min 0.2 (0.1 to 0.4)
