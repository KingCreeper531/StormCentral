# Reader's findings: no-calm-water

Verdict: NOT YET

## 1. (must) Under a Tropical Storm or Winter Storm Warning, Daily no longer says that the day's thunderstorms could be severe

This makes the page look safer than before. src/components/daily/stage.tsx now counts warnsOfWet alerts in doubt(), so doubt() returns 0 instead of null. RiskLine in src/components/daily/outside-when-needed.tsx only draws when doubt is null or UNANSWERED, on the reasoning that a warning or watch says the danger itself. A tropical storm or winter storm warning does not say 'severe thunderstorms' or 'tornadoes'.

I drew QuietHero with an 80% chance of thunderstorms from 5 PM and a Tropical Storm Warning on. I replaced only the code loader with a stand-in, so the test shows whether the line is asked for.
- Parent commit: '80% chance of thunderstorms from about 5 PM CST' plus the line 'They could be severe'.
- This commit: the same sentence without that line. The same happens under a Winter Storm Warning.

Both warnings leave the page in its quiet form, so nothing else there says it. The place where this counts is the rainbands of a tropical storm before a tornado watch is out: the page showed the Storm Prediction Center's risk level and now does not. The same rule also hides the line in RainLine, QuietWords and QuietFacts.

**What to change:** Keep the dry-weather promises away under these warnings, but let RiskLine go on showing. Hide it only for what really speaks of thunderstorms: a tornado, thunderstorm or special marine warning, a storm watch or a storm on its way. For example, give Doubt a second value for 'only a warning of rain or snow'. Add a test with a Tropical Storm Warning and thunderstorms in the forecast.

## 2. (should) A Tsunami Advisory is not among the advisories about the water: Angler stays 'Good' and the bite notification still calls people out

ADVISORIES.water in src/lib/warned-hours.ts lists small craft, hazardous seas, surf, coastal flood, wind, fog, smoke and freezing spray, but not tsunami. With a Tsunami Advisory on from an hour ago for 8 more hours, the Angler page shows '59 / 100, Good' with no safety line. checkRules with a bite rule and the advisory on for 14 hours sends 'Bite index 65 at 7 PM'. Under a Small Craft Advisory the same rule sends nothing.

This advisory means dangerous currents and waves, stay out of the water and off the beach, so it is the worst one to leave out. The parent commit had the same gap. The strip above the page does name the advisory, but the notification does not.

The same holds for Beach Hazards Statement and Rip Current Statement: no caution, and the notification is sent.

**What to change:** Treat 'Tsunami Advisory' like a warning for Angler ('stay off the water') and for the bite rule. Add Tsunami Watch, Beach Hazards Statement and Rip Current Statement to the caution; they do not have 'advisory' in their names, so the pattern needs them separately.

## 3. (should) UAV stays green under a Blowing Dust, Dust or Ashfall Advisory

The commit's reason for fog is that the forecast can lack it. A model's visibility does not know dust or ash either. With a Blowing Dust Advisory on until 3 PM and a calm forecast, every hour from 12 PM says 'Good to fly', there is no 'Official warnings' line, and the flyability rule sends 'Flyability score 100 now.' Dust Advisory and Ashfall Advisory give the same result. The WARNING forms of blowing dust and ashfall already make the hour red, so only the advisories fall through. The parent commit had the same gap.

**What to change:** Add '(blowing )?dust' and 'ashfall' to ADVISORIES.fog, and with it to the list the flyability and uavWind rules use.

## 4. (should) The hurricane, gale and storm watches give no caution in Angler, while the milder Small Craft Advisory does

I ran Gale Watch, Storm Watch, Hurricane Watch, Tropical Storm Watch, Storm Surge Watch, Hurricane Force Wind Watch, High Wind Watch and Coastal Flood Watch through warnedBetween and advisedBetween, in effect now, in 6 hours and in 20 hours. All of them give nothing. With a Hurricane Watch in effect the Angler page says '59 / 100, Good' without a safety line, and the bite rule still sends 'Bite index 65 at 7 PM'.

With a Small Craft Advisory until 6 PM and a Gale Watch from 6 PM, the page says only 'Small Craft Advisory until 6:00 PM: it can be dangerous', which reads as if it gets better at 6. This was so before. It stands out now because the smaller danger speaks up and the bigger one does not.

**What to change:** Count these watches as a caution for the water, with a sentence of their own ('... is possible, so check again before you go out'), and leave their hours out of the bite notification.

## 5. (small) Angler names only one alert, and it can be the one that ends first or begins later

Dense Fog Advisory until 3 PM together with a Small Craft Advisory until 6 PM the next day: the line says 'Dense Fog Advisory until 3:00 PM: it can be dangerous on the water', so it sounds over at 3. The first in the list wins, whichever lasts longer.

Severe Thunderstorm Watch until 3 PM plus the same Small Craft Advisory: only the watch is named. Small Craft Advisory now plus a Gale Warning from 8 AM the next day: the line says only 'Gale Warning from Thu 8:00 AM until Fri 4:00 AM: stay off the water', and nothing about now. The strip above the page does list the second alert in every case I drew with it.

**What to change:** Name the advisory that is on now and lasts longest, and add it as a second sentence when a watch, or a warning that has not begun, is named.

## 6. (small) With the 18-hour limit, the briefing and Daily can still promise dry weather on the very day the warning begins

All of these need a forecast that has no snow.
- At 1 AM with a Winter Storm Warning from 8 PM the same day (19 hours ahead), Daily says 'Dry and clear tonight' and the phone's rain line says 'No rain in the next 4 days'.
- At 7 AM with the warning from 2 AM the next day, the rain line also says 'No rain in the next 4 days'.
- A briefing at 4 AM with the warning from 10:30 PM says 'Clear. No rain expected.', in Java by the same rule.

Before this commit it was the same for all of them. How often a forecast lacks the snow of a warned winter storm I can't say.

**What to change:** Count a warning that begins before the end of the place's day, and at least 18 hours. Sentences that look days ahead ('No rain in the next 4 days', 'Next chance Sunday') should be left out while any such warning is listed. Change Java and the shared list together.

## 7. (small) UAV doesn't name a Wind Advisory when the forecast has no figure for the wind up there or for gusts

fine('wind','gust') is false when the factor is a caution for 'No data' or 'estimated from the wind near the ground'. With gusts missing or no wind aloft, and a Wind Advisory on, the hours are yellow as before, but 'Official warnings' with the advisory is missing. The comment in the code says the advisory is left out only where the forecast's own figures say it already, and here they say nothing. The color is not wrong.

**What to change:** Treat a factor marked 'unknown' like 'go' in fine(), so the advisory is named.

## Checked

I ran the functions and drew the pages in my own worktree, which I removed afterwards. The folder /home/user/StormCentral has no changes from me.

**Names tried:** 60 alert names, each in effect now, in 6, 20 and 30 hours, and ended. They include Small Craft, Brisk Wind, Lake Wind, High Surf, Freezing Spray, Dense Fog, Coastal Flood and Tsunami Advisory; Gale, Hazardous Seas, Tropical Storm and Lake Effect Snow Warning; Gale, Storm and Hurricane Watch; and the unknown names Rogue Wave Warning, Rogue Wave Advisory, Rough Bar Advisory and Dam Break Emergency.

**Can something look safer than before?**
- One case found: the 'They could be severe' line, the first finding.
- A red hour never turns yellow. The advisory is only looked at when no warning or watch stands against the hour, and it is added as one more factor, so a red factor keeps the hour red.
- No warning is taken for an advisory, and none is hidden behind one. A Gale Warning later the same day beats a Small Craft Advisory that is on now.
- An unknown 'Warning' or 'Emergency' still means stop, and the briefing promises nothing dry. An unknown 'Advisory' gives nothing, as before.
- Moving the time check into holdsIn changes nothing: it is the same condition written the other way round.

**A list that can't be loaded** is still 'nobody can say'. This I read in standsAgainst, knownList and the Java code, and the branch's own tests for it pass. UAV has no green hour, Angler says to look elsewhere, the good-hour notifications wait, and the briefing (Java too) promises nothing dry.

**Java and TypeScript agree.** I ran 1,374 cases through both: all of Android's known names plus some odd ones and 23 Canadian names in three severities, at different start times around 18 hours, without a start time, ended, and canceled by the event line. There were 0 differences. With Android's own message reader in front, two cases came out differently, both for the made-up name 'Winter Storm Warning Extended', which the reader turns into the known name.

**Wording on land:** 'Small Craft Advisory until 3:00 PM: it can be dangerous on the water and along the shore' is right for a place on land. It speaks of the water, not of the place, and gives no order. It also reads fine for a Wind or Dense Fog Advisory inland. The Spanish sentence says the same.

**Tests:** the 637 tests for Daily, the modes, alerting and weather pass, as do the 119 Java tests, and the type check reports nothing.

## Not checked

- Nothing was looked at in a real browser or on a phone; the pages were drawn as text.
- No real alerts were fetched. All alerts were made up, with severities I guessed. Which of two advisories comes first in a real list depends on those.
- For the 'They could be severe' line I showed that it is no longer asked for. I did not draw it with a real Storm Prediction Center outlook.
- Germany's names were only read, not run. They end in '(DWD)', so 'Heavy rain warning (DWD)' would not match the new rain and snow pattern. That is unproven and the same as before.
- I compared only this commit with its parent, and did not test it merged with today's main (b3c8f86a9).
