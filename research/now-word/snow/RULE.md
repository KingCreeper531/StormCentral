# Snow at the airport, rain by the forecast: written before the count (December 28, 2026)

On December 28 Burlington, Vermont was told "39° / Light rain now" while its airport, 3 miles off, had light snow at 33 °F. The page throws
an airport's snow away where it's too warm for snow "here", and "here" is the forecast's temperature. Whose temperature should judge it: the
forecast's, or the airport's own, brought to the place's height (0.65 °C for 100 m)?

- **Places** (`places.py`): 56 airports by lot (seed 28) of the lower 48, 38° north and up without the Pacific lowlands, whose sensor tells rain from
  snow: 12 each whose nearest such airport is under 10, 10 to 20, 20 to 30 and 30 to 40 km off, and all 8 whose nearest is 150 to 500 m higher.
  Each has its three nearest within 40 km and 500 m of height beside it. The place's own reports are only the truth.
- **Days**: November to March, winters 2023/24 and 2024/25, the two halves. None of them was in an earlier count here.
- **Looks**: every 10 minutes. The airport is the nearest whose newest report, up to an hour old, has snow (also mixed with rain; no freezing rain,
  no thunder). Reports the app takes for a broken sensor don't count.
- **Truth**: what falls at the place at that minute, from its hourly reports and their times of begin and end. Snow, grains and pellets, also mixed
  with rain, are "snow"; rain and drizzle alone are "rain"; freezing rain is "ice".
- **The forecast's temperature**: the National Blend's for the place (IEM's archive, NBS, the newest run at the time, 3-hourly, in between by a line).
  Its runs are 5 to 11 hours old there, the page's an hour or two: its errors are somewhat larger than the page's. Whether the forecast had rain at
  all isn't known here, so what falls is asked only where something fell.
- **Asked 1, for the word**: looks where the page throws the snow away today (forecast above 2 °C), or leaves the word to the forecast (1 to 2 °C), while
  the airport's own temperature at the place's height fits snow (up to 1 °C). Something falls: was it snow or rain? The airport's snow has the word
  as far as **snow is right in more than 50 of 100, the lower end above 50 too, in both winters**, with 30 looks on 10 days in each. By distance
  (under 10, 10 to 20, 20 to 30, 30 to 40 km), then within that by height (up to 100, 100 to 250, 250 to 500 m apart), then by age (0 to 30, 30 to 60
  minutes). Each ends at the first step that misses.
- **Asked 2**: the same with the airport's temperature at 1 to 2 °C, and above 2.
- **Asked 3, for the sentence beside a dry forecast**: does something fall at the place as often as with snow the page believes today (forecast up to 1 °C)?
  If not more than 5 of 100 less in both winters, the sentence's own rules hold for it too.
- **Valley towns**: the airport 150 m or more above the place, shown apart. There "snow" must hold by itself, or height ends where it doesn't.
- **The other way around**, only shown: the airport has rain, the forecast is at 0 °C or less, the airport's temperature above 2.
- **The big number**, only proposed: how far the forecast's and the airport's temperature are from the place's own, by distance, and where they are 2 °C or
  more apart, which is nearer.
- **Range**: 1,000 draws of whole days, 95 of 100.
