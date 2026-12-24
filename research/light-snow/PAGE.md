# Text for the Discoveries page

One entry, in the form of `website/discoveries.html`. The numbers are from the second of two counts, made by somebody who hadn't made the first, on moments of their own.

**Where it belongs:** into the entry `snow-on-radar` ("At more than half of the snow reports, the radar map showed next to nothing"), not beside it. It's the same map and the same thing, there from 24 storms, here from moments all over. Two entries would look like two finds. What that entry has and this one doesn't is our own test map (59 of 100). [How to join them](#how-to-join-them) is at the end.

**Before publishing:** two of the three links were only read as search excerpts, because those sites are blocked here. Somebody should open them first. The weather service's page was read.

---

## The entry

- **Id:** `light-snow`
- **Mark:** Held up on new days
- **Meta line:** December 2026, counted twice, on different moments

### When an airport reported light snow, the radar map showed nothing there about half the time

We compared what airports in the lower 48 reported with NOAA's national radar picture of the same minute. At 54 of 100 reports of light snow the picture was empty over that airport. At 24 of 100 it was empty for 10 miles around.

The farther from a radar, the more often: 40 of 100 under 60 miles, 67 of 100 from 60 to 120 miles. Light rain was missing less often, at 28 of 100.

**Note:** An empty radar picture doesn't mean that no snow is falling. Look out of the window, or at what the nearest airport reports.

**Already known:** Light snow from shallow clouds is ["not necessarily detected"](https://www.weather.gov/iwx/wsr_88d), says the weather service. A [study of the western US](https://journals.ametsoc.org/view/journals/hydr/18/6/jhm-d-16-0266_1.pdf) found that NOAA's radar system is limited in detecting very light snow, and [one with a satellite radar](https://journals.ametsoc.org/view/journals/hydr/22/5/JHM-D-20-0222.1.xml) that it counts too few light snowfalls.

**Chart:** Of 100 airport reports, so many with an empty radar picture

| Bar | Value | Width |
|---|---|---|
| Light snow, over the airport (highlighted) | 54 of 100 | 54% |
| Light snow, nothing within 10 miles (highlighted) | 24 of 100 | 24% |
| Light rain, over the airport | 28 of 100 | 28% |
| Light rain, nothing within 10 miles | 6 of 100 | 6% |

**How we tested it**

- **The test:** We took NOAA's archived radar mosaic at moments between 2021 and 2026, and the reports of airports whose sensor can tell rain from snow. "Nothing" means no echo of 5 dBZ or more, the faintest the map shows. The ranges are drawn from the moments, not from single reports, because airports in the same snowfall aren't independent.
- **More numbers:** Light snow, 1,584 reports at 34 moments: nothing over the airport at 54 of 100 (95% range 49 to 59), nothing within 5 miles at 30 (26 to 35), nothing within 10 miles at 24 (20 to 28). By distance from the nearest radar: 40 of 100 under 60 miles, 67 from 60 to 120, and 82 beyond, but that last one is from only 66 reports. Light rain, 2,048 reports at 43 moments: 28, 10 and 6 of 100.
- **How sure we are:** There were two counts, on different moments. The first used a stricter rule: an echo counts from 12 square kilometers (about 5 square miles) on, and anywhere within 2 km (1.2 miles) of the airport. By that rule the first count found nothing at 49 of 100, the second at 46 (42 to 52). So "about half" is solid as an average. A single moment can be anything: from 11 to 95 of 100.
- **Why:** Probably because snow clouds are often shallow, and far from a radar the beam passes above them. That fits the numbers by distance, but we didn't measure it.
- **What it doesn't tell you:** How much snow it was. We counted reports, not amounts, and a report of light snow can mean a few flakes. The airports' sensors count as the truth here, and they can be wrong, for instance when the wind blows snow around. We looked at one map, NOAA's national one. A single radar's own picture may show more. There were too few reports of freezing rain to give a number. Alaska wasn't counted.

---

## How to join them

If it goes into `snow-on-radar`:

- **Headline:** the one above.
- **First two paragraphs, note and known line:** the ones above.
- **Third paragraph, from the entry that's there now:** "In 24 storms, a test map of ours, made from the same NOAA radars and helped by NOAA's forecast, showed something at 59 of 100 reports of snow, where NOAA's maps showed 43 to 45. About two thirds of that gain would come on NOAA's maps too."
- **Chart:** the one above. The drawing of the beam stays.
- **Details:** the ones above, then those of the 24 storms under a heading of their own ("Our test map"), as they are now.
- **Id and mark:** stay `snow-on-radar` and "Held up on new days", so that links to it still work.

The two agree: there, NOAA's base map showed something at 43 of 100 reports of snow of any strength, so nothing at 57.

## What others found before us

Searched on December 24, 2026, on the web, four searches. No study turned up that gives this same number, the share of airport reports of light snow without any echo on NOAA's map. That isn't proof that there is none, so the text doesn't say "new" or "first".

| Source | What it says | Read |
|---|---|---|
| [NWS Northern Indiana, About our WSR-88D radar](https://www.weather.gov/iwx/wsr_88d) | "light rain, light snow, or drizzle from shallow cloud weather systems are not necessarily detected" | the page |
| [Evaluation of MRMS Snowfall Products over the Western United States](https://journals.ametsoc.org/view/journals/hydr/18/6/jhm-d-16-0266_1.pdf), Journal of Hydrometeorology, 2017 | limited in detecting very light snow (under 5 mm a day), because echoes under 5 dBZ are filtered out | search excerpt |
| [Cross Validation of Active and Passive Microwave Snowfall Products over the Continental United States](https://journals.ametsoc.org/view/journals/hydr/22/5/JHM-D-20-0222.1.xml), Journal of Hydrometeorology, 2021 | against CloudSat's radar, NOAA's product clearly underestimates the number of light snowfall events (under 0.2 mm an hour) | search excerpt |
| [Penn State, Interpreting Radar Images](https://courses.ems.psu.edu/learningweather/node/76) | the beam can pass over shallow snow clouds far from the radar | search excerpt |

The 2017 study names a second cause beside the beam's height: the faintest echoes are taken out of the map. We didn't separate the two.
