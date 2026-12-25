# Written before the count (December 25, 2026)
Whose word for "now" is right: the forecast model's, or the nearest airport's report of the last hour?
- 40 pairs of airports of the lower 48 with one-minute stations, 10 drawn at random (seed 5) from each distance: under 10 km, 10 to 20, 20
  to 30, 30 to 40. One of each pair, by lot, is the place: its own report is the truth.
- Full hours of January, April, July and October 2026. Truth: the place's report nearest to the hour, at most 15 minutes from it.
- Model: Open-Meteo's best match for that hour, its weather code (51 and up is something falling). Neighbour: its last report up to the
  hour, at most an hour old.
- Asked: is something falling, yes or no; where both the truth and the word have it, is it the same word (drizzle, light, moderate, heavy;
  rain, snow, ice).
- The neighbour's word leads at the distances at which it's right more often than the model where the two disagree, in both halves of the
  months (January and July; April and October), with 30 disagreements or more in each.

# What follows (added December 25, before any result was looked at)
Each case by distance (under 10, 10 to 20, 20 to 30, 30 to 40 km) and in both halves of the months. "Falls" by the forecast: 0.1 mm or more in the hour
and a wet code; an hour stands here for the page's 15 minutes. Ranges by days.
- Airport reports rain or snow, forecast dry: where something fell at the place in 75 of 100 or more, Daily says "Rain now." with the airport's
  word. From 50 to 75 it names the airport ("The airport at Norman reports rain."). Under 50 nothing changes.
- Airport reports nothing, forecast wet: where it was dry at the place in 75 of 100 or more, Daily no longer says that it rains now. From 50
  to 75 it says "may". Under 50 nothing changes.
- A distance counts only with 30 cases or more on 10 days or more in each half, and only when both halves say the same. It ends at the first
  distance that doesn't hold.
- Thunder and freezing rain in the forecast are never talked away, whatever comes out.
