# Storms on their way: when may the page say it, and when may a phone ring? The rules

Written December 28, 2026, before any of these storms was laid beside lightning for this question.

**Known when this was written:** the count for "over you" (`../storm-over-you/RESULT.md`) had a table beside it for storms due within 15 minutes. Lightning within 10 miles until 15 minutes after their arrival: 53 of 100 in 2021 and 2022, 51 of 100 in 2026, from December to February 28 and 14. The limit for "over you" lost 0.4 and 0.1 of 100 of them, but 17 of 100 on the named winter days of 2021 and 2022. So nothing here is quite blind.

## How many notifications a winter month brings today

The app's own code (`checkStorms`) on the archive, December, January and February of 2021 and 2022, six months, one look every 15 minutes as a phone in the background does (`today.py`, `today.txt`):

| "Strong storm heading for ..." | a month on average | the months | on how many days of a month | most in one day |
|---|---|---|---|---|
| Boston | **25** | 16 to 50 | 3 to 11 | 24 |
| Buffalo | **17** | 5 to 30 | 3 to 12 | 9 |
| Seattle | **18** | 3 to 30 | 3 to 10 | 9 |

All 357 had the title "Strong storm": none was called rotating or a hailstorm. With the page open, which looks every 2 minutes, it's about twice as many. The notification is off until somebody turns it on. How many of them were false isn't counted yet.

## Days

- **To learn: 2021 and 2022**, the 116 days of the first count without its named days. **To test, opened once: 2026** up to December 22, on **days that the first count didn't use**, since its days have shown their storms already: 12 for each of January, February, March, November and December (as many as are left), 8 for each other month, seed 20261229. No day of 2023 to 2025.
- On each day one block of two hours, its beginning drawn at random. The app looks every 15 minutes, beginning 90 minutes before the block so that it knows what it has told already.
- **Named days, apart:** as in the first count (February 15, 2021; January 3 and 16, February 3, November 18, December 23, 2022; January 24 to 26, 2026), blocks beginning 06 and 18 UTC.

## Places

- **The line on the page:** 4,000 places drawn by where people live, as in the first count, at one moment in the middle of the block.
- **The notification:** 1,000 of them, each a phone with this notification on. What counts is each notification that the app would send in the block.

## Three judges

A storm on its way was **real** if one of them says so:

1. **Lightning:** a flash within 10 miles of the place, from 15 minutes before the look until **30 minutes after the time of arrival** that the app gives.
2. **Airports:** thunder reported within 10 miles of the place in the same time.
3. **Official reports:** a tornado, hail, or thunderstorm wind within 10 miles in the same time (Iowa State's local storm reports), or a tornado or severe thunderstorm warning over the place.

Each is shown by itself as well. The satellites are part of some limits, so what is lost is also given by the airports and reports alone.

## The limits

**Never touched:** a tornado signature or rotation of rank 5 and more, hail of half an inch or a severe hail chance of 30 of 100, an official storm warning over the storm or the place.

For the rest, a storm stays a storm if one of these holds, tried one by one:

1. its top is at least 15, 18, 20, 22 or 25 thousand feet; its vertical liquid at least 5, 10 or 15; any hail chance,
2. the temperature at the place is at least 40, 45, 50, 55 or 60 °F; the freezing level at least 4, 6, 8 or 10 thousand feet above the ground,
3. **a flash within 10 or 20 miles of the storm itself** in the last 15 minutes,
4. a flash within 10 miles of the place in the last 15 minutes,
5. pairs of 1 and 2, each also with "or 3".

What isn't known keeps the word on the page. For the notification it does too.

## Two limits, because the two mistakes cost differently

| | the line on the page | the notification |
|---|---|---|
| a false one | is read by somebody who looks | wakes people, and makes them turn it off |
| a lost one | the page says rain or snow instead of storm | nobody is told |
| real ones lost, when choosing | at most 2 of 100, below 50 °F 5 | at most 5 of 100, below 50 °F 15 |
| real ones lost, in the test | at most 3, below 50 °F 10 | at most 7, below 50 °F 20 |
| false ones below 50 °F taken away, in the test | at least half | at least 70 of 100 |

Of the allowed limits the one that takes the most false ones below 50 °F away. If a simpler one is within 3 points, that one: first those by the radar alone, then with lightning, then with temperature or freezing level. If none is allowed, that is the result.

A lost notification is less bad than it sounds, since official warnings are never touched and come by themselves, and the app can tell of lightning nearby. But for somebody outside in a thunderstorm without a warning it's a loss, so 5 of 100 is the most.

**Then the first table again** with the chosen limit: how many notifications a winter month brings in Boston, Buffalo and Seattle, and how many of those that remain were real.

**Ranges:** 95%, whole days drawn again 2,000 times. If fewer than 50 real ones below 50 °F are found in the test, what is lost in the cold can't be judged, and the result says so.

**Fake control:** the lightning of the same place and time on the next day of the list.

## Words

Below the limit the page says what the radar shows: rain or snow on its way, with the time as today, never "storm". The phone stays silent.

# Added before any judging (December 28, 18:25 UTC)

**Two more counts, which decide nothing:**

- **Of the lost real ones, how many places had an official warning or advisory of any kind out** between the look and 30 minutes after the arrival (Iowa State's list for that point: thunderstorm, flood, winter, wind and others). Then nothing is lost for the person.
- **How often the same storm made more than one notification for one place.** The radars give a storm new names, and each radar its own. Two notifications for one place within 90 minutes are of the same storm if the later one, carried back along its own track to the time of the earlier, lies within 8 km of where that one was then (8 km is what the app itself takes for one storm, `lib/one-each`). In a band of many cells that can also join two neighbors, so it's rather too high.

**Said more exactly:**

- *The line on the page* is the soonest storm on its way at a place that has none over it. Each such place is one case.
- *A notification that names two storms* is judged by both: real if one of them is.
- *A storm that several radars list* stays a storm if one of its entries does.
- *Official reports* are Iowa State's local storm reports of tornadoes, funnel clouds, waterspouts, hail, thunderstorm wind (gust or damage) and lightning.
- *The airports* within 10 miles of the place. A place without one there can't be judged by them, and stands with the other two.

# The choice, before the test days are opened (December 28, 19:55 UTC)

From `learn.txt` (2021 and 2022, 116 days), by the rule above. A storm stays a storm

- **on the page** if its vertical liquid is at least 5, or it's at least 50 °F at the place, or there was a flash within 20 miles of the storm itself in the last 15 minutes ("liquid 5 or 50 F or flash 20 miles from the storm"),
- **for the notification** if its vertical liquid is at least 10, or there was a flash within 20 miles of the storm in the last 15 minutes ("liquid 10 or flash 20 miles from the storm").

2026 is opened for these two, once. What is known to be weak already: on the six named days of 2021 and 2022 the notification's limit loses 22 of 100 real ones and the page's 10.

The count of "the same storm twice" sees only the two hours of a block, so it's too low. It's done again on the whole months of the three cities.

# The named winter storm days, written down before the test days are opened (December 28, 20:00 UTC)

The limits stay as they are. On these days the notification's limit lost 32 real ones of 2021 and 2022 (22 of 100). What happens to a person then:

- **The phone stays silent about the storm.** The page still calls most of them storms (its limit loses 10 of 100 there); for the others it says rain or snow is on its way, with the time.
- **The question is whether an official warning already told them.** For each lost one, on the named days of 2021 and 2022 and of 2026: was a winter storm, ice storm, blizzard or lake effect snow *warning* (not a watch or an advisory) in force at that place at some time between the look and the arrival? From Iowa State's list for that point.
- **It counts as covered if that's so for at least 80 of 100 of the lost ones**, both halves together, with the number of each half beside it. Such a warning speaks of snow, ice and wind, not of lightning; the result has to say that.
- **If it's fewer,** the result says so and proposes a rule for such days. That rule isn't used until it's counted on days that nobody has looked at here.
- Beside it, deciding nothing: the same with any official warning or advisory, and both for the lost ones on all other days.

A place whose list can't be had is left out and counted.

# Silent first, then a ring? (written down December 28, 2026, 21:50 UTC, before it's counted)

Asked for by the parent session after the test: below 50 °F, what the notification's limit would hold back comes **without a sound**, and rings when the storm turns out to be one. All these days have been opened before, so this describes; only March can prove it.

- **Silent** is a notification below 50 °F whose storm has a liquid under 10 in every radar's entry, no flash within 20 miles in the last 15 minutes, no rotation, no hail, no official warning. Anything unknown rings.
- **It rings later** at the first look, before the storm is due, at which a storm on its way to the place isn't silent any more. Counted: any storm for that place; beside it, only the same one (by the names the radars give it). A ring once the storm is due counts as none.
- **The looks after the silent one:** every 15 minutes (Android), at 20, 25 or 30 minutes drawn at random (a phone that sleeps, seed 20261229), every 5 minutes (desktop and web while open). The storms are found anew at each look by the app's own code, with the lists as late as they are.
- **It holds** if, with 15 minutes and with 20 to 30, of 100 real ones below 50 °F at most 10 never ring (2021/22 and 2026 each), on the named winter days at most 15 (both together), and of those that ring later at least half ring 10 minutes or more before the storm is due (all days together).
- Beside it: how many false ones ring after all.
- A storm that's due after midnight UTC, where the day's list ends, can't be followed to the end: left out and counted.

If it holds it's built and March judges the whole. If not, nothing is built before March.

**Added after the count (December 28, 2026):** it didn't hold (`later.txt`). In March the same count, with the same bounds, is made once on December 29, 2026 to March 15, 2027, beside the rule for the cold in RESULT.md. Nothing is built before.
