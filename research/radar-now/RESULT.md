# Result: the radar may say "now" beside a dry forecast

Counted once on December 29, 2026, on the 48 closed days (November 2023 to October 2025), with the programs and the choice as pushed before.
151,766 looks at 827 stations; everything printed is in `closed.txt`, the open days are in `open.txt` and `open-choice.txt`. Ranges: 95 of 100, by whole days.

## Forecast dry, the Radar page's own words
| the word | open days | closed days | |
|---|---|---|---|
| "here now" | 86.4 (84-88), 1,802 cases | **87.1 (85-89), 1,994 cases** | **holds** |
| "probably falling here" | 61.3 (58-65), 2,058 | **64.0 (61-67), 2,247** | holds as "probably", never as "now" |
| "maybe" | 28.2 (25-32), 4,308 | 31.3 (28-34), 5,371 | no: Daily says nothing |
| nothing said | 1.5 (1-2) | 1.3 (1-2) | |
| for comparison: today's word (the forecast alone is wet) | 68.2 (64-72), 3,603 | **71.5 (67-76), 4,353** | |

"Here now" against the conditions:
1. 85 of 100 or more, lower end 80, 200 cases on 20 days: 87.1, 85, 1,994 cases on 48 days. **Held.**
2. Each part 80 or more: November to March 88.2 (85-91), April to October 86.4 (84-89), west 89.0 (84-93, 309 cases), east 86.8 (84-89). **Held.**
3. Wrong ones in 1,000 looks not more than today's word has: 1.69 against 8.16. **Held.** They come on top of the 8.16.

With it, "now" finds 49 instead of 32 of 100 looks at which it fell. It would change 13 of 1,000 looks. By the rule the choice of my own isn't built, as the Radar page's word holds
(it would have held as well: 89.2 (87-91), 1,644 cases).

## Forecast wet, radar has nothing
Rain, nothing from 5 dBZ within 2 km, middle of the beam at most 2 km up: dry in **87.4 (84-90)**, 756 cases; November to March 84.8 (79-89), April to October 88.9 (85-92). **Held:**
"Rain possible now" in place of "Rain now". For snow and mix it doesn't hold and never came near (38 of 100 dry): there the radar may not talk the forecast away.

## Weak spots
- Snow and mix (forecast up to 2 °C): "here now" 80.9 (70-88), 251 cases; open days 80.6 (74-85). Faint echoes: 79.6 (68-87), 162 cases. An airport within 40 km that has just reported nothing: 76.8 (62-90),
  56 cases. All on the closed days, none was a condition.
- The sensors often don't feel drizzle and very light snow, so the shares for "here now" are rather too low and the one for "Rain possible now" rather too high (the gauge had nothing in that hour in 78.7).
  Within 10 minutes of the look it fell in 92.7 of 100 "here now".
- The forecast is NOAA's HRRR, from which Open-Meteo makes the page's 15 minutes, not the page itself: wet or dry alike on 47 of 49 saved pages.
- The words were rebuilt in Python on the mosaic's own grid; the app reads the picture. The nearest other station is an ASOS here, in the app any airport.
- Stations stand on airfields. Mountains are few among them.
- Left out: 10,784 looks of stations without reports that day, 1,225 without a next report, 1 without radar cover.

## Cost in requests
None to Open-Meteo. Either the device reads the picture the Radar page reads already (one per scan and place, 5 to 60 KB) and the airports, which Daily asks for already, or
the server reads NOAA's mosaic once per scan (about 1.2 MB) for everybody.
