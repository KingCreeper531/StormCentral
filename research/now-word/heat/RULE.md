# Whose temperature is the big number? Written before the count (December 28, 2026)

The winters 2023/24 and 2024/25 (../snow, by the way) had an airport under 10 km away nearer to the place's own temperature than the forecast (0.86 against 0.99 °C), and up
to 20 km while it rains or snows there (0.75 against 1.00). Those were days with snow somewhere near. Before the page's number follows an airport, this has to hold on days it
wasn't found on, in summer too, and the number may not jump, contradict the hours beside it, or follow a broken sensor.

- **Places, truth, airport, height**: as in ../snow/RULE.md. The airport is the nearest within 20 km and 500 m of height, its report up to 75 minutes old, its air brought to
  the place's height (0.65 °C for 100 m). Truth: the place's own temperature, on a line between its hourly reports.
- **Forecast**: the National Blend's, its run two hours old, on a line between full hours.
- **Days**: January, April, July and October 2024, 100 full hours of each by lot (six fields of the whole country for each) (seed 29), looked at 10, 30 and 50 minutes after. April, July and October are in no count here
  yet; January has only been counted by its days with snow. Judged on these. The winters are only shown.
- **Three candidates**: (F) the forecast; (A) the airport's number as reported; (C) the forecast moved by what it was off at the airport when that reported: F now + A - F then.
- **1. Under 10 km**: the page follows the better of A and C where its mean error is at least 0.1 °C less than F's in the four months together, less in at least three of them, and in none
  more than 0.1 worse; and where it's 2 °C or more from F, it is nearer in 55 of 100 or more, the lower end above 50.
- **2. From 10 to 20 km**: the same, only while rain or snow falls at the airport; and shown for dry weather.
- **3. Age**: 0-20, 20-40, 40-75 minutes. It ends at the first that misses 0.05 °C less than F.
- **4. The hours after**: what is left of the correction at the full hours 1, 2, 3 and 6 after it (by the look 10 minutes after the full hour): the share k of it that makes the smallest error, from 0 to 1 in steps of 0.1, taken from January and
  July, judged on April and October. It's used for an hour if the error is smaller there than without.
- **5. Broken sensors**: how often A is 5 °C or more from F, and who was right then. If A was right in under 70 of 100, it counts only when another airport within 40 km is within 3 °C of it.
- Range: 1,000 draws of whole days, 95 of 100.
