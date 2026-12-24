# Tornado early: the log

An experiment. For each storm: the chance of a tornado within 10 km in the next 30 minutes, from numbers that are free and there in time. It isn't a warning and never feeds the app's alerts.

## What exists (checked 2026-12-24 by file lists; only a few files of 2021 and 2022 were opened)

| Input | Where | Past days | Usual delay (middle to 90%) |
|---|---|---|---|
| ProbSevere storm objects, every 2 minutes | noaa-mrms-pds | since 2020-10-14; 11 days missing up to the end of 2021, none after | 1.6 to 2 minutes; up to 4 on two days of 2026 |
| MRMS rotation 0-2 and 3-6 km, rotation tracks, MESH, echo tops, VIL, reflectivity | noaa-mrms-pds | since 2020-10-14, no day missing | 0.7 to 1.7 minutes |
| MRMS lightning jump | noaa-mrms-pds | only since 2022-07-21 | not measured |
| HRRR surface files | noaa-hrrr-bdp-pds | on nine days looked at from 2020 to 2026 | first forecast hour 55 minutes after the run's hour |
| Tornadoes | Storm Events, NCEI | yearly files, 2020 to 2026 | labels only |
| Warnings | Iowa Environmental Mesonet | answers for a day of 2021 | comparison only |

- **Delays aren't always usual.** On 2025-06-10 every MRMS grid looked at came 20 to 45 minutes late, while ProbSevere came on time. The real upload time counts, file by file.
- **Before March 2023** the archive was filled later, so the upload times are lost. For ProbSevere, 2 minutes are assumed, as in the look test.
- **HRRR has no helicity of the lowest 500 m.** It has 0-1 and 0-3 km helicity, 0-1 and 0-6 km shear, CAPE of the lowest 3 km, LCL and three kinds of CAPE (seen in the lists of one 2021 and one 2022 file).
- **Iowa State's MRMS archive** (mtarchive) is refused by this machine's network. It isn't needed.

## Rounds
None yet.
