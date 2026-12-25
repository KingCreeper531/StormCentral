# Trial: past tornadoes on the 3D map

One past tornado between today's 3D buildings: its path, the ratings of the official damage survey, and a slider for where it was when.
A trial page, not part of the app. `bash trial-3d/past.sh data` gets the data, builds the page and serves it at
`http://127.0.0.1:3290/past.html?id=moore-2013` (or `andover-2022`; `&look=light`, `&blocks=1`, `&flat=1`).

## What the survey archive holds (looked at on December 25, 2026)

NWS Damage Assessment Toolkit: 13,123 lines, 243,251 points, 11,243 outlines. Lines of tornadoes (EF rating) since 2007: 12,105.
10,381 of them have at least one rated point beside them, 6,825 five or more, 1,920 twenty or more. Against NOAA's Storm Events
Database, where a tornado has one entry per county:

| Years | Official entries with a path | EF2 and stronger |
|---|---|---|
| 2007 to 2010 | 0 to 5 % | 2 to 11 % |
| 2011 to 2013 | 13 to 26 % | 25 to 47 % |
| 2014 to 2016 | 38 to 48 % | 53 to 64 % |
| 2017 to 2020 | 51 to 69 % | 62 to 88 % |
| 2021 to 2023 | 71 to 76 % | 93 to 98 % |
| 2024 to 2026 | 85 to 93 % | 97 to 100 % |

"With a path" = a surveyed line within 2.5 km of the entry's start and a day of it. **Good for the strong ones from 2021 on. Never
complete:** a missing path must read "no surveyed path in the archive", not "no tornado".

- **Joplin 2011 and Greensburg 2007 aren't in it at all.** Moore 2013 has a line without a rating, but outlines from EF0 to EF5 and
  thousands of points. El Reno 2013 has no line, one outline and a few hundred points.
- **Its times can't be used alone.** Where an entry matches, the start is the same within 5 minutes in 69 % (to 2012), 83 % (to 2016), 92 %
  (to 2020) and 95 % (since 2021); most of the rest are off by whole hours. So times come from Storm Events.
- **Rating and width** match Storm Events in 97 to 98 % and 92 to 96 % of tornadoes in one county. Andover 2022 is one that doesn't: 440
  yards here, 250 in Storm Events. The official one is used. The width is missing for up to 11 %.

**By hand:** Rolling Fork 2023 (EF4), Noble 2023, Ethelsville 2020, Romeville 2024 and Oakdale 2018 agree with Storm Events in rating,
width and time. Mayfield 2021 agrees in rating and time; its width is 1,760 yards here and up to 2,600 there. Andover differs in
width. Moore has no rating or width on its line. Joplin is missing. One EF0 of March 28, 2018 near Jackson, Mississippi has a start time
hours off.

**Terms.** NWS information is in the public domain unless noted otherwise, with the source named and nothing that looks like an endorsement
(weather.gov/disclaimer). The service calls its data preliminary and points to Storm Data for the official figures. NCEI asks to be
cited. The toolkit's own web page couldn't be opened from here, so its terms weren't read there.

## What the page does with it

- **Outlines** where the survey drew them (Moore). Otherwise the path in stretches of about 1 km, each with the strongest rating found on it, as wide
  as the tornado was at its widest (Andover). Fewer than three ratings on a stretch: gray.
- **Time:** known at the start, the end and where the tornado crossed a county line. In between it's worked out evenly, and the page says so.
- **Warnings** as first issued, and for the place on the slider how long it had been warned without a break.
- **No home is singled out.** Most of Moore's ratings are of single homes. They're only shown by block (about 220 yards), and only with three
  or more. Outlines under 4 hectares aren't drawn. No photos, comments, addresses, names or numbers of dead are read into the page.
- **Buildings are today's**, and the page says that at the top.
- Color is one hue from weak to strong, checked for color blindness on both backgrounds; every rating is also written out.

One tornado is 17 to 100 KB, its buildings 0.3 to 1 MB along the whole path.

**Not done:** Spanish, a way in from Storm history, a real phone, screen readers. The two tornadoes were set up by hand; for all of them the survey's
line has to be matched to the official entries by a program, and shown only where they agree.
