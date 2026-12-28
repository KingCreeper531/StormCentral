# "A storm may be over you now": the result

Rules: `PLAN.md`. Everything as printed: `choose.txt` (2021 and 2022), `test.txt` (2026, opened once on December 28, 2026), `airports-choose.txt`, `airports-test.txt`, `tornadoes.txt`, `fell.txt`.

## How often is there lightning when the app says a storm is over you?

Within 10 miles, from 15 minutes before to 15 after. Places drawn by where people live. Of 100:

| | 2021 and 2022 | 2026 |
|---|---|---|
| all | 65 [58 to 70] | 59 [51 to 66] |
| "A storm is over you or right beside you now." | 65 | 60 |
| "A storm may be over you now." (58 and 79 moments only) | 18 [4 to 47] | 12 [0 to 25] |
| June to August | 79 | 79 |
| December to February | 30 [16 to 42] | 22 [9 to 39] |
| 40 to 50 °F | 12 [3 to 26] | 23 [6 to 40] |
| 30 to 40 °F | 9 [0 to 20] | 11 [1 to 30] |
| top under 10,000 feet | 27 | 21 |
| top 20,000 to 25,000 feet | 93 | 92 |

The lightning of the day's other moment gives 2 to 3: hardly any of it is chance.

**So Altoona wasn't a single case:** below 50 °F about 8 to 9 of 10 of these sentences had no lightning near.

**Winter storms with lightning, by themselves:** December to February 294 of 938 moments (2021 and 2022) and 268 of 1,237 (2026). Below 35 °F, at any time of year, 8 of 107 and 3 of 89, on two days each.

**On its way, within 15 minutes:** 53 and 51 of 100 had lightning, from December to February 28 and 14.

## The limit

Chosen by the rule on 2021 and 2022: a storm stays a storm if its **top is at least 15,000 feet, or the freezing level at least 8,000 feet above the ground, or a flash was seen within 10 miles in the last 15 minutes.** Rotation, hail and official warnings always keep the word. The radar's values alone weren't good enough: each lost 33 of 100 or more of the real ones in the cold.

**It holds on 2026,** by all conditions of the plan:

| of 100 | 2021 and 2022 | 2026 | allowed |
|---|---|---|---|
| lost, all, by the satellites | 0.0 | 0.1 [0.0 to 0.3] | 3, range to 5 |
| lost below 50 °F, by the satellites | 3.4 [0 to 6] | 2.2 [0 to 11] | 10 |
| lost below 50 °F, thunder at airports | 5.8 [2 to 12] | 1.8 [0.3 to 4.6] | 10 |
| false ones taken away below 50 °F | 65 [53 to 76] | 68 [53 to 81] | at least 50 |

**Tornadoes of November to March, 2021 and 2022:** 1,075 of 1,099 had a listed storm within 10 miles at their start. One would have lost the word, an EF0 on November 8, 2022, without a warning.

## Where it's weak

- **Thunder near freezing.** In the ice storm of January 24 to 26, 2026, airports heard thunder below 50 °F at 60 moments, and the limit loses 9 of them. Below 40 °F it loses 13 of 100 in 2021 and 2022 [5 to 41], on the six named storm days of those years 25 (5 of 20 moments). There the satellites had seen no flash before. The plan shows the named days apart, so they don't decide, but whoever uses the limit has to know.
- **So the app got one thing more, which wasn't counted:** thunder reported by an airport nearby keeps the word. It can only make the app say "storm" more often.
- The satellites are judge and part of the limit. Only the airports are independent, and only for what is lost.
- Few days carry the cold: 86 and 146 moments with lightning below 50 °F, on 15 and 12 days.
- The app asks the HRRR's forecast for one hour ahead. The count used its analysis.
- "No lightning" is not "nothing dangerous".

## The words instead

What airports reported at such moments below 50 °F, with only low storms in the list over them (2021 and 2022, 2,191 moments without thunder, before the freezing level or lightning was asked): heavy rain or snow at 11 of 100, moderate at most at 26, light only at 43, nothing at 20. So neither "heavy" nor "right here": **"Rain or snow may be over you now, by the radar."** Without the sentence about thunder.

The change is on the branch `storm-word-cold`.

## Left open

Storms on their way and the notification "Strong storm heading for ..." still go by the old rule. The limit wasn't chosen for them. Lightning often comes with such a storm and not before it: on the named days of 2021 and 2022 the limit loses 17 of 100 real ones. They need a rule of their own.
