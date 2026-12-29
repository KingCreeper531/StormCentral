# A bigger AI on many more storms: does TorNet help?
On paper, 2026-12-29. Nothing of TorNet was loaded, not even its catalog; its facts are from its paper (arXiv 2401.16437), its GitHub and its Zenodo page. Changes nothing in `RULE.md` until the keeper says so.

**In short: more storms, yes, but our own and not TorNet's.**
- **On the days we may learn from now, TorNet has no new tornado.** Its tornadoes come from the same NOAA record as ours. What it has beyond our 663 days lies in 2015 to October 2020 (shut until released, and most of the rest stays shut) and in August 2013 to 2014 (shut).
- **The same storms from the raw files fit better and are nearly there.** The reading for the radar-only question makes network A's picture on 707 old days as it goes. 560 of them are on the list `old`. Once the keeper releases them after the count, that is **nearly twice our tornadoes, with no download, no other grid and no other choice of storms.**
- **Honest odds:** that TorNet's samples bring +14: 1 in 20. That our own doubling brings 2 more pairs of 100: 1 in 3. That it points to +14: 1 in 10.

## a. Does TorNet hold up?
**The grid is no obstacle.** Its box is 120 rays of 0.5° by 240 gates of 250 m, tilts 0.5° and 0.9°. Our reader cuts the same box, because it was built for the TorNet network. Reflectivity, velocity and correlation are all there.

| What differs | Why it could fool a network | What it would take |
|---|---|---|
| **Which storms.** About 6.8 of 100 samples have a tornado; of the others about a third come from warnings, the rest from other cells | the set itself says how likely a tornado is | our own listed storms inside each box, our own rows and labels, never TorNet's yes or no |
| **The middle.** The box is centered on the listed cell nearest to the tornado (or the track of the warning), the same place for all four scans | the storm walks into the middle of the picture, toward a place known only later | our picture cut anew at each scan's own listed place |
| **Motion.** Not in the samples; we need it for "up" and for velocity without the storm's motion | another meaning of the same channel | motion from our storm lists |
| **Time.** Four scans 5 minutes apart. Three looks before a touchdown leave at most 5 minutes until it; our aim is 3 to 30 | with fewer looks the warning time grows to 10 or 15 minutes, so **the number of looks would give the answer away** | the same pattern of missing looks for storms with and without |
| **Velocity** unfolded by another program | seams look different | the network can't be told; only measured |
| **Same tornado twice:** samples run minute by minute along a track | few storms count as many | weight by tornado; out with everything within 3 days of a left-out fold |

**Two checks before any result:** a network that only has to say which set an ordinary storm's picture is from (over 55 of 100 pairs: the sets can be told apart); and dealt-out labels on TorNet's part, which must bring nothing.
**What can't happen:** a false win by such a trick. It is judged only on our own rows, so a network that learns the difference merely gets no better. The danger is a false *no*.

**After all these repairs what is left of TorNet is its radar pictures of storms we could read ourselves.** It saves download for `old` (its yearly files 2015 to 2020 are about 95 GB, ours would be 2.4 TB). But half of `old` is being read already, and the other half costs about 25 machine hours.
Also: the finished TorNet network, learned from those ten years, is already in versions 1 and 2. And in its own paper pictures beat plain numbers only a little (AUC 0.874 against 0.856).

## b. Beside try 2
**After it, as a fifth point, with our own days.** Try 2 stays as it is: an eighth, a quarter, half and all of `teach` (2,151 tornadoes), a line, read off at 2.8 times.
- **Proposed fifth point:** `teach` and the 560 released days, roughly 4,100 tornadoes (worked out from the share of days, not counted), 1.9 times. Judged on the same left-out folds of `teach`, same settings, three seeds.
- **It replaces guessing by measuring:** the line then has to reach only from 1.9 to 2.8 times.
- **It goes on only if** it beats "all of `teach`" by 2 pairs of 100 or more **and** the line through all five points (weights 1, 2, 4, 8, 16) still reaches +14 at 2.8 times. If the first four points say no, the fifth is run all the same, once; it can turn a no into a yes only by both conditions.
- **It is a new idea for the count of tries:** seven planned, this makes eight of ten. To be decided by the keeper **before the first point is known.**
- **I'd leave TorNet out.** If it is wanted all the same, it would be a try of its own, only on days released for learning, for +14 and at least 2 pairs over our days alone.

## c. If more storms help
**Only then a bigger network,** one size, named beforehand: three times as wide, 2.4 million weights instead of 264,000, same pictures. That is a changed network and by `RULE.md` a new idea with a try of its own.

| | |
|---|---|
| Work | about 9 times as much for each example. Our machines learn from 320 examples a second with the small one, so about 35 |
| On an RTX 3060 Ti | roughly 500 to 1,200 a second (worked out from its speed, not tried). With 300,000 examples (a guess), 15 passes, five folds and three seeds: **15 to 40 hours, 2 to 5 nights.** Without a graphics card about 500 machine hours |
| Memory | about 2 to 4 of its 8 GB |
| Download, disk | pictures of `teach` and `old`: **about 7 GB in all** (15 kB each measured, the total worked out from the days read so far). Python and PyTorch: about 3 GB to load, 8 on the disk. **Never the raw radar:** our machines read it and keep only the pictures |
| Not disturbing | starts only in hours the owner names and when the card is idle; lowest priority; saves after every pass; stops within seconds by a file or closing a window and goes on the next night; nothing installed outside one folder |

First ten minutes on the PC would measure the real speed; if it is over a week, I'd say so and stop. **The PC isn't needed for try 2 nor for the fifth point.**

## d. What still has to happen first
Tries 2 to 4 are allowed since the radar-only package passed its brake and was frozen; they only wait for free machines.

| Step | When, about (UTC) |
|---|---|
| Reading `first`, two machines | done around 01:00 to 02:00 on December 30 |
| Lists, table by year, checksums | 1 to 2 hours more |
| Keeper's count, then mine | the same day. After it `first` can be released |
| If it is neither won nor lost: `second`, 689 days | about 40 to 45 machine hours: a day with two machines, half a day with four. Gives the other 572 days of `old` as well |
| Tries 2, 3 and 4 | about 35 machine hours. The runs don't depend on each other |
| Fifth point | about 5 to 8 machine hours, after the release |

**Machines:** the learning could begin now with **three more.** Tries 2 to 4 would then take about half a day instead of one and a half. The catch: network A's pictures of `teach` lie on two machines that are busy, 244 of the 663 days only at tornado-early's. They are about 2 GB and would have to be put on a branch first. Without more machines I start try 2 when the reading is over; nothing is lost but a day.

## What I ask
1. **Keeper:** the fifth point with its two conditions, yes or no, before try 2 begins? And are the 560 days of `first` released for learning after the count, also if `second` has to be read?
2. **Parent:** TorNet left out? Three more machines, or wait a day?

**What I expect:** try 1 has lowered my guess. That version 3 passes its brake: 1 in 10, not 1 in 4 as `RULE.md` says. A big jump from more storms alone is unlikely. But this way the question is answered within about three days, with our own storms, and a no would close it for good.

*Source of TorNet's data, if ever used: Veillette and others, Zenodo 12636522 and following, CC BY 4.0 (name them).*
