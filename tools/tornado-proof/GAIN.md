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

## Inputs that people steer
Some data exists or looks different *because* a forecaster expected a tornado: the satellite's one-minute sectors that are pointed at dangerous storms, extra weather balloons, and how the radar scans (pattern, extra low scans). They are there in time, so they aren't a leak in time, but they carry a person's forecast, like a warning does. Such a thing is not an input by itself ("a one-minute sector is there", "an extra balloon went up", the scan pattern). If measurements from it are used, also count once without them, and say so.

## If marks are ever drawn on a live map
The judge moves every mark on with its storm, minute by minute. Its numbers only hold for a map that does the same, or that says the time of the mark beside it. The app's live storm list is about 8 minutes old in the middle (measured by the session that builds the app, not here): a mark that stands still is soon behind its storm.
