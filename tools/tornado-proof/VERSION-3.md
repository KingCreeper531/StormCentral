# Version 3: its days, its one test, and what the builder hands over

Written 2026-12-29 03:03 UTC by the keeper, asked by the parent session, before anything was loaded for it. Versions 1 and 2 stay frozen and go their way unchanged. **There is one version 3 and one block for it.** It may take weeks or come to nothing; a no is written down like a yes.

## 1. What is new in it, and what isn't
`where-lost.md` (tornado-ai-2) says where most is to be won: **the same storms, sooner sure.** At most 28 of 100 tornadoes more before touchdown, 38 of the strong ones. That is a ceiling nobody reaches.

**The storm's surroundings are not new.** Version 2 knows them: its second path reads NOAA's hourly model (instability, shear, helicity, moisture, the model's own rotation; `surroundings.py`). All 55 columns of it brought nothing clear on 100 and 200 days. Eight measures were kept: 0.3 more right of 100 at 4 marks a day, 0.8 at 13 (tornado-early, ROUNDS.md). The reason given there: storms of one day share the same air, so it can hardly choose between two of them. And under a warning, wrong marks hardly differed in it from right ones.

So the builder's rule first says **what version 3 will know that version 2 doesn't,** in one sentence each. What hasn't been tried, as far as the ledger shows: a network of our own that sees the radar and the air together and learns from many more years; a storm's last hour as a whole and not as single numbers; temperature and moisture as measured near the storm (measured wind has failed at a gate). That is a list, not advice.

## 2. The days (`version-3-days/`, made by `version_3_days.py`)

| List | Days | What for |
|---|---|---|
| `learn` | **1,045:** October 14, 2020 to 2025 | Learning, choosing, every try. All used up before: the days of 2020 to 2022, the 232 of the join, the 55 of the exam, 21 others |
| `old` | **1,132** of 2015 to October 2020 | Learning only, **once they are released** (below) |
| `gate` | **714** of 2015 to October 2020, 2,458 tornadoes | One count of the new part, once (part 3). Until then nobody loads a tornado, report or warning of them |
| `exam` | **128** compare days of 2023 to 2025 | One look for gross mistakes, once. Not learned from, not chosen on |
| `october` | 307 | **Shut.** They wait for version 2 against version 1 |
| **block 2** | 170, secret | **The test of version 3,** once |

- **`old` is still shut, because the radar-only question comes first** (`RADAR-ONLY.md`). It is about the same days and nearly decided: if its brake on `teach` fails, all of `old` is free at once. If it passes, the days of `first` are free after their count, and those of `second` when they are no longer needed. The keeper says so in the ledger. Until then version 3 learns from `learn`.
- **If the radar-only ideas win, they are in version 3 from the start, all 31.** If they don't, none is. What `RADAR-ONLY.md` says about a version 3 and block 3 is replaced by this page.
- **2013 and 2014 stay shut** (730 days). So does block 3.
- **The TorNet network has learned from 2013 to 2022.** On those days its word is too good, except on its test days (day of the year leaves 17, 18 or 19 when divided by 20). A step that learns how far to trust it may use no other days before 2023. On `old` and `gate` it isn't used at all.
- **ProbSevere and MRMS don't exist before October 14, 2020.** What learns from `old` lives from raw radar, the lists and the hourly model.
- **The hourly model changed** in August 2016, July 2018 and December 2020. The builder shows, without any tornado, how its values shift there, before they are learned from.
- Folds as always: blocks of 14 days, 3 days clear.
- **Block 1's days** become public by January 31, 2027, with every mark and tornado. Who builds version 3 doesn't open them before it is frozen. The same goes for everything since December 24, 2026, the folder `public/tornadoes` and the live run.

## 3. The way, each step pushed before the next begins
1. **The rule.** What is new, inputs, days, the ways of learning, everything that will be tried, the brake, the freeze date. The keeper reads it; nothing is loaded before their yes.
2. **The reader,** with locks that refuse every day outside `learn` (and `old`, once released), and with the time from which each file counts: its real upload, never the time in its name.
3. **The first question, before the big learning:** at the same chance of version 2, does the new part tell a place with a tornado still to come from one without, also between storms of the same day, and at chances where marks begin (GAIN.md, points 7 and 10)? If not, it ends here, cheaply.
4. **A rehearsal with dealt-out values:** the new part of another storm in place of the right one, 200 times. At most 5 of 100 may win.
5. **The brake on `learn`,** left-out folds: version 3 against version 2, the one number of part 4. Under 1 of 100 tornadoes more in the middle it stops: a block couldn't show it.
6. **The gate, once:** on the 714 days a list from raw radar, the lists, and the eight measures of the air that version 2 knows, with the new part and without. The one number of part 4, 99% range above zero. The keeper counts. If it fails, there is no version 3 with this part. *If the new part needs something that doesn't exist for those years, the rule says so at the start. Then the gate stays shut and the brake needs the 99.5% range above zero.*
7. **The freeze:** everything with SHA-256, both levels set by numbers of marks alone, as many as version 1 makes. The keeper runs six open days from the raw files and gets the same rows, and looks for leaks.
8. **The exam** on the 128 days, once: more right marks than ProbTor at the same number. For it the same recipe is learned without days within 2 of these.
9. **Block 2,** on the parent session's direct word, after the keeper's "frozen and checked".

**At most ten tries** (GAIN.md) between steps 3 and 5. A try is every time a result against tornadoes could change what is done next, the dropped ones and other seeds too. What the learning settles by itself inside the folds, by a way fixed in the rule, is none.

## 4. What it is judged by
**Good enough?** Block 2, the four limits of `RULES.md`, like versions 1 and 2.

**Better?** One number: **tornadoes with a right mark that began before touchdown, at 2.7 marks a day.** Version 3 is called better only if all of this holds, **against version 1 and against version 2, both:**
- the 99% range of the difference is above zero, and the middle also without the three biggest days;
- it has at least 95 of 100 as many right marks in all;
- of EF2 and stronger it finds no fewer.

It is counted once, on block 2 and the live season together (part 5). What block 2 shows about it alone is a first look and is called so. *What can be seen there, roughly:* with about 1,500 tornadoes 2 of 100 more before touchdown pass in every second case, 3 of 100 more in nine of ten. Less can't be shown.

**No sentence with "best on the market".** We can count against ProbTor, TVS and the warnings, and against TORP if its authors help. What companies sell can't be counted from outside. Allowed is what was counted: "on so many days more right marks than NOAA's ProbTor at the same number of marks".

## 5. The live season, February 1 to June 30, 2027
**Yes, version 3 may be judged on it as a third entry, from the archives with the files' real upload times** (`UNSEEN.md`), if it is frozen in time.
- **Handed over by January 28, 2027, 12:00 UTC,** so that the keeper can check it, and frozen, pushed and entered in the table of `UNSEEN.md` **by January 31, 12:00 UTC.** Later: no entry for this season, no exception. It then gets its own 150 days after its freeze, and "better" is counted on block 2 and those.
- **The correction for three tries:** its four limits on this season use 97% ranges instead of 90%. "Better" needs 99% against both others. The count of version 2 against version 1 stays as it is.
- All three are told together, whatever comes out.
- It isn't in the hidden live run (`LIVE-PROOF.md`): that stays with versions 1 and 2.
- **The date is no reason to hurry.** Block 2 doesn't run away, and a version frozen half-ready has used it up.

## 6. What the builder hands the keeper
| When | What |
|---|---|
| Before loading | the rule (step 1), pushed; the list of files and sources with their licenses |
| Always | `LOOKS.md`: one line for each look at an outcome, written before its result is known and finished afterwards: time by the clock, days, what was asked, the number, what was done with it. Also failed runs, dropped ideas and looks by mistake |
| With the reader | its locks, tried on a shut day; the first day's files with upload times, so that the keeper can check some |
| Step 3 to 5 | the rule's commit before, the result's commit after, the rows that were counted, so that the keeper can count again |
| Before the gate | code, weights and both lists frozen with SHA-256; the rows for the 714 days without any outcome |
| At the freeze | one folder as in RULES.md, "Handing a candidate over"; rows of six open days; what it learned from, day by day; every choice made by looking at results |

**Who:** one session, path 1's, alone at first. It doesn't work on the app's storm pages, as before. Whoever joins later is named here first.

---
*Changes:* none yet.
