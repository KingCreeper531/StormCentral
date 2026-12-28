# Can an ice jam be told from a gauge's level alone? No.

December 28, 2026. The rule and what it has to reach were written down first (PASSMARK.md).

**Jams:** all 111 river flood warnings of the weather service up to 2022 whose cause code says ice jam, at 75 gauges; 95 have levels in the
Iowa archive. **Compared with** 657 floods by rain or melting snow at the same gauges from December to March; 530 have levels.

| | had to reach | rule A: 2 ft in an hour | rule B: 1.25 times the gauge's fastest rain flood |
|---|---|---|---|
| speaks in jams | half | 29 of 95 (31%) | 13 of 65 (20%) |
| in time | a third | 25 of 95 (26%) | 11 of 65 (17%) |
| speaks in other winter floods | at most 5% | 72 of 530 (14%) | 30 of 496 (6%) |
| of all it says in winter, jams | half | 29 of 194 in winters with a jam, 0 of 226 in 121 others | not counted |

Both rules fail each point they were counted on.

**Afterwards, for understanding only.** Much of what rule A heard were broken sensors (levels that jump by 13 or 1,300 feet). With those
taken out it's no better: 2 feet in an hour in 22% of the jams and 12% of the floods, 1 foot in 43% and 25%, half a foot in 72% and 44%. Only
11 of 65 jams rose faster than every rain flood of their gauge. In 121 winters without a jam a rise of 2 feet in an hour came 115 times,
110 of them without any flood warning: a dam's gates, a sensor, ice moving past.

**Well-known ones:** Montpelier, January 13, 2018: from 5.8 to 14.6 feet in 15 hours, at most 1.9 feet in an hour that lasted. Gaylordsville
on the Housatonic, some miles below Kent's jam, the same day: at most 0.7. A rain flood rises as fast. 1992 is before the archive.

**What does say it:** the warning itself. 93 of the 111 have the words "ice jam" in their text.

Not looked at: whether the level leaves NOAA's own forecast (no archive of those forecasts was found), and air temperature, which could rule out
warm floods but not tell a jam from rain on snow.

Run: `1-warnings.py`, `2-levels.py`, `judge.py`, `afterwards.py`, in one folder.
