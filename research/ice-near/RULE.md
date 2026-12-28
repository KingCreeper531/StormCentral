# Written 2026-12-28 14:33 UTC, before any of these reports was loaded
Question: beside a forecast with nothing now, how often is a report of ICE or THUNDER nearby true for the place? (station-says-so 8204623e1 names both up to 40 km and 75 minutes.)
- Reports: Iowa State's archive. Ice: MN, WI, MI, PA in February 2025 and December 2025. Thunder: KS, IL, GA, FL on August 5 to 14, 2025. None of these days is in research/now-word (Jan, Apr, Jul, Oct 2026) nor in the branch's own counts.
- Place: every station with a working sensor (AO2) at each of its own routine reports; that report is the truth. Airports: all others, through the branch's own code (reportsNear, reportedNear), with the place's height and temperature.
- Forecast: HRRR's first hour (Amazon), dry = under 0.1 mm in that hour. Clouds: its total cloud cover.
- Truth for ice: "ice" (FZ.. or PL at the place), "anything falls". For thunder: "thunder at the place", "thunder there or in its vicinity (VCTS, or lightning named in the remark isn't had)", "rain".
- Named is right if anything falls at the place, or thunder at/near it, in 50 of 100 (range by days, 95 of 100 draws); 30 cases on 8 days or more, else "too few". By distance: up to 8, 16, 40 km; by age: up to 30, 60, 75 min; by difference in height: under 150 m, 150 to 500 m.
- Danger counts apart: how many of 100 places with ice of their own and a dry forecast have such a report to hear, and how many of these have clouds under 20 %.
- Base: the same when no airport reports anything.

Added 15:10 UTC, before any count was seen: December 2025 turns out to be in the branch's own count (…vCPr, 15:09). So February 2025 decides for ice, December is only shown. Under 30 cases or 8 days in February: January 2025 is loaded too.

Added 15:28 UTC, AFTER the first look at the counts (so it's not a rule written before):
- Automatic stations have no sensor for freezing drizzle, and simple ones report freezing rain as rain. The truth "nothing" there is blind to freezing drizzle. So FZRA and FZDZ are shown apart, and "ice" at the place also counts rain, drizzle or UP at 0 C or colder.
- Under 16 km there are too few ice cases (19 in February). February 2025 in OH, IN, NY, NJ, MA is added for that distance alone, same rule: 50 of 100, 30 cases, 8 days.
