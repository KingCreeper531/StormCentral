# Storms on their way, and "Strong storm heading for ...": the result

**In short:** half of what the app calls a storm on its way is one. The page's limit held on new days. **The notification's limit didn't hold below 50 °F** and isn't used there: in the cold every notification stays as it was. (This page first said that it held. That was a mistake of mine, named below.)

The rules were written first (PLAN.md), the limits chosen on 116 days of 2021 and 2022 (`learn.txt`), and 2026 up to December 22 was opened once (`test.txt`). In brackets: the range that days drawn anew give, 95 of 100 times.

**"Real"** is a storm for which one of three judges speaks, within 10 miles of the place, from 15 minutes before the word until 30 minutes after the arrival: lightning seen by the satellites, thunder at an airport, or an official report or warning.

## Today

| of 100, real | 2021 and 2022 | 2026 |
|---|---|---|
| the line on the page | 50 | 51 [43 to 58] |
| the notification | 50 | 49 [41 to 57] |
| the notification, December to February | 23 | 29 [17 to 39] |
| the notification, June to August | 69 | 71 [60 to 78] |

The same with the lightning of another day (the fake control): 2 to 3 of 100. The best sign is lightning at the storm itself: with a flash within 10 miles of it 87 to 90 of 100 were real, with none within 20 miles 8 to 12.

## The two limits

A storm stays a storm

- **on the page** with a vertical liquid of at least 5, or at least 50 °F at the place, or a flash within 20 miles of the storm in the last 15 minutes,
- **for the notification** with a vertical liquid of at least 10, or such a flash. *(In the app from 50 °F up only.)*

Official warnings, rotation of rank 5 and more and hail always keep both.

| of 100 | page, 2021/22 | page, 2026 | notification, 2021/22 | notification, 2026 |
|---|---|---|---|---|
| real ones lost | 0.3 | 0.0 [0.0 to 0.1] | 3.6 | 5.1 [3.6 to 7.2] |
| below 50 °F | 3.9 | 6.0 [0 to 31] | 3.8 | **22.4 [4.1 to 42.0]** |
| by airports and reports alone | | 0.1 | 2.9 | 4.2 [2.8 to 6.3] |
| false ones taken away below 50 °F | 89 | 75 [63 to 90] | 97 | 95 [91 to 97] |
| false ones taken away at all temperatures | 26 | 16 | 73 | 72 [66 to 78] |
| real among those that remain | 57 | 55 | 78 | 77 [72 to 80] |

**The page's limit holds** by the bounds set before (at most 3 lost, 10 below 50 °F, at least 50 taken away). What it loses below 50 °F **can't be judged** on 2026, though: the plan asked for 50 real ones and there were 15.

**The notification's limit doesn't hold:** below 50 °F it lost 22 of 100 (17 of 75 real ones), and 20 were allowed. At all temperatures it lost 5.1, and 7 were allowed. In 2021 and 2022 it had lost 4 in the cold.

### The mistake

`test.txt` says 18.1 and "HOLDS", and so did this page. But for blocks that begin at half past, the temperature of the last hour hadn't been fetched. 961 of the 8,974 notifications of 2026 and 641 of those of 2021 and 2022 counted as neither cold nor warm. With those hours (`temps.py`, `test-temps.txt`) the same limit loses 22.4 below 50 °F. In 2021 and 2022 the same limit is chosen with them (`learn-temps.txt`).

Nothing else hangs on it: every line on the page and every named day had its temperature, and lightning, airports and reports were fetched for the whole blocks. The share of cases with an airport is the same for blocks at each quarter of the hour.

### What the app does

- **The page:** the limit as tested.
- **The notification:** at 50 °F and above the limit as tested; below that, or where the temperature isn't known, nothing is held back.

At 50 °F and above that lost 4.9 of 100 real ones [3.4 to 6.9] in 2026 and took 66 of 100 false ones away [58 to 72]; in 2021 and 2022 3.6 and 66.

**Looked at afterwards, not used** (put together after 2026 was opened, `mixed.txt`): the page's liquid of 5 for the notifications below 50 °F. That would have lost 17.3 of 100 there [4 to 34], 13 of 75, and taken 72 false ones away.

**Two stricter rules, asked by a reader** (`stricter.py`, `stricter.txt`, days already opened):

- *Hail that isn't known* keeps the storm a storm, too. It changes nothing in the counts (6 of 4,416 false ones in 2026 more), so the app does it.
- *Rotation of any rank* would undo nearly all of it. The page would take 3 of 100 false ones below 50 °F away instead of 75, the notification 15 instead of 51 at all temperatures: the radars see some weak rotation in nearly every bright band. So it stays at rank 5 and more.

## Named winter storm days

The notification's limit would lose 32 of 200 real ones on the six days of 2021 and 2022 (22 of 100 [7 to 39] when each month counts by its share) and 8 of 61 in 2026 (13 [7 to 29]). As the app has it, 11 of 200 and 1 of 61: those at 50 °F and above. The page loses 10 of 100 and none.

**Do official warnings tell those people anyway? No** (`official-learn.txt`, `official-test.txt`; 80 of 100 was asked for before 2026 was opened):

| the notification's lost ones | lost | winter storm, ice storm, blizzard or lake effect warning in force | any warning or advisory |
|---|---|---|---|
| named days 2021/22 | 32 | 11 | 29 |
| named days 2026 | 8 | 0 | 1 |
| **together** | **40** | **11 (28 of 100)** | **30** |
| all other days, 2021/22 | 124 | 0 | 10 |
| all other days, 2026 | 215 | 0 | 46 |

And a warning for snow or ice says nothing of lightning. That's one more reason why nothing is held back in the cold.

## A rule for the cold, to be counted in March 2027

Near freezing a storm has few flashes, so 20 miles and 15 minutes see too little. Of the 32 of 2021 and 2022, 5 had a flash within 10 miles of the place itself shortly before, and 11 had thunder at an airport within 10 miles at some time. These days have been looked at now, so the rule takes others. Written down on December 28, 2026, before any of them:

- **The rule:** below 50 °F a notification is held back only if its liquid is under 10, no flash was seen within 20 miles of the storm in the last 15 minutes, none within 50 miles of the place in the last 30 minutes, and no airport within 50 miles of the place reported thunder in the last 30 minutes. If any of it isn't known, it stays.
- **The days:** December 29, 2026 to March 15, 2027, all of them, with the same blocks, places and judges as here. The named storms of that winter apart.
- **It holds** if it loses at most 10 of 100 real ones below 50 °F, at most 15 on the named days, and takes at least 50 of 100 false ones away. With fewer than 50 real ones below 50 °F it can't be judged, and nothing is held back.
- **Opened once.** Not in the app before.

## The same storm twice

Of 100 notifications 5 were of the same storm as an earlier one for that place (4.6 in 2021 and 2022, 4.7 in 2026), and 0.2 under its old name. This sees only two hours at a time. Over the whole winter months of three cities it was rarer still: 3 of 357, and never more than two for one storm (`months.txt`). So the many notifications of a winter day are of many storms, not of one told again.

## Boston, Buffalo and Seattle

December to February of 2021 and 2022, six months, looked at every 15 minutes. Real by lightning within 10 miles or an official warning; airports and reports weren't asked here.

| | Boston | Buffalo | Seattle |
|---|---|---|---|
| notifications a month today | 24.8 | 16.5 | 18.2 |
| of them real, in all six months | 8 of 149 | 2 of 99 | 0 of 109 |
| a month as the app has it now | 20.0 | 15.5 | 15.8 |
| real ones lost by that | 0 | 0 | 0 |
| a month with the limit in the cold too (not used) | 1.8 | 0.7 | 0.3 |
| real ones lost by that | 4 of 8 | 0 of 2 | 0 of 0 |

**So in the north the winter's false notifications stay for now:** 10 of 357 were real, and most came below 50 °F. That's what the rule for March is for. The limit that would have ended them lost half of Boston's 8 real ones.

### Told without a sound?

Asked afterwards, not used: what the limit would have held back in the cold comes without a sound instead.

| | Boston | Buffalo | Seattle |
|---|---|---|---|
| without a sound, a month | 18.2 | 14.8 | 15.5 |
| the same, one at most in three hours | 6.7 | 8.5 | 9.3 |
| still ringing, a month | 6.7 | 1.7 | 2.7 |
| real ones that would have come without a sound | 4 of 8 | 0 of 2 | none were real |

Each of Boston's four had a single flash within 10 miles, on two mornings (January 16 and December 11, 2021). By its track, three of the four storms would have had a flash within 20 miles at the next look 15 minutes later, and rung then, before they were due. The fourth wouldn't: its flash came 2 minutes after it was due.

### Silent first, then a ring: it doesn't hold

Counted over the whole country on days already opened (`later.py`, `later.txt`; the bounds stand in PLAN.md, written before the count): below 50 °F it comes without a sound, and rings as soon as a storm for that place shows a flash, more liquid, rotation, hail or a warning.

| of 100 real ones below 50 °F, never ring before the storm is due | allowed | looks every 15 minutes | every 20 to 30 | every 5 (desktop, web) |
|---|---|---|---|---|
| 2021/22 | 10 | 2.5 [1 to 9] | 3.6 [1 to 11] | 2.1 [0 to 7] |
| 2026 | 10 | **10.6** [0 to 25], 11 of 75 | **11.7** [0 to 29], 12 of 75 | 6.2 [0 to 14], 7 of 75 |
| named winter days | 15 | **16.2** [3 to 42], 16 of 144 | **15.4** [4 to 37], 16 of 144 | 9.3 [2 to 24], 11 of 144 |

- **It misses narrowly, but it misses.** The ranges reach far above what's allowed. So nothing is built before March.
- **The ring comes in time where it comes:** 10 minutes or more before the storm is due at 12 of 21 (every 15 minutes) and 11 of 18 (every 20 to 30).
- **It's mostly another storm that rings,** not the one told silently. Counted by the same storm alone, 20 of 100 never ring in 2026, however often the phone looks.
- **About 9 of 10 false ones would stay silent.**
- **Looking every 5 minutes it would have held.** Android lets an app look by itself only every 15 minutes or so. A ring sent by our server the moment a flash is seen would be as quick as that. It's an idea, not counted as such.

In March it's counted once more on the winter's new days, with these same bounds, beside the rule for the cold.

## Weak spots

- **The satellites are a judge and part of the limit.** That flatters it: a storm with a flash seen is kept and is most likely real by the same eyes. By airports and reports alone the losses are about the same.
- **Satellites miss lightning,** more of it in the cold and in the north. A "false" one can have had a storm nobody saw.
- **"Real" is mostly lightning, not harm.** A strong shower without lightning can still bring gusts or a lot of rain. Below the limit the page says that rain or snow comes, with its time; at 50 °F and above the phone says nothing.
- **Few cold cases:** 75 for the notification on 13 days, 15 for the page.
- **The places** are drawn by where people live. So open country counts little.
