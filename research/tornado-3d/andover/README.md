# Andover, Kansas, 29 April 2022: a real tornado from one camera

Exploratory scripts, run in this order inside a folder outside the repository that holds the data (nothing of others is
kept here): `cal.py` and `cal2.py` (where the camera is and looks), `along.py` (where the tornado is), `meas.py` (how big
it is), `turn_andover.py` (the video), `rad.py` (the radar check, needs arm-pyart).

**Data.** The City Hall camera's film on
[Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Andover_Tornado,_April_29,_2022,_City_Hall_East_Camera.webm)
(City of Andover; marked public domain there because no person held the camera; the city hasn't been asked). The
[track map](https://www.weather.gov/ict/event_20220430) of the National Weather Service. Aerial pictures from USGS The
National Map. Radar KICT.

**How.** One camera can't measure distance. But the tornado's track was surveyed, so where the line of sight meets the
track is where the tornado stood.

1. The camera's place, direction and lens come from eight things seen both in the film and from the air (planters, street
   corner, pavilion, stage) and from a street that runs due south. The fit puts it on City Hall's south front, 9 m up.
   Directions are good to 2 to 3 degrees.
2. The funnel's foot was read by hand at 22 moments and matched to the bends of the track, at a steady speed.
3. Edges were read by hand and turned into metres with that distance.

**What came out, 175 s into the film** (middle, and the range 9 out of 10 tries fall in):

| | |
|---|---|
| Distance | 2.6 km (2.3 to 3.1) |
| Width at the top of the picture, about 790 m up | 133 m (102 to 173) |
| Width about 490 m up | 64 m (48 to 85) |
| Width at the lowest visible part, about 250 m up | 19 m (11 to 30) |

**What's assumed:** that it's round, and that it doesn't lean towards or away from the camera. One side only was filmed.

**What's weak:**
- The film seems to run at about twice real speed. The directions need 33 m (27 to 39) per second of film, while radar
  shows the rotation moving along the track at 15 to 17 m/s. At real speed the directions miss by up to 7 degrees and
  the camera would have to be aimed 7 degrees wrong. That's strong but indirect: nothing in the film proves its speed.
  If it did run at real speed, distances and sizes would be about half.
- Airport reports of cloud heights that evening fit either case.
- All ranges take the steady speed for granted. The tornado wobbled, most of all in the last 45 s.
- There's no second view to check the shape against. The other Andover film on Commons shows only debris at close range.
