# How often does the radar contradict the record we learn from?

Asked on 2026-12-30 (06:26 UTC). Written before anything was counted. **Only a count: nothing is learned, none of the six tries is used, no gain is claimed.** Not done before by anybody, as far as the ledger and the logs of the paths say; `WHERE-LOST.md` names it as untested.

Two things hold whatever comes out. **The judge's truth never changes:** right and found stay counted against NOAA's record, for us and for ProbTor alike. A cleaned key could only ever be used for learning. And the rule below sees only radar, storm lists and the record, never what a version of ours said, except that the readings exist only where the radar-only first chance reached its reading border.

## Days and readings
- **The 244 days of `teach`** (October 2020 to 2022) whose radar was read here for the radar-only question: free for learning. No other day.
- **Nothing is read anew.** For each storm and volume of its nearest radar the table has: the strongest rotations within 15 km of where the tornado usually is, with place and speed, and the area of low correlation (below 0.80, with 30 dBZ or more) within 3 km of the strongest one of 15 m/s or more.
- **Only within 100 km of the radar.** Farther out debris isn't clean (`tornado-so-far`) and low rotation is above the beam's sight.

## What counts as clear debris
One storm's look with 2 km² or more and rotation of 20 m/s or more; or two looks in a row, at most 12 minutes apart, with 1 km² or more each (rotation 15 m/s or more, by the table's own making). Its place is the rotation with the highest shear within 7 km of the look's middle, else the middle.

## The one rule for all storms
A look and a tornado belong together if the look's place, moved with the storm to the other's time, is within 10 km. In this order:
1. **Begun earlier.** Clear debris 5 minutes or more before the recorded start, going on without a gap of more than 12 minutes until the start, and no other recorded tornado within 10 km there in the 15 minutes before or at the look: the start moves to the first of these looks, the place too.
2. **Another place.** In the look nearest to the start (at most 4 minutes off) no rotation of 10 m/s or more within 5 km of the recorded place, but one of 20 m/s or more 5 to 15 km from it: the start moves there.
3. **Begun later.** No rotation of 10 m/s or more within 5 km of the recorded place in any look from the start until 6 minutes after, and within 30 minutes a look of the same storm with clear debris: the start moves to that look.
4. **Not in the record.** Clear debris with no recorded tornado within 10 km from 30 minutes before to 30 minutes after: a new one, from the first of its looks to the last.

## What is counted
- **A learning example** is a row of a storm as in version 3's try 2: first chance 0.02049 or more, a look at most 12 minutes old, here within 100 km. Its answer is made by the same function (`tornado-ahead/base.py`): yes, a tornado still 3 to 30 minutes away; left out, one already down or nearer; no. Each storm and half hour weighs one, shared by its rows.
- **The number:** examples that become yes or stop being yes under the new key, for each 100 examples that are yes in the record.
- **The noes aren't the measure.** They are some thirty times as many, so a share of all examples would be under 5 of 100 whatever the truth is.

## Stop rule, set before the count
**Under 10 of 100: closed, written down, no second look.** Why 10 and not 5: if a tenth of the yes answers are wrong, a comparison of pairs at 64 of 100 loses about 1.4 of its 14. Version 3's tries need 2 pairs to see anything at all. So below that even a perfect cleaning couldn't be shown.

At 10 or more it goes on only if two things hold as well: the lower end of the 99% range (5-day blocks, 10,000 draws) is 5 or more, and it is still 10 or more when rule 4's share is cut by what is found on days without any recorded tornado (there clear debris is mostly hail or bad data). Then learning from the new key would be a separate try with a rule of its own.

## Told beside it, deciding nothing
- Tornadoes with a look near the start within 100 km: how many get another start by more than 5 minutes, by rule, by EF number and by distance (0 to 50, 50 to 100 km).
- **Only among those with clear debris at any time:** how many had it 5 minutes or more before the recorded start. That is the fairest guess of how often the record is late, because a tornado without debris can't be judged.
- The same with a looser sign (any debris at all with rotation of 15 m/s), as a ceiling.
- **Does the rule see an error at all?** Every recorded start moved 10 minutes later by hand: how many of those with clear debris it moves back.

## What I expect
5 to 8 of 100, so closed. Most weak tornadoes throw up no debris the radar can see, and those are the ones whose minute is least sure. **A no therefore says only that the radar can't mend the key, not that the key is right.**

**What it can't see:** debris rises some minutes after touchdown, so rule 1 still comes late; tornadoes under the beam; errors under 5 minutes.

## Tried before the count, with made-up tornadoes only (no record read)
The whole program ran on 400 made-up tornadoes at random storm rows. **Even that wholly wrong key was contradicted only seldom:** 31 of 279 tornadoes, and 17 yes answers of 100 changed (13 with rule 4 cut). So the radar sees only a small part of what is wrong, and 10 of 100 would be much. Nothing in the rule or the stop was changed after it. It makes the last sentence above weigh more: **under 10 closes the idea of mending the key by radar, and says little about how right the key is.** What can say something about that is the line on tornadoes with clear debris.

## Added on the keeper's word (2026-12-30, 06:32 UTC), before the count
The keeper's yes is for one count, with these four:
1. **The other error: does the rule move a start that is right?** Taken are recorded tornadoes with clear debris within 5 km of the recorded place in the first 10 minutes. The debris from 45 minutes before the start until 10 minutes after it is left out, and it is counted how many rules 2 and 3 still move. A stronger rotation 5 to 15 km away is often only the neighbour's. The number is told whatever comes out. **At 10 or more it goes on only if this is at most 1 in 20 as well.** (Rule 3 can hardly work there, since it needs debris; so this is a test of rule 2.)
2. The result says in the same sentence that a wholly wrong key would change only 17 of 100, so that "closed" was nearly certain beforehand.
3. The words are "the radar and the record differ", not "the record is wrong": surveyors see things the radar doesn't. Totals only, no single tornado, no day, nothing for the app or a page for people.
4. If it isn't closed, a cleaned key is a new idea with a rule of its own, not part of version 3's, and it doesn't touch path 1's tries.

The line on tornadoes with clear debris is given with its count and its 90% range. It decides nothing.

## The first count is void: my mistake (2026-12-30, 06:34 UTC)
Counted once at 06:33 UTC with 7936c3146. **Every look stood about 6 km off its place.** The table's direction and distance (`az`, `km`) lead to the storm list's place, but rotations and debris are measured from where the tornado usually is (5 km behind, 3.7 km to the right). The program took one for the other. It showed because the rule "moved" 14 of 36 tornadoes of EF2 and stronger, the best surveyed ones, and changed more than for a made-up key.

What it said, for the record only: 19.4 of 100 [99%: 11.7 to 30.9] changed, 1 of 6 confirmed starts moved all the same, 1 of 31 with clear debris early (`results/answer-key-wrong-places.txt`). By the letter that is closed too (1 of 6 is more than 1 in 20), but it says nothing about the record.

**Mended:** `middle()` in `answer_key.py`, with a test. Nothing else is changed: not the rule, not the stop, not the days. Checked without the record on 817 looks of 40 days against the frozen package's own place: 0.1 km apart in the middle, 3.5 km at 95 of 100 (there the row that was asked for isn't in the small table). With made-up tornadoes the mended program changes 19.5 of 100, 16.2 with rule 4 cut.

**A second count needs the keeper's yes.** Known by then: the numbers above, so it is no longer blind.

## Before the second count (the keeper's yes, 2026-12-30, 06:35 UTC)
The keeper checked the mistake in the frozen reader and allowed one more count with e08d71421, the last one:
1. Both counts stay on this page, the void one with its reason. The second is **not blind**.
2. "At most 1 in 20" needs at least **20 confirmed starts.** With fewer it can't be shown, and it is closed whatever the 10 of 100 says: "too few", not "the rule is bad".
3. No third count, for any reason. If another mistake turns up, it is closed and told.

## Result: closed, no third count (second and last, not blind, 2026-12-30, 06:36 UTC)
**13.0 of 100 yes answers would change [99%: 6.2 to 24.1], where a wholly made-up key changes 19.5 of 100, so "closed" was likely beforehand.** It is closed for two reasons, each enough by itself:
- with rule 4 cut by what clear debris does on days without a recorded tornado, **7.7** are left, under 10;
- only **16 starts are confirmed** by the radar, fewer than 20: too few to show that the rule leaves right ones alone. None of the 16 was moved.

The first count said 19.4 and is void, because every look stood 6 km off its place.

**Where the change comes from: hardly from the recorded tornadoes.** Rules 1 to 3 change 0.6 of 100. All the rest is rule 4: clear debris where the record has nothing. A part of that is hail or bad data; which part can't be said here. Of all examples 0.23 of 100 change.

| 316 tornadoes with a look near the start, within 100 km | |
|---|---|
| start and place left as they are | 308 |
| another place | 6 |
| begun earlier | 2 |
| begun later | 0 |

- **Of 39 with clear debris, 2 had it 5 minutes or more before the recorded start:** 5 of 100 [90%: 0 to 11]. Clear debris is seen at 14 of 39 of EF2 and stronger, 13 of 132 of EF1, 12 of 145 of the rest.
- The looser sign (any debris) is no use as a ceiling: it would make more new yes answers than there are in the record (156 of 100), nearly all where nothing is recorded.

**What this doesn't say.** Radar and record seldom differ by this rule, but the rule sees little. Recorded starts moved 10 minutes later by hand were moved back in only 1 of 20 cases. The likely reason: only the minute was moved, not the place, and in 10 minutes a storm is often 10 km farther on, so by this rule look and tornado no longer belong together. **So a wrong minute at the right place mostly goes unseen here, and the 2 of 39 are no proof that the minutes are right.** That is a weakness of the rule as it was written, not looked for before the count. By the keeper's word there is no third one.

Output: `results/answer-key.txt`; the void one: `results/answer-key-wrong-places.txt`.
