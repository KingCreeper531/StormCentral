# "Usually no more than": does it hold for the hours still to come?

A reader's count for the line "About 0.8 in more by 6 AM, usually no more than 1.5 in." (`dayLimit`, then the next round step).
The limit was made for whole days; the line uses it for what is left of one.

- 40 airports, 2024 and 2025, only days open to every study (`free-days.txt`, days run 12 to 12 UTC).
- Forecast: the National Blend's 6-hour amounts at the airport, 5 to 17 hours ahead (Iowa Environmental Mesonet). Measured: the airport's hourly gauge.
- Left out: snow, and anything below 35 °F. Ranges: days drawn again 400 times.

| Raining at the start, next 12 hours | Stayed under, of 100 | Cases | Twice the limit or more |
|---|---|---|---|
| all | 86 (85-88) | 3,932 | |
| below 68 °F | 90 (88-91) | 2,481 | 2 in 100 or fewer |
| 68 °F and more | 80 (78-82) | 1,451 | |
| 68 °F and more, under 0.1 in forecast | 76 (72-80) | 404 | 13 in 100 |

For 6 hours: 86 (85-87), 79 (76-81) from 68 °F on. With the gauge's hours moved by one either way the figures change by 3 at most.

Not the page's own forecast: that one is a mix, made fresher. Thunder wasn't counted by itself; warm air stands in for it.
To repeat: `get.py` (one request at a time, some 10 minutes), then `an.py`.
