# The shadow run

Works out the chances of severe storms every day with the programs that were counted, and shows them nowhere. It is to show how often the day's forecast is late, missing or broken, and that the job says what the count said. The rules are in [../WINTER.md](../WINTER.md) and [../paper/DESIGN.md](../paper/DESIGN.md).

| File | What |
|---|---|
| `shadow.py` | The day's run, and the trial on counted runs |
| `test_shadow.py` | What is kept, what never may be, and when it says something |
| `models/`, `truth.npz` | The six frozen models and the grid with the climate's reports (2000 to 2019), checked against `../frozen.json` at every start |
| `counted.json`, `counted.py` | Checksums of six runs of 2026 as they were counted |
| `requirements.txt` | The versions the count was made with |

**What is kept,** on the branch `severe-days-data`, goes by the forecast day: before February 1, 2027, nothing. In February a checksum of the chances for each day ahead, whether the run was complete, how many broken maps were replaced, and whether the second time gave the same. From March 1 to August 31 the chances as well. After that only checksums again.
**The second time** is on the next day: the run is loaded from NOAA's archive and worked out again from the start. Both have to agree to the millionth.
**It says something** (the job fails, which mails) when a run is still missing at the third try, when no job was started on a day, when the second time differs, or when the ensemble names itself differently. NOAA may bring version 13 without changing that name, so its notices have to be read as well.
**It refuses** before February 1, and when a program, a model or the grid isn't the frozen one.

Tried on December 30, 2026, on the runs of March 3, June 11 and August 7, 2026, loaded again: all 18 days came out as in the count. About 20 seconds a run with four processors.
