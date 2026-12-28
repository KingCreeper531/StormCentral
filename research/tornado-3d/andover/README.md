# Andover, Kansas, 29 April 2022: a real tornado from one camera

Exploratory scripts, run in this order inside a folder outside the repository that holds the data (nothing of others is
kept here): `cal.py` and `cal2.py` (where the camera is and looks), `along.py` (where the tornado is), `meas.py` (how big
it is), `turn_andover.py` (the video), `rad.py` (the radar check, needs arm-pyart).

**Data.** The City Hall camera's film on
[Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Andover_Tornado,_April_29,_2022,_City_Hall_East_Camera.webm)
(City of Andover, whose [own copy](https://www.youtube.com/watch?v=hBB_yOXU4QA) the Commons page names as its source). The city said on
December 28, 2026 that this video and the City Hall West Camera's may be used and shown with the credit "Video: City of Andover, Kansas". West isn't used yet: it's only on YouTube, and it shows the same side. The
[survey](https://www.weather.gov/ict/event_20220430) of the National Weather Service: 12.9 miles, up to 440 yards of damage. Aerial pictures from USGS The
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
| Distance | 1.6 miles (1.3 to 1.9), 2.6 km (2.1 to 3.0) |
| Width about 2,580 ft (786 m) up, the top of the picture | 430 ft (320 to 530), 130 m (97 to 162) |
| Width about 1,590 ft (483 m) up | 210 ft (150 to 260), 63 m (46 to 78) |
| Width about 810 ft (245 m) up, the lowest visible part | 60 ft (40 to 100), 18 m (11 to 30) |

If the film runs at real speed, distances and sizes are about half (see below).

A first run used the track traced from the survey's map picture (`cal.py` does that); these numbers use the official line
from the Damage Assessment Toolkit, read into `track.npy`. The film fits the official line better (misfit 4.2 instead of
5.7) and the distance stayed at 2.6 km.

**What's assumed:** that it's round, and that it doesn't lean towards or away from the camera. One side only was filmed.

**What's weak:**
- The film seems to run at about twice real speed. The directions need 30 m (23 to 39) per second of film, while radar
  shows the rotation moving along the track at 15 to 17 m/s. At real speed the directions miss by up to 7 degrees and
  the camera would have to be aimed 7 degrees wrong. That's strong but indirect: nothing in the film proves its speed.
  If it did run at real speed, distances and sizes would be about half.
- The city said that, to its knowledge, nothing was sped up. That speaks against the radar comparison, and neither is proof, so no size is
  given to the public.
- Airport reports of cloud heights that evening fit either case.
- All ranges take the steady speed for granted. The tornado wobbled, most of all in the last 45 s.
- There's no second view to check the shape against. The other Andover films on Commons
  (Andover Public Schools' cameras) show only debris at close range, and JR Hehnly's photo (CC BY 3.0) shows a wider
  funnel at another moment, with no time or place.
