# Lightning, the frozen version: the rule for the 60 check days

Written 2026-12-25, before any check day was opened. One count, once, after somebody who didn't build it has looked for anything from after "now" or from the same storm on both sides.

**What is frozen:** try 4 of `../ROUNDS.md`, all three ideas in one model (`model.txt`): the chance of a cloud-to-ground stroke within 10 km in the 30 minutes from "now". Same inputs, settings and seed as on the open days, no fifth try.

**One thing differs, the days.** 26 of the 60 check days lie next to a learning day. A model of all 150 days could have seen the same storm the evening before. So it learned only from the 93 open days more than 3 days away from every check day (`learned-from.txt`). The curves for the MRMS chance and the simple rule are made of the same 93 days.

**It holds if, on the check days:**
- **A.** more first strokes seen than the MRMS chance's 50% within 10 km, covering the same ground: 99% range above zero, also without the three days with most first strokes.
- **B.** in every tenth from 10 to 90 with at least 2,000 places on at least 20 days, said and came at most 5 points apart, for all places; and its Brier score better than the MRMS chance's curve and than the simple rule's, 99% ranges. **Also needed here, stricter than in `PLAN.md`:** the 5 points for places without a stroke yet and with one, each by itself.

A and B are decided each by itself. No second count on these days, whatever changes.

**"The same ground":** the level of the frozen version is set so that it covers as many places as the MRMS 50% does on the days counted. No truth goes into that, but nobody live could do it. So a level fixed beforehand on the open days (`level.json`) is printed beside it, with the ground it covers.

**Rehearsal** on the 57 open days it didn't learn from (some lie next to learning days, so this proves nothing new): A +25.3 [22.3 to 28.2]; at the fixed level +24.5 [21.5 to 27.4] on 98 [90 to 108] of 100 of the ground. B: farthest off 4.2 points for all places, 4.0 without a stroke, 4.5 with one. **It says too much in the middle, so B may fail at 5 points.** Known before, and not repaired.

**What stands in for lost files:** nothing is invented. A late or missing grid means the newest that had come, at most 15 minutes old. None of the chance: the MRMS says 0. No radar aloft or rain, or no strokes to know the truth: that time is left out for both sides. Upload times lost in the archive: one of about 610,000 radar, stroke and satellite files looked at.

**Whatever comes out:** over the MRMS chance only, LightningCast wasn't compared, so never "better than NOAA". Thunder heard means go inside, whatever the number says; a low chance is never "safe".

```
python hashes.py check
python ../look.py <tables> ../check-days.txt 3
python score.py <tables> <chances> ../check-days.txt
python ../judge.py <tables> <chances> all
python fixed.py count <tables> <chances>
```
