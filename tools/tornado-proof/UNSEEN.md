# The days nobody can have seen

Written 2026-12-28 09:22 UTC. Every day from December 24, 2026 on is closed to all who build a model (RULES.md). They are the best proof we have: a version that was frozen before a day began can't have learned from it, chosen on it or been bent to it. This page says how a frozen version is tested there. **No server is needed for it.**

## Which days count for which version
- **Only days that begin after the version was frozen and pushed.** Days run from 12 to 12 UTC.
- **Version 1** (idea 6 alone, 78cd3b3c, frozen.json 8557051497ab…) was frozen on December 25, 2026: its first day is **December 26, 2026.** 150 days are together on May 24, 2027.
- A changed version is a new one, with a first day of its own.
- **The last day is June 30, 2027** for every version frozen by January 31 (as in LIVE.md; June holds many tornadoes). A version frozen later runs until it has 150 days, at least to June 30. It isn't moved afterwards.
- **Every version frozen for this stands in the table below, and every one in the table is reported,** also a bad one.

| Version | Frozen | SHA-256 of frozen.json | First day | Last day |
|---|---|---|---|---|
| 1 | 2026-12-25, 78cd3b3c | 8557051497ab7ed2eb243f4b9f3fa6863e551d6444d0614406bf54b72d5fd472 | 2026-12-26 | 2027-06-30 |

## How the marks are collected
1. **The frozen program runs on the archives, as in the exam.** A file counts only from the time it was uploaded, and that time stands in the archives. So a run on the next day or months later gives the same marks. Checked before: the same 11,912 rows on another machine.
2. **The keeper runs it now and then** for the days that are complete, two days after their end at the earliest, and pushes one line for each day to `unseen/version-1.csv`: day, SHA-256 of that day's rows, when it was made, and what the archives lacked. **Nothing else is told:** no number of marks, no place, nothing about the weather. The rows stay with the keeper, unread (`unseen.py`). *Allowed by the parent session on December 28, 2026. A weekly timer was meant, but setting one was refused in the keeper's environment (2026-12-28 09:34 UTC). So there is none: the keeper runs it when at work anyway, and a late run gives the same rows. The line says when each was made.* Tried on three open days: 11,924 rows, all the same as the builder's.
3. **At the end the whole time is run once more** from the archives. Days whose checksum differs are named, and the first run counts. If the keeper's machine is lost, the second run stands in, and the checksums show whether it is the same.
4. A source that is missing in the archive is missing for the version. Such days are named, none is left out for it.

## What nobody does before the count
- **No tornado record, storm report, survey or warning of these days is loaded** by anybody who builds, joins or keeps a tornado model, for whatever purpose. That goes for work on the app too: who works on a tornado model gets no app work on storms since December 24, 2026.
- No scores, maps or pictures of marks on these days are looked at, by the keeper neither. If a run breaks, only the error is read.

## The count
- **Once for each version, when NOAA's Storm Events are complete for its last day.** That takes about three months: for June about October 2027. An earlier count from preliminary reports would be another truth, so there is none. If the owner wants one, it is called provisional and is told together with the final one.
- The four limits of RULES.md, the same judge. All versions with enough common days are also set side by side on those days: right marks at the same number, 95% range. *For version 2 against version 1 another count decides:* `VERSION-2.md`, "How it goes now", with the 307 open days as well and 99%.
- With fewer than 300 tornadoes in its days a version isn't judged on "20 of 100 found" and "40 of 100 of EF2 and stronger"; that is said, and more days are added at the end, all of them, until there are 300.

## What a live run would add
That the files truly came as early as their upload times say, that the program copes with a real storm day, and that nobody has to take our word for the time. The marks themselves are the same. So it is worth its 6 to 8 a month only as a proof for others (LIVE.md); **the days are ours without it.**
