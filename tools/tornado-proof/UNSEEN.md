# The days nobody can have seen

Written 2026-12-28 09:22 UTC. Every day from December 24, 2026 on is closed to all who build a model (RULES.md). They are the best proof we have: a version that was frozen before a day began can't have learned from it, chosen on it or been bent to it. This page says how a frozen version is tested there. **No server is needed for it.**

## Which days count for which version
- **Only days that begin after the version was frozen and pushed.** Days run from 12 to 12 UTC.
- **Version 1** (idea 6 alone, 78cd3b3c, frozen.json 8557051497ab…) was frozen on December 25, 2026: its first day is **December 26, 2026.** 150 days are together on May 24, 2027.
- A changed version is a new one, with a first day of its own.
- **The last day is June 30, 2027** for every version frozen by January 31 (as in LIVE.md; June holds many tornadoes). A version frozen later runs until it has 150 days, at least to June 30. It isn't moved afterwards.
- **Version 3** has an entry for February 1 to June 30, 2027 only if it is frozen, pushed and in the table by January 31, 2027, 12:00 UTC (`VERSION-3.md`). A changed version 1 or 2 isn't planned.
- **Every version frozen for this stands in the table below, and every one in the table is reported,** also a bad one.

| Version | Frozen | SHA-256 of frozen.json | First day | Last day |
|---|---|---|---|---|
| 1 | 2026-12-25, 78cd3b3c | 8557051497ab7ed2eb243f4b9f3fa6863e551d6444d0614406bf54b72d5fd472 | 2026-12-26 | 2027-06-30 |
| 2 | 2026-12-28 11:39 UTC, c821d0e4 on tornado-together | ce794689260de01c43a58e500f8b455e61d37de448c0c73b3558dd8c58c18bc1 | 2026-12-28 | 2027-06-30 |

*Version 2 was frozen and pushed 21 minutes before its first day began. Its runs on these days were allowed by the parent session on 2026-12-28, 20:57 UTC, and begin with the first weekly run, beside version 1's; they give the same rows whenever they are made.*

## How the marks are collected
1. **The frozen program runs on the archives, as in the exam.** A file counts only from the time it was uploaded, and that time stands in the archives. So a run on the next day or months later gives the same marks. Checked before: the same 11,912 rows on another machine.
2. **The keeper runs it now and then** for the days that are complete, two days after their end at the earliest, and pushes one line for each day to `unseen/version-1.csv`: day, SHA-256 of that day's rows, when it was made, and what the archives lacked. **Nothing else is told:** no number of marks, no place, nothing about the weather. The rows stay with the keeper, unread (`unseen.py`). *Allowed by the parent session on December 28, 2026. A weekly timer was meant, but setting one was refused in the keeper's environment (2026-12-28 09:34 UTC). So there is none: the keeper runs it when at work anyway, and a late run gives the same rows. The line says when each was made.* Tried on three open days: 11,924 rows, all the same as the builder's. *Version 2 goes the same way since 2026-12-29 16:59 UTC:* it joins the rows version 1 has already made for the day, only if their SHA-256 is the one in version 1's book; its own book is `unseen/version-2.csv`. Tried on an open day (2024-02-18): the frozen rows, byte for byte.
3. **Version 2 without hindsight** (written 2026-12-28 23:51 UTC): where a radar grid never came, its rows count from when that could be known live (`late_grids.py`: the next grid of the kind, or 6 minutes). It can only make version 2 later. On block 1 it changed no mark. Both counts are told, and if they differ in a verdict, this one holds.
4. **At the end the whole time is run once more** from the archives. Days whose checksum differs are named, and the first run counts. If the keeper's machine is lost, the second run stands in, and the checksums show whether it is the same.
5. A source that is missing in the archive is missing for the version. Such days are named, none is left out for it.

## If NOAA changes its files on the way
Written 2026-12-28 10:28 UTC, before the first run on any of these days. Path 2 has built a watch for it (`guard.py` on tornado-early).
1. **A frozen version speaks on every day, as it was frozen.** The watch is no part of version 1 or 2, neither here nor on a block. No day is left out, waved through or stopped because its weather or its numbers look odd: that would bend the count.
2. **Only the watch's first half is used here: what the files say about themselves** (name and version, process number, fields, grid, units). It is run for each day without the values. Its second half, where the day's values lie, isn't run on these days at all, as its numbers tell about the weather.
3. **A version's time ends on the last day before a source it uses is replaced:** the file names another version than on the days it was taught on, or a notice of the Weather Service gives the hour from which a new version of ProbSevere, MRMS or HRRR runs. The day of the change is out already. This hangs on NOAA's date alone, not on weather, marks or tornadoes. A repair under the same version number is written down and changes nothing.
4. Days after the end are run and told apart, and decide nothing. The version may be taught anew; then it is another version with its own first day.
5. **When versions are compared, the time ends for all of them** with the first change that touches one. If fewer than 300 tornadoes are left, it is told as "too few to judge" and not made up from elsewhere.
6. **Files that are missing** are asked for once more at the end. What is still missing then is missing for the version; the day counts, and the gap is named.
7. **Who looks, and when:** the keeper, on every day a run is made, reads the Weather Service's change notices since the last time and lets the watch read the heads of the files. Before the count all notices from December 2026 to the last day are read once more. Each look is written into the ledger, also when nothing was found.
8. **A change found later counts from its real date backwards,** whichever version it helps or harms. That goes for changes without a notice too, such as a silent one of MRMS, if its date can be shown from NOAA's own files or words. A suspicion from our marks or their results is no such proof.

*Points 1 to 6 agreed and point 8 asked for by the parent session on 2026-12-28, 10:28 UTC.*

9. **New software in the radars doesn't end the time** (written 2026-12-29 12:04 UTC, before it comes). Build 25.0 begins its tests on or about February 15, 2027 ([notice 26-54](https://www.weather.gov/media/notification/pdf_2026/scn26-54_WSR-88D_Level2_Add_LTR.pdf)): once an hour a new kind of message lies in the raw files, and one of the radar's own products uses it. Such builds have come radar by radar in the taught years too, and the lists and files keep their names. If a frozen program can't read a file because of it, the file is missing for that version and counts against it; how many is told. *Tried on 24 volumes of the test radar KCRI (July and December 2026), formats only: the frozen decoder reads all of them. The new message itself wasn't found in 30 more volumes looked through, so it is tried again when the first radars send it. 2026-12-29 13:41 UTC: by the draft of the format (2620010K, Build 25.0; seen only in a search's extracts, the radar centre's site can't be opened from here) it is message type 30 in a packed record of its own after the volume, like type 29 today. Then it can't cost any rays.*

*What each uses:* version 1 the storm lists, ProbSevere and raw radar; version 2 MRMS and HRRR as well. MRMS says its version nowhere in its files, so there only the notice counts.
10. **Radars that scan lower first** (checked 2026-12-29 17:06 UTC, on the parent session's question). 25 radars, 14 in July 2023, make a scan at 0.0 to 0.4 degrees before the usual half degree. **Version 1 reads the right ones there too.** One volume at each that did so on 2023-07-08, 2025-04-05 and 2025-11-25, all open days: always the scans at 0.48 and 0.88 degrees, with the Weather Service's velocity and KDP files of 0.5 and 0.9, as at the usual radars. Once none, in a scan pattern that has no 0.9 anywhere, which is so at every radar. On 2026-12-28 the same choice falls out for all 143 radars that could be read (`low_scans.py`: angles only), also for Boston, the only one that began after those days. Path 2 reads no single radar, only NOAA's combined grids.
    - *One small thing, and it stays:* both frozen versions stamp a radar reading by the last ray of the first four scans. At these radars the 0.9 scan is the sixth, 34 to 100 seconds later. The time still comes out nearly right, because the last velocity file decides, and that can't be there before the scan is done: at most 6 seconds too early in the 60 volumes read. The live program waits for the scan itself.
    - *Are the marks as good there?* Path 2 counted it once on the 232 used days (2026-12-30, `LOW-RADARS.md` on tornado-early): neither version is shown to be worse. With about 200 marks at such radars a fall of up to 16 of 100 found tornadoes could have been missed.
    - `low_scans.py` runs again before the live proof begins and after the new radar software (point 9).

*Looked at on 2026-12-28, heads of files only, no values:* on seven days of 2026 (January 15, March 15, May 15, July 15, September 15, November 15, December 20) HRRR, MRMS and ProbSevere say the same about themselves as on the days taught since August 2025. A notice of October 2026 has NOAA's new model RRFS run beside HRRR and replace others; none was found that ends HRRR.

## What nobody does before the count
- **No tornado record, storm report, survey or warning of these days is loaded** by anybody who builds, joins or keeps a tornado model, for whatever purpose. That goes for work on the app too: who works on a tornado model gets no app work on storms since December 24, 2026.
- No scores, maps or pictures of marks on these days are looked at, by the keeper neither. If a run breaks, only the error is read.

## The count
- **Once for each version, when NOAA's Storm Events are complete for its last day.** That takes about three months: for June about October 2027. An earlier count from preliminary reports would be another truth, so there is none. If the owner wants one, it is called provisional and is told together with the final one.
- The four limits of RULES.md, the same judge. All versions with enough common days are also set side by side on those days: right marks at the same number, 95% range. *For version 2 against version 1 another count decides:* `VERSION-2.md`, "How it goes now", with the 307 open days as well and 99%.
- With fewer than 300 tornadoes in its days a version isn't judged on "20 of 100 found" and "40 of 100 of EF2 and stronger"; that is said, and more days are added at the end, all of them, until there are 300.

## What a live run would add
*Planned since 2026-12-28 for both versions, February 1 to June 30, 2027: `LIVE-PROOF.md`. The count described on this page stays as it is; the two are always told together.*

That the files truly came as early as their upload times say, that the program copes with a real storm day, and that nobody has to take our word for the time. The marks themselves are the same. So it is worth its 6 to 8 a month only as a proof for others (LIVE.md); **the days are ours without it.**
