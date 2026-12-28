# Storms on their way, and "Strong storm heading for ...": the result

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
- **for the notification** with a vertical liquid of at least 10, or such a flash.

Official warnings, rotation and hail always keep both.

| of 100 | page, 2021/22 | page, 2026 | notification, 2021/22 | notification, 2026 |
|---|---|---|---|---|
| real ones lost | 0.3 | 0.0 [0.0 to 0.1] | 3.6 | 5.1 [3.6 to 7.2] |
| below 50 °F | 3.9 | 6.0 [0 to 31] | 3.8 | 18.1 [1.8 to 37.8] |
| by airports and reports alone | | 0.1 | 2.9 | 4.2 [2.8 to 6.3] |
| false ones taken away below 50 °F | 89 | 75 [63 to 90] | 97 | 95 [91 to 97] |
| false ones taken away at all temperatures | 26 | 16 | 73 | 72 [66 to 78] |
| real among those that remain | 57 | 55 | 78 | 77 [72 to 80] |

**Both hold** by the bounds set before (page: at most 3 lost, 10 below 50 °F, at least 50 taken away; notification: 7, 20 and 70).

**The notification's holds only just in the cold.** It lost 18 of 100 where 20 were allowed, from 66 real ones on 12 days, and the range goes up to 38. In 2021 and 2022 it was 4. The 5 of 100 aimed at when it was chosen is just missed too. For the page, what is lost below 50 °F **can't be judged** on 2026: the plan asked for 50 real ones and there were 15.

## Named winter storm days

The notification lost 32 of 200 real ones on the six days of 2021 and 2022 (22 of 100 [7 to 39] when each month counts by its share) and 8 of 61 in 2026 (13 [7 to 29]). The page lost 10 of 100 and none.

**Do official warnings tell those people anyway? No** (`official-learn.txt`, `official-test.txt`; 80 of 100 was asked for before 2026 was opened):

| the notification's lost ones | lost | winter storm, ice storm, blizzard or lake effect warning in force | any warning or advisory |
|---|---|---|---|
| named days 2021/22 | 32 | 11 | 29 |
| named days 2026 | 8 | 0 | 1 |
| **together** | **40** | **11 (28 of 100)** | **30** |
| all other days, 2021/22 | 124 | 0 | 10 |
| all other days, 2026 | 215 | 0 | 46 |

And a warning for snow or ice says nothing of lightning. So on such days the phone stays silent about some storms with lightning, and most of those people have no winter storm warning either.

**A rule to be counted on new days, not used now:** near freezing a storm has few flashes, so 20 miles and 15 minutes see too little. Of the 32 of 2021 and 2022, 5 had a flash within 10 miles of the place itself shortly before, and 11 had thunder at an airport within 10 miles at some time. So: the notification also stays when it's under 50 °F and there was a flash within 50 miles of the place in the last 30 minutes, or an airport within 50 miles reports thunder. How many false ones that brings back isn't known. These days have been looked at now, so it takes others: the winter that comes.

## The same storm twice

Of 100 notifications 5 were of the same storm as an earlier one for that place (4.6 in 2021 and 2022, 4.7 in 2026), and 0.2 under its old name. This sees only two hours at a time, so it's too low. The whole winter months of three cities say it better:

## Boston, Buffalo and Seattle

Still being counted (`months.py`).

## Weak spots

- **The satellites are a judge and part of the limit.** That flatters it: a storm with a flash seen is kept and is most likely real by the same eyes. By airports and reports alone the losses are about the same.
- **Satellites miss lightning,** more of it in the cold and in the north. A "false" one can have had a storm nobody saw.
- **"Real" is lightning, not harm.** A strong shower without lightning can still bring gusts or a lot of rain. Below the limit the page says that rain or snow comes, with its time; the phone says nothing.
- **Few cold cases:** 66 for the notification on 12 days, 15 for the page.
- **The places** are drawn by where people live. So open country counts little.
