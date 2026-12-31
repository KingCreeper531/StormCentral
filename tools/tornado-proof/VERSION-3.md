# Version 3: its days, its one test, and what the builder hands over

> **It ended on December 31, 2026, 20:24 UTC, by its own rule.** Neither the radar-only package nor the new network adds anything on top of version 2 (tries 6 and 7a, both counted twice). No freeze, no gate, no exam, no block. What follows is how it was planned; what came out stands in `tools/tornado-ai/version-3/RESULT.md` on tornado-ai-2 and in `LEDGER.md`. Block 2, the gate's 714 days and the 128 exam days are unopened and stay shut until a new rule names them.

Written 2026-12-29 03:03 UTC by the keeper, asked by the parent session, before anything was loaded for it. Versions 1 and 2 stay frozen and go their way unchanged. **There is one version 3 and one block for it.** It may take weeks or come to nothing; a no is written down like a yes.

## 1. What is new in it, and what isn't
`where-lost.md` (tornado-ai-2) says where most is to be won: **the same storms, sooner sure.** At most 28 of 100 tornadoes more before touchdown, 38 of the strong ones. That is a ceiling nobody reaches.

**The storm's surroundings are not new.** Version 2 knows them: its second path reads NOAA's hourly model (instability, shear, helicity, moisture, the model's own rotation; `surroundings.py`). All 55 columns of it brought nothing clear on 100 and 200 days. Eight measures were kept: 0.3 more right of 100 at 4 marks a day, 0.8 at 13 (tornado-early, ROUNDS.md). The reason given there: storms of one day share the same air, so it can hardly choose between two of them. And under a warning, wrong marks hardly differed in it from right ones.

So the builder's rule first says **what version 3 will know that version 2 doesn't,** in one sentence each. What hasn't been tried, as far as the ledger shows: a network of our own that sees the radar and the air together and learns from many more years; a storm's last hour as a whole and not as single numbers; temperature and moisture as measured near the storm (measured wind has failed at a gate). That is a list, not advice.

## 2. The days (`version-3-days/`, made by `version_3_days.py`)

| List | Days | What for |
|---|---|---|
| `learn` | **1,045:** October 14, 2020 to 2025 | Learning, choosing, every try. All used up before: the days of 2020 to 2022, the 232 of the join, the 55 of the exam, 21 others |
| `old` | **1,132** of 2015 to October 2020, 3,923 tornadoes | Learning only, **once they are released** (below) |
| `gate` | **714** of 2015 to October 2020, 2,458 tornadoes | One count of the new part, once (part 3). Until then nobody loads a tornado, report or warning of them |
| `exam` | **128** compare days of 2023 to 2025 | One look for gross mistakes, once. Not learned from, not chosen on |
| `october` | 307 | **Shut.** They wait for version 2 against version 1 |
| **block 2** | 170, secret | **The test of version 3,** once |

- **`old` is still shut, because the radar-only question comes first** (`RADAR-ONLY.md`). It is about the same days and nearly decided: if its brake on `teach` fails, all of `old` is free at once. If it passes, the days of `first` are free after their count, and those of `second` when they are no longer needed. The keeper says so in the ledger. Until then version 3 learns from `learn`.
- **If the radar-only ideas win, they are in version 3 from the start, all 31.** If they don't, none is. What `RADAR-ONLY.md` says about a version 3 and block 3 is replaced by this page.
- **Version 2's own chance is clean only on 308 of the 1,045 days** (2023 to 2025: 232 of the join, 55 of the exam, 21 to be made). So steps 3 and 5 below are asked on those.
- **140 of the 714 gate days** were looked at with their tornadoes by the storm twins, another study. The builder has not seen its tables of days and doesn't open them.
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
6. **The gate, once:** on the 714 days a list from raw radar, the lists, and the measures of the air that version 2 knows (eight; seven if the instability of the lowest 3 km isn't in the model's files before December 2020), with the new part and without. The one number of part 4, 99% range above zero. The keeper counts. If it fails, there is no version 3 with this part. *If the new part needs something that doesn't exist for those years, the rule says so at the start. Then the gate stays shut and the brake needs the 99.5% range above zero.*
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
*Changes:*
- 2026-12-29 03:07 UTC, before anything was loaded: three points of the builder taken in (308 days with a clean chance of version 2, seven measures of the air at the gate, the storm twins' days), and the number of tornadoes on `old`.

- 2026-12-29 16:43 UTC, before try 2 is known: TorNet's samples were allowed for the network as one more try, and left out again the same evening on the builder's advice; one more try with our own old days takes their place, and the 560 days of `first` in `old` are free for learning after the count on `first` (`THREE-TESTS.md`, 2).

## The keeper's yes to the builder's rule
`tools/tornado-ai/version-3/RULE.md` on tornado-ai-2, e5293e865 (read 2026-12-29 03:07 UTC): **yes, with these changes.** It binds once they stand in it.
1. **Try 1 may run now,** on the 232 days, but **without the TORP rebuild:** the third voice is closed in every form on used days, and its numbers beside ours aren't public before TORP's authors have them. So path 1, path 2, networks A and W.
2. **Tries 2 to 4 wait** until the radar-only package has failed its brake, or has passed it and is frozen. Network A is part of it.
3. **"Three times the tornadoes" is 2.8 times:** 2,151 on `teach` and 3,923 on `old`. The line in try 2 is read off there. How the three points are weighted is written down before the first is known.
4. **The first chance in the network's last layer** comes, for every row, from a first step that hasn't learned from that row's day; for the left-out fold also from none that learned from days within 3 days of it. The rule says how that is done for the rows that teach.
5. **The brake (try 6) also asks** for the other two conditions of part 4: at least 95 of 100 as many right marks as version 2, and no fewer of EF2 and stronger.
6. **What the 5 in try 5 means:** by the builder's own table 5 more pairs are worth hardly anything at the marks. So a pass there only opens the brake and is no sign of a gain. That isn't changed, as the brake asks the real question.
7. **Freeze by March 31, 2027, or not at all:** agreed. "Better" is then counted on block 2 and the 150 days after the freeze. No entry for the season from February.
8. A changed network, another aim or another number of looks after a no is a new idea. The three unused tries are for mistakes only, and each mistake is named.

## The radar-only package in version 3 (2026-12-30 03:35 UTC)
It won its count (`RADAR-ONLY.md`, "The result") and the builder has counted the same with a program of its own (tornado-ai-2, e47d2bb29: 394 to 492). **So `old` is free for learning from 2026-12-30 03:35 UTC on, all 1,132 days,** because `second` isn't needed. The gate, the held days, the blocks, `october` and the days of `second` that aren't in `old` stay shut.

"In version 3 from the start" (part 2) was too quick: it won over a list that knows neither ProbSevere, MRMS nor TorNet. So it has to pass a brake against version 2 first. The builder's proposal is `version-3/PACKAGE.md` (e47d2bb29): **yes, with these seven points.** It binds once they stand in it, and nothing for it is read before.
1. **The brake's number is the one version 3 is judged by** (part 4): tornadoes with a right mark before touchdown at 2.7 marks a day, at least 1 of 100 more in the middle and above zero without the three biggest days. Beside it: right marks in all don't fall (middle), and no fewer of EF2 and stronger. Right marks alone would let something through that block 2 isn't asked about.
2. **Which row gets which numbers** is written down: version 2's rows aren't the radar-only list's rows, and those of its second path have no listed storm. So: the storm a row belongs to, how far away at most, how old the numbers may be, and that they were known at the row's time. What finds none keeps version 2's chance and place.
3. **The borders:** from which chance of version 2 on the step speaks, as a number fixed by marks alone. Below it the chance stays.
4. **Place 31 goes to every row that gets the numbers,** those of the second path too, or to none of them. Which one is written before anything is read.
5. **Two rehearsals,** as for the radar-only list: with the other storm's place and with the place of version 2. At most 5 of 100 may pass in each.
6. **The gate, if T is in:** its plain list has the package **and** the seven measures of the air, as in part 3.
7. **The gate, if T isn't in, stays shut.** Its question about the package is answered: `first` was its gate, with 99.7% where 99% is asked. One thing was open there, the air. So on `first`, which is used up for judging anyway, both lists get the seven measures, learned on `teach`, and the package has to be ahead with the 99% range above zero. That can only stop it. The 714 days are kept for something new.

8. *Added 2026-12-30 03:36 UTC, on reading the page with the seven points (c91dde6a7):* the 21 days that version 2's rows still have to be made for are days of the reserve, and 13 of them lie within 3 days of a day that path 1's final second step learned from. So they get the second step of their own fold, not the final one.

*What has to stand beside every number of this brake:* most of the ideas were found or judged on 232 of the 308 days. A pass opens the way and shows nothing. Eight tries of ten are planned with it, two are for named mistakes only.

**The order after tries 3 and 4** (agreed 2026-12-30 13:32 UTC, before anything of the 308 days is read; `version-3/PACKAGE.md`, last part): one reading of the 308 days; the package's brake against version 2; then *try 7a, the ninth of ten:* the network as it is then, learned on `teach`, at the same chance of the list that is left, networks A and W beside it. At 2 pairs of 100 or more the way goes on as written: the extra try with the 560 days, the other 572 only if that brings 2 more than `teach` alone, then try 7. Under 2 the network ends there. *Why 2 and not the builder's 3:* on top of a list that already knows much of the same, today's network can have only a small part of what a grown one adds. The look can only stop, and between it and try 7 nothing changes but the days the network learns from.

**The package's brake: no** (2026-12-31 19:27 UTC, counted again by the keeper with the same numbers). On the 308 days version 2 with the package has 247 tornadoes marked before touchdown, version 2 alone 252; 20 more were asked. So it stays out, whole, and `first` needs no second question about the air. What remains of version 3 is the network, asked in try 7a at the same chance of version 2. If that ends too, there is no version 3 by this rule.
