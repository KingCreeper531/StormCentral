# Unfinished: under which skies is the airport asked?

Saved on 2026-12-29 before the session was archived. The rule was written before loading (RULE.md); the count was NOT finished.

- Loaded: the forecasts of 16 place-months (`forecast/`, 14 places in January 2022, 2 of them in July too). The first look, January at 12 pairs of airports, gave the 20 % cloud limit in the app; that's thin.
- Open: the other months. Open-Meteo refused most requests (429), so load slowly.
- The airport reports (36 of the stations, 7 MB) aren't here: `python get.py iem` loads them again from Iowa State.
- To go on: rename `forecast/` to `g/`, run `get.py om` and `get.py iem`, then `count.py`.
- Not by the rule: the app counts a report for 75 minutes, RULE.md says 60. Reports come hourly, a few minutes late.
- A report can be over when it's shown (Harrisburg, 2026-12-25), so the airport and the age stay in the sentence.
