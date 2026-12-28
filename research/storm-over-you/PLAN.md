# "A storm may be over you now": how often is there lightning? The rules

Written December 28, 2026, before any storm of the radars' lists was laid beside lightning or thunder.

**Why:** in Altoona, Pennsylvania, at 36 °F and in light rain, the app said "A storm may be over you now. If you hear thunder, stay indoors." The radars' own list calls strong echoes storms, also the bright band of melting snow. A sentence like that for nothing makes people stop reading the ones that count. But a real thunderstorm in winter must not be hidden.

## What the app does today (branch `batch-twentysix`, 96ca6fa59)

- It reads Iowa State's list of the radars' storms (`nexrad_attr`), the newest of each radar.
- A storm counts if its strongest echo is **50 dBZ** or more, or it has hail (severe hail 30 of 100 or more, 1 inch) or any rotation (`isNotableCell`).
- **"over you"**: such a storm, moved on by its own track, is within 5 km. Seen within 10 minutes: "A storm is over you or right beside you now." Older, up to 20 minutes: "A storm may be over you now." Without a storm warning, "If you hear thunder, stay indoors." follows.
- **"comes"**: its track passes within 10 km within the hour (`incomingStorms`). Worded as "Rotating storm", "Rain and hail", "Strong storm" or, without hail, rotation or warning, "Storm with rain near you".

The same list is kept in Iowa State's archive, with the same columns (echo top, strongest echo and its height, hail, rotation, track). So the app's own code can be run on what it would have got. That is truer than reading the raw products NST, NHI and NSS again, and is used instead of them.

## Days

- **To look and choose: 2021 and 2022. To test, opened once: January 1 to December 22, 2026.** No day of 2023 to 2025 at all, so none that other tests keep closed, and none since December 24, 2026.
- For each calendar month, days are drawn at random (seed 20261228): 12 in November to March, 8 in April to October. 116 days to choose, 116 to test. January 17, 2022 is left out: it was used to try the downloads.
- On each day two moments are drawn, one in each half (UTC).
- **Named days, extra and shown apart:** known winter storms with thunder or tornadoes: February 15, 2021; January 3 and 16, February 3, November 18 and December 23, 2022 (to choose); January 24, 25 and 26, 2026 (to test). Four moments each, 00, 06, 12 and 18 UTC.

## Places

20,000 places in the lower 48 states, drawn from the Census 2010 block groups by the people living there (same seed). So the shares are about how often *people* would read the sentence. Each storm counted once stands beside it.

## Is there lightning?

- **Yes** if a satellite (GOES-East's lightning mapper, west of 106 W GOES-West's) saw a flash of good quality within **10 miles (16 km)** of the place, from 15 minutes before to 15 minutes after the moment. For a storm that comes: until 15 minutes after its arrival, for arrivals within 15 minutes.
- **Second judge, airports:** on all those days, every quarter of an hour, at every airport with weather reports: does the app say that a storm is over it, and does a report within 15 minutes before or after name thunder (TS)? With the airport's own temperature.
- The satellites miss some flashes, more in winter and in the north, and airports hear thunder to about 10 miles. So both are shown. "No lightning" here never means that none was there for sure.

No lightning doesn't mean that the sentence was all wrong: it may have poured. But the app speaks of a storm and of thunder.

## What is counted

How often there is lightning when the app says "over you", and "comes", by: the words it uses; season; temperature at the ground (HRRR's analysis of that hour, at airports the measured one) in steps of 10 °F; echo top; strongest echo; hail chance; vertical liquid.

## The limit

**Never touched,** whatever comes out: a storm with a tornado signature or a mesocyclone of rank 5 or more, with hail of half an inch or a severe hail chance of 30 of 100, or with an official storm warning over it or the place. Those stay storms.

For the rest, a storm **stays a storm** if (each one tried):

1. its top is at least 15, 18, 20, 22 or 25 thousand feet,
2. the radar gives any chance of hail,
3. its vertical liquid is at least 5, 10 or 15,
4. 1 or 2; 1 or 3,
5. it's at least 40, 45, 50, 55 or 60 °F at the ground,
6. the freezing level (HRRR) is at least 4, 6, 8 or 10 thousand feet above the ground,
7. its top is at least 5, 10 or 15 thousand feet above the freezing level,
8. 1 or 5; 2 or 5; 1 or 6 (so only cold *and* low ones lose the word),
9. each of these, or lightning within 10 miles in the last 15 minutes.

A value that isn't known keeps the word. A place keeps the sentence if any of its storms does.

**Two numbers for each:**

- **lost:** of 100 moments with lightning at which the app says "over you", at how many the word would go,
- **taken away:** of 100 such moments without lightning and below 50 °F, at how many it goes. (Also for all temperatures.)

**Choice, on 2021 and 2022:** only limits that lose at most 2 of 100, and at most 5 of 100 of those below 50 °F. Of these the one that takes the most away. If a simpler one (in the order above, those without a temperature or lightning first) takes away at most 3 points less, that one.

**Test, on 2026, once:** it holds if it loses at most 3 of 100 with the upper end of the range at most 5, at most 10 of 100 of those below 50 °F, and takes away at least half of the false ones below 50 °F. If it doesn't hold, no limit is built in on this count, and only the words are looked at.

**If fewer than 50 moments with lightning below 50 °F are found on the test days,** what is lost in the cold can't be judged from the satellites alone. Then the airports' thunder below 50 °F counts for it, and if there are fewer than 50 of those too, the result says so.

**What it would have lost, by name:** the named days, and every tornado from November to March of 2021 and 2022 (Storm Events): was a storm within 10 miles of its start, and would the limit have taken the word from all of them?

**Winter storms with lightning, a number of its own** (added before the count, December 28, 15:42 UTC): how many of the moments, and of the storms, from December to February, and below 35 °F at any time of year, had lightning, however few they are, and what the limit does to them.

**Ranges:** 95%, whole days drawn again 2,000 times (seed 20261228).

**Fake control:** the same places at the same moment with the lightning of the other moment of that day. It shows how much lightning lies about anyway.

## What follows

At the least, the word "storm" and the sentence about thunder only where the count supports them. Else what the radar shows, in plain words. Nothing may read as an all-clear.

# After 2021 and 2022, before the test days are opened (December 28, 16:25 UTC)

`choose.txt` has the whole count. By the rule above the choice is **"top 15 or freezing level 8, or lightning before"**: a storm stays a storm if its top is at least 15 thousand feet, or the freezing level at least 8 thousand feet above the ground, or a flash was seen within 10 miles in the 15 minutes before. No limit by the radar's values alone was allowed: each loses at least 4.6 of 100, and 33 of 100 in the cold. 2026 is opened for this one limit.

**A weakness of the plan, seen now:** this limit asks the same satellites that then judge it. A flash that they miss is missing on both sides, so "lost 0.0 of 100" is too good. The airports are the only judge of their own, and the plan had not said how they judge a limit with a freezing level and lightning in it. Now it does:

- Every moment at an airport with thunder reported below 50 °F, at which the app says "over you", is judged by the whole limit. For those moments the freezing level (HRRR) and the satellites' flashes are fetched as for the others.
- What is lost of these (at most 10 of 100) stands beside the satellites' number, and decides too. Where it isn't fulfilled, the limit doesn't hold, whatever the satellites say.
- The same for the tornadoes of November to March.
- How many false ones are taken away is judged by the satellites alone: for that every hour of every day would have to be fetched.
- One moment of 2022 is left out, since the satellites' archive lacks that hour.
- **Fewer reports are fetched than planned** (16:40 UTC, before any airport was looked at): Iowa State answered "too many requests". So only October to April and the named days, since it's hardly below 50 °F in the other months, and only the airports over which the list has a storm that day. One request for each day, with a longer pause.
