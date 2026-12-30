# The shadow run

Works out the chances of severe storms every day with the programs that were counted, and shows them nowhere. It is to show how often the day's forecast is late, missing or broken, and that the job says what the count said. The rules are in [../WINTER.md](../WINTER.md) and [../paper/DESIGN.md](../paper/DESIGN.md).

| File | What |
|---|---|
| `shadow.py` | The day's run, and the trial on counted runs |
| `test_shadow.py` | What is kept, what never may be, and when it says something |
| `models/`, `truth.npz` | The six frozen models and the grid with the climate's reports (2000 to 2019), checked against `../frozen.json` at every start |
| `counted.json`, `counted.py` | Checksums of six runs of 2026 as they were counted |
| `fields.json` | Which fields the files hold, December 29, 2026 |
| `requirements.txt` | The versions the count was made with |

**What is kept,** on the branch `severe-days-data`, goes by the forecast day: before February 1, 2027, nothing. In February a checksum of the chances for each day ahead, whether the run was complete, how many broken maps were replaced, and whether the second time gave the same. From March 1 to August 31 the chances as well, in millionths as whole numbers: the very ones the checksum is made of. After that only checksums again.
**The second time** is on the next day: the run is loaded from NOAA's archive and worked out again from the start. Both have to agree to the millionth. It is tried at every start, for ten days, until it comes. If it differs, a third time says which two agree, and how far the second and third lie apart.
**It says something** (the job fails, which mails) when a run, or a second time, is still missing after the last start of the day, when no job was started (every such day is named), when the second time differs, or when the ensemble isn't as it was: its process number, its size, or the list of fields in its files (`fields.json`; names only, nothing of the weather).
**It refuses** before February 1, and when a program, a model or the grid isn't the frozen one.

Tried on December 30, 2026, on the runs of March 3, June 11 and August 7, 2026, loaded again: all 18 days came out as in the count, here and on GitHub's machine. The reader of the rules did the same on their own with April 14 and July 20. About 11 seconds a run there.
`python shadow.py clean DATA` says how many clean days there are in a row.
