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
