# When is a gain a gain?

Written 2026-12-24, when six sessions were building on the same days. It adds to RULES.md and changes nothing there.

**The problem.** A 90% range that lies above zero happens by luck once in twenty useless ideas. Six sessions with ten ideas each make sixty tries: about three would look like a gain without being one.

## The bar
1. **One number, named before counting:** right marks *or* early right marks, at one number of marks a day (2.7 unless you say otherwise), on days that are named too. Everything else is shown, but decides nothing.
2. **The 99% range of the difference has to lie above zero,** instead of the 90% range. With sixty ideas that lets through 0.3 useless ones instead of 3. Use at least 10,000 draws of blocks of 5 days.
3. **It has to stay above zero without the three biggest days** (middle value; the range is shown). All sessions share the same few outbreaks, so the same luck can fool all of them.
4. **Every try counts,** also dropped ones, other settings and other seeds, and each is written down before its result is known. At most ten a session. Beyond sixty in all, the range becomes 99.5%.
5. **What only passes at 90% is a lead.** It may be tried once more, unchanged, on days that weren't looked at for it. Above zero at 90% there as well: it counts.

Not a gain: fewer minutes late, a better score of the learning itself (AUC, log loss), or a better row picked out of several.

6. **A better place is not a better forecast.** If a candidate gains by moving its marks, the opponent is moved the same way before the two are compared. What is left is the lead; the rest is called a gain of the place.

7. **Days that chose an idea don't decide about it.** If ideas or settings were picked on some days (a gate), the one number is counted on others.
8. **Times in a log are taken from the clock** (`date -u`). What shows that a rule was there before its result is the commit, so a rule is pushed before the count starts.
9. **A bigger mark isn't a better forecast.** It catches more tornadoes even if it knows nothing more. So a mark of another size or form is compared at the same ground covered, and its opponent gets the same form. Marks along a line of storms were tried that way and didn't pay (WIDER.md): marks stay points with 10 km around them.

10. **A gate asks its question where marks begin.** tornado-ahead's score told storms apart well (67 of 100 pairs), but mostly at chances far under the level of a mark, and gave no better marks. So count pairs only at chances from about half the level on, or show them there beside the rest. And 50 of 100 isn't the zero when a *line* is compared in pairs of nearly equal chance: with a gap of up to 0.2 in the log odds the old line itself wins 52.5. So the new line's share is held against the old one's in the same pairs. It can lie below 50 too (47.4 in tornado-ahead's gate), and then pure chance would beat it. So a *separate* number, one that isn't a line made from the old one, has to lie above 50 as well, both with the same range (added 2026-12-25, before any number of a network was counted there).
11. **Ask on top of the best there is, and ask that first.** *Learned from version 3 (2026-12-31 20:26 UTC):* the radar-only package won 98 right marks over a list that knew neither ProbSevere, MRMS nor TorNet, and nothing over version 2; the new network led by 11 to 16 pairs of 100 over that list, and by none over version 2. A win over a weaker list is no lead. So a new idea first shows, small and cheap, that it tells storms apart at the same chance of version 2. Only then is anything large read or learned.

## With more than ten sessions (since 2026-12-24 22:11 UTC)
Four more sessions started tonight, all on path 1's storms. This holds for every deciding count whose rule wasn't pushed before that time.

- **The bar is the 99.5% range.** With ten deciding counts, a useless idea passes by luck on one of forty such evenings.
- **Choosing and gates:** the 140 days of `storms/chosen-140.txt` (tornado-tables).
- **One count, once, of one named version, on all 280 other newer days.** Not on halves: a small change moves the right marks at 2.7 a day by about 13 up or down by chance on the 280 days. So a gain shows there from about 37 more right marks on (13 of 100), but on a half, with the same bar, only from about 26 of 143 on (18 of 100).
- **What passes only at 90%** (and stays above zero without the three biggest days) is a lead. It isn't counted again by itself: it goes to the joining session, because several small gains together can show where each alone can't.
- **The reserve: the 140 open days beside the exam.** They are for the joined version, once: with everything that passed, and as a second version with the leads as well. Nobody else counts there. The one exception is path 1's look at early marks, named before. Sessions whose idea goes on deliver their columns for these days without counting anything. *Added 2026-12-25: 21 of the 140 days had already been read by path 2, and 18 of them had helped to choose its recipe. So the joined version is decided on the other 119, and all 140 are shown beside it. Path 1's levels are set on all open days, these included; that doesn't touch a comparison at the same number of marks.*
- **Count with `gain.py`,** so that all do it the same way. It also says what kind the right marks are:

| Right marks of net-line on the 280 days | 2.7 a day | 5 a day |
|---|---|---|
| a tornado still to come: a forecast | 139 | 184 |
| tornado already on the ground | 116 | 151 |
| tornado just over (at most 5 minutes) | 31 | 43 |
| all | 286 | 378 |

- **Only about half of the right marks are forecasts.** So every result shows the three kinds. A gain that lies only in the last two is told as "confirms better", not as "warns better".
- **A new rule for when or where a mark begins** also has to keep the forecasts: the difference in "to come" isn't below zero, with and without the three biggest days. Otherwise waiting would be paid. And ProbTor gets the same rule before a lead over it is told.
- **New numbers go into the second step beside path 1's own inputs** (first chance, ProbTor, the network's values), learned anew in the usual folds. Not on top of `second`: that chance already knows the judged days.
- **Reports stay out of every candidate** (RULES.md). A report says that a tornado was seen, and the truth is made from the same reports, so a mark that follows one is right almost by itself. What reports would add may be measured, and is always shown apart.

## In the joined version
- A part goes in only if it has passed the bar by itself **and** adds something on top of what is already in, by the same bar, on open days that aren't compare days.
- **Same folds for every path:** `fold()` and `apart()` in `tornado-look/v2/train.py` (blocks of 14 days, five folds, 3 days apart). Both older paths already use them.
- **The second step must not learn from scores that know the judged days.** For a day the second step learns from, the first model's score came from a fold that had learned from the days now being judged. With two or three numbers in the second step that hardly matters. With many inputs or trees it does: then learn the first models again for each outer fold, without its days.
- **Late files count when they came.** An upload more than 30 minutes after the time in the name isn't a later copy by itself. Only what was copied days or months later has lost its time (ProbSevere until March 21, 2023).
- Shared tables say for every value when it could be read, and for every score which fold it comes from.

## The compare days
They are worn. Both older paths have looked at them many times (LEDGER.md), one chose the best of five ways on them, and the other had 80 of them among the days its ideas were chosen by. So:
- They say how the versions stand to each other and to ProbTor. **They no longer prove anything, and nothing is chosen by them.**
- Only the joining session counts on them, once for each kept version, five times at most.
- A version that is worse there than the one before, with the whole 90% range, goes back.

## Before a block is opened
1. The four limits of RULES.md are met on open days outside the compare days, each day scored by a model that hasn't learned from it.
2. The candidate is frozen: code, model, levels, hashes. I look for leaks.
3. **One exam** on the 55 closed days of 2023 to 2025 (`closed-days.txt` of the builders), which no path has learned from. The candidate needs more right marks there than ProbTor at listed storms at the same number of marks. 55 days are few: the exam is there to catch a gross mistake before a block is spent, not to prove anything. Once for each frozen version; one that fails gets no second look there after small changes.
4. Then one block, once. Only that decides.

### Days beside the exam days
Decided 2026-12-24, 19:00 UTC, before the exam was used. The 55 exam days have 126 tornadoes. Within 3 days of them lie 239 of the 688 other free days since 2023, with 657 of 2,790 tornadoes. Leaving all of those out everywhere would cost more than the exam is worth. So:
- **A candidate is frozen as one recipe and two models,** both with a hash before the exam: the same inputs, settings, seeds and levels.
  - **The exam model** has learned from no exam day and from no day within 3 days of one, in every path and in every joining step.
  - **The final model** has learned from all free days but the exam days. It goes to the block. The closed weeks have their own clear days around them, so nothing touches there.
- **The two may not differ in anything but the days.** The levels come from the open days, not from the exam.
- **Choosing ideas** on the days beside the exam stays allowed, for every session. A choice between a few ideas carries far less over than learning does, and without these days the newer years would lose a third of theirs.
- **What that means for the exam:** some weather systems of the exam days were already on the neighbouring days when ideas were chosen. The exam can therefore look a little too good. It still shows a gross mistake, and that is all it is for. A good exam is never quoted as a proof. **Only the block decides.**

### The level
Decided 2026-12-25. A candidate's strong level is set before the freeze, on the open days, each scored by a fold that hasn't learned from it: the value that meets the four limits most often in made-up proof blocks (`made_up_blocks.py`). It is a value of the score, not a number of marks a day, because calm and busy times differ. After the exam or a block it isn't moved any more.

## Inputs that people steer
Some data exists or looks different *because* a forecaster expected a tornado: the satellite's one-minute sectors that are pointed at dangerous storms, extra weather balloons, and how the radar scans (pattern, extra low scans). They are there in time, so they aren't a leak in time, but they carry a person's forecast, like a warning does. Such a thing is not an input by itself ("a one-minute sector is there", "an extra balloon went up", the scan pattern). If measurements from it are used, also count once without them, and say so.

**Learning from warnings** (since 2026-12-25). A warning may be what a model learns *towards,* like a report; it is never what the model reads. But then the trap above is at its deepest: whatever the forecaster did to the radar goes with the warning. So such a model gets no times between scans, no pattern, no number of rays, no pulse rate and no angles, its looks lie at fixed steps back, and a control that sees only those numbers shows how much they would have told.

## If marks are ever drawn on a live map
The judge moves every mark on with its storm, minute by minute. Its numbers only hold for a map that does the same, or that says the time of the mark beside it. The app's live storm list is about 8 minutes old in the middle (measured by the session that builds the app, not here): a mark that stands still is soon behind its storm.
