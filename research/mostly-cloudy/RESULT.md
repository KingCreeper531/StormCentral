# "Mostly cloudy" is true enough, and better than today's words

Counted on December 28, 2026 by [RULE.md](RULE.md), which was written and pushed before (commit b01132e53). 35 days of 2026, 45 airports in the United States, 12,504 hours for each source. All tables: [tables.txt](tables.txt). Ranges are 95 percent, by drawing days anew.

| When we'd say "Mostly cloudy" | National Blend | HRRR | Needed |
| --- | --- | --- | --- |
| Airport reports BKN or OVC | 93 of 100 (92 to 95) | 77 (73 to 81) | at least 60 |
| Airport reports nothing or FEW | 2 (1 to 3) | 10 (7 to 13) | at most 25 |
| Airport reports nothing, FEW or SCT | 7 (6 to 8) | 23 (19 to 27) | |

| Word off by two steps or more, all hours | National Blend | HRRR |
| --- | --- | --- |
| Today's four words | 25.6 (23.0 to 28.1) | 27.4 (25.0 to 29.8) |
| The five new ones | 14.9 (13.1 to 16.8) | 24.8 (22.5 to 27.0) |
| Difference | 10.7 fewer (9.7 to 11.8) | 2.6 fewer (2.3 to 3.0) |

- Today's "Partly cloudy" was the wrong word for most of its hours: airports reported BKN or OVC in 86 of 100 (Blend) and 70 of 100 (HRRR).
- **Thin high clouds.** The worry was that we'd say "Mostly cloudy" too often under them. It's the other way round: where the only broken or overcast layer was over 20,000 feet, both sources mostly had too little cloud. In hours without any layer under 20,000 feet "Mostly cloudy" had BKN or OVC in 71 of 100 (61 to 80, Blend) and 55 of 100 (41 to 68, HRRR, only 67 hours).
- HRRR has little between clear and overcast: "Mostly cloudy" in 460 hours, the Blend in 2,543. Its "Clear" had BKN or OVC over it in 18 of 100 hours. No limit cures that.

**What this doesn't say.** Airports report every cloud, thin ones too; the National Weather Service's own terms count only those one can't see through. One count, one year, only the United States, only "now" and no hours ahead. Three airports were left out by the rule, as they never reported a layer over 12,000 feet: Bismarck, Boise, Tucson. In HRRR one airport's grid point has a ground height 1,004 m off the airport's, probably a point at sea; it stayed in.

Again: `fetch.py ncep_hrrr_conus`, `fetch.py ncep_nbm_conus`, `fetch.py reports`, then `score.py` (Python with numpy, omfiles, s3fs). Data: Open-Meteo's archive on AWS (CC BY 4.0) and airport reports from the Iowa Environmental Mesonet.
