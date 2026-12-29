# How long a report of freezing rain counts: written before it is counted (December 29, 2026)

An airport's word for now ends 60 minutes after its report, and the next hourly one comes a few minutes later. In between Daily says "Light rain
now" where it said "Freezing rain now", and takes a danger back for want of a report. Below, the page already tells of a report for 75 minutes.

- **The word**: freezing rain and freezing drizzle count for 75 minutes, as long as the page tells of a report. Snow, rain and thunder stay at 60.
- This isn't chosen by a count but by caution: ice taken back wrongly is worse than ice told ten minutes too long. A newer report of the same
  airport ends it at once, as before.
- **Counted to see whether it holds** (`iceage.py`), on every report the snow counts loaded (November to March, 2022/23 to 2024/25; about 144 airports): after a report of freezing
  rain or drizzle whose next one comes 55 to 75 minutes later, how often did that have freezing rain or drizzle again? And how often anything but
  plain rain above freezing (ice, snow, pellets, nothing falling, or rain at 0.56 °C and less)?
- **It holds** if the first is 50 of 100 or more in the two new winters together. If not, the 75 minutes go back to 60, and that is said.
- Known before: a doubter saw 87 of 100 (118 cases) in winter 2022/23. So only 2023/24 and 2024/25 are new; they are shown by themselves and
  decide.
- Range: 1,000 draws of whole days, 95 of 100.
