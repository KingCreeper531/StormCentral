# Can a tornado be rebuilt in 3D from people's videos?

Research only; nothing here is part of the app. **In short:** the visible funnel's place, width, height and lean can be
worked out from three or more videos taken from different sides, if each shows things on the ground whose place is known.
That is shown on *made-up* tornadoes only. For one real tornado, a single fixed camera and the surveyed track gave a rough
size and place. No real tornado with several usable videos was found, so the full method isn't proven on a real one.

| File | What it does |
|---|---|
| `made_up_tornado.py` | A made-up tornado, made-up phones with their errors, and the solver |
| `made_up_pictures.py` | Made-up pictures with haze, rain and dust, and reading the outline back from them |
| `run_made_up.py` | 120 made-up scenes for each question → `results/made-up.json` (about 9 minutes on 4 cores) |
| `draw_made_up.py` | `results/made-up-tornado.png` |
| `turn_made_up.py` | A turning video of the made-up tornado next to the rebuilt one |
| `skyline.py` | Does the skyline tell a phone's direction? Real ground heights, made-up phones → `results/skyline.json` |
| `waurika.py` | A real tornado photographed from both sides → `results/waurika.json` |
| `radar_place.py` | A real tornado's surveyed path against the weather radar → `results/radar-place.json` |
| `two_sides.py` | Only two cameras: which angle works → `results/two-sides.json` |
| `check.py` | Checks that the test itself is right |

**From one photo only:** [one-photo](one-photo/README.md), with a film going around it.

**The next real tornado:** [NEXT.md](NEXT.md) says what the videos must have and what to do, step by step.

Needs Python with numpy, scipy, matplotlib and pillow (`radar_place.py`: arm-pyart too). Photos and radar files are
downloaded to a folder outside the repository.

## What has been done before

The publishers' sites couldn't be opened from where this was written: what follows comes from search extracts and
abstracts, not from reading the papers in full.

- **Measuring tornadoes in photos.** Wakimoto, Atkins and others lay a grid of directions over a photo from landmarks,
  with an error of 0.1 to 0.2 degrees, and take the distance from a second camera or from the damage path
  ([LaGrange 2009](https://farm.atmos.illinois.edu/contents/pubs_pdf/2011-Wakimoto_etal-The_LaGrange_tornado_during_VORTEX2-Part1-photogrammetric_analysis_with_single-Doppler_radar_data.pdf),
  [Moore 2013](https://escholarship.org/content/qt1md9s51b/qt1md9s51b.pdf),
  [Dodge City 2016](https://ams.confex.com/ams/29SLS/webprogram/Paper344588.html)).
- **Many people's videos of one tornado.** For El Reno 2013, Seimon and others gathered the films of over 90 chasers,
  set the clocks by lightning to 0.03 s and the places by map matching to about 5 m, and showed up to four at once next
  to radar ([2016 abstract](https://ams.confex.com/ams/96Annual/webprogram/Paper290242.html),
  [display](https://ams.confex.com/ams/28SLS/webprogram/Paper301451.html),
  [paper](https://journals.ametsoc.org/view/journals/bams/97/11/bams-d-15-00174.1.xml)). So collecting,
  timing and placing such films is proven, by experts, by hand.
- **Clouds in stereo.** Romps and Öktem use fixed, calibrated cameras about 1 km apart; their later set-up gives clouds on a
  50 m grid every 20 s ([2018](https://www.romps.berkeley.edu/papers/pubdata/2018/bams/18bams.pdf),
  [calibrating without landmarks](https://romps.berkeley.edu/papers/pubs-2011-velocity.html)).
- **Shape from outlines** needs exact cameras, and few views give a loose shape
  ([course notes](https://web.stanford.edu/class/cs231a/course_notes/05-active-volumetric-stereo.pdf)).
- **Radiance fields and Gaussian splatting.** Done for a small *laboratory* tornado with eight fixed cameras, only seven
  of which the software could place ([2025](https://arxiv.org/abs/2506.18677)), and from few cameras on one side with
  airflow rules filling in what wasn't seen ([Tornado4D](https://arxiv.org/pdf/2611.31435)). Neither is a real storm.

**What would be new:** no published work was found that turns ordinary phone videos of a real tornado into a measured 3D
funnel, and none that shows one inside a radar volume to the public. The parts are all known; the new thing is doing it
with untrained people's phones, openly stating the error. A search that finds nothing isn't proof that nothing exists.

## The made-up test

![Made-up tornado, filmed by five made-up phones, and the outline rebuilt from their pictures](results/made-up-tornado.png)

The made-up funnel is bent, oval, wanders, pulses, turns and has a dust skirt; the solver fits a round, bent tube moving
at a steady speed, all cameras at once. "Useful" was fixed before the first run: place within 100 m, width within 20 %
(worst of three heights), height within 15 % and lean within 5 degrees, all at once. With 120 scenes a share is good to
about 5 to 9 points. Each cell: the usual miss / the miss exceeded in one scene of ten.

Unless noted: 5 phones all around at 1.5 to 6 km, position 10 m off, compass 10°, clock 1 s, zoom unknown, 3 known things
on the ground per picture.

| | Useful | Place (m) | Width | Height | Lean (°) |
|---|---|---|---|---|---|
| 1 phone | 0 % | 1839 / 3200 | 52 / 69 % | 58 / 68 % | 15 / 29 |
| 1 phone and the surveyed path | 2 % | 337 / 1044 | 24 / 59 % | 36 / 63 % | 30 / 59 |
| 2 phones | 67 % | 44 / 191 | 7 / 14 % | 3 / 14 % | 2.4 / 6.2 |
| 3 phones | 88 % | 28 / 67 | 6 / 12 % | 3 / 9 % | 2.0 / 4.3 |
| 5 phones | 93 % | 20 / 43 | 5 / 10 % | 2 / 6 % | 2.0 / 4.1 |
| 8 phones | 96 % | 17 / 34 | 5 / 9 % | 2 / 5 % | 1.9 / 4.0 |
| No known things, zoom unknown | 0 % | 93 / 214 | 74 / 83 % | 43 / 49 % | 7.6 / 13 |
| No known things, zoom known | 92 % | 42 / 85 | 5 / 10 % | 3 / 7 % | 2.2 / 4.2 |
| 1 known thing | 50 % | 60 / 189 | 9 / 28 % | 11 / 30 % | 2.3 / 6.5 |
| 2 known things | 91 % | 26 / 62 | 6 / 10 % | 4 / 10 % | 2.0 / 4.2 |
| 3 known things, one mistaken | 68 % | 56 / 137 | 6 / 15 % | 5 / 14 % | 2.3 / 4.8 |
| Position 30 m off | 93 % | 21 / 51 | 5 / 10 % | 3 / 7 % | 2.0 / 4.2 |
| Clock 5 s off | 89 % | 39 / 83 | 6 / 11 % | 4 / 6 % | 2.0 / 4.0 |
| Clock 15 s off | 57 % | 89 / 156 | 6 / 12 % | 4 / 8 % | 1.7 / 3.5 |
| 5 to 10 km away | 89 % | 37 / 79 | 6 / 12 % | 3 / 9 % | 2.2 / 4.3 |
| All within 60° | 89 % | 31 / 68 | 6 / 10 % | 3 / 9 % | 2.2 / 4.3 |
| All within 30° | 60 % | 63 / 160 | 7 / 11 % | 5 / 10 % | 2.6 / 5.3 |
| All within 15° | 28 % | 144 / 348 | 8 / 15 % | 8 / 16 % | 3.4 / 7.8 |
| Outline read from pictures, haze | 92 % | 21 / 41 | 8 / 17 % | 2 / 6 % | 2.3 / 4.1 |
| Outline read from pictures, rain | 83 % | 30 / 63 | 8 / 17 % | 4 / 10 % | 2.3 / 4.1 |
| Outline read from pictures, heavy rain | 40 % | 50 / 189 | 15 / 38 % | 5 / 15 % | 4.2 / 16 |
| Everything bad at once, 1 known thing | 8 % | 177 / 401 | 26 / 53 % | 28 / 52 % | 4.7 / 13 |
| Everything bad at once, 3 known things | 67 % | 69 / 139 | 10 / 17 % | 5 / 11 % | 2.5 / 6.3 |

All rows are in `results/made-up.json`.

- **The ground decides.** With two or three known things in the picture the compass doesn't matter at all.
- **Least that's useful:** 3 phones spread over 60° or more, two (better three) known things each, clocks within 5 s.
  Three phones with position 30 m, compass 20° and clock 5 s off at the same time are useful only 61 % of the time.
- **It's too sure of itself** in bad cases: with all phones within 15°, the place is within twice the error it states in
  62 % of scenes, against about 95 % in good ones. A stated error has to be widened there, or nothing shown.

**Not tested:** lens distortion, the sun, matching sounds or flashes between real films (clock errors were simply drawn),
hills under the tornado, several vortices, two tornadoes at once, a person marking the wrong funnel. The box around the
funnel was assumed to be drawn by a person. The solver was also given a rough place, usually some 600 m off, as from
radar. Real films will do worse.

### The skyline doesn't help on the plains

Real ground heights around five places, made-up phones with a compass up to 20° off, 40 spots each. Share of spots where
the direction came out within 1°:

| | No trees | A row of trees every 4 km | every km |
|---|---|---|---|
| El Reno, Oklahoma | 95 % | 22 % | 10 % |
| Dodge City, Kansas | 92 % | 35 % | 10 % |
| Manhattan, Kansas | 62 % | 60 % | 50 % |
| LaGrange, Wyoming | 92 % | 80 % | 32 % |
| Chattanooga, Tennessee | 82 % | 82 % | 68 % |

Trees that are on no map are taller than the plains' own skyline. Buildings, masts, water towers and road crossings have
to do it there.

## Real material

| Source | License | Use |
|---|---|---|
| Waurika, Oklahoma, 30 May 1976, [two photos](https://www.spc.noaa.gov/faq/tornado/torscans.htm) | Public domain ("Photo courtesy of NSSL"; the one looking east released at that size by David Hoadley) | Two opposite sides, seconds apart. Used below |
| Goshen County (LaGrange), Wyoming, 5 June 2009, [three photos](https://www.weather.gov/cys/GoshenCountyTornado) credited "NOAA VORTEX2" | Public domain as government work on an NWS page | A cone, a dissolving funnel and a rope: three different moments, no time or place given. No two can be put together. The page's other tornado photos are Dan Fitts' own and weren't used |
| The other photos on the Waurika page | Public domain | One view per tornado |
| [Mallorca, 29 August 2020](https://doi.org/10.5281/zenodo.17252258), video by Aleix Subirà | CC BY 4.0 | One viewpoint, and the funnel has no clear outline |
| [El Reno 2013](https://www.weather.gov/oun/events-20130531) and [Selden 2021](https://www.weather.gov/gld/May242021Tornadoes) photos on weather.gov | Credited to private people; NWS pages are public domain ["unless specifically noted otherwise"](https://www.weather.gov/disclaimer) | Not used |
| Hugging Face (7 searches) and Zenodo (14 searches) | – | No other tornado film |

**No set of two or more usable views of the same moment from different sides was found**, apart from Waurika. Looked at on
Wikimedia Commons:

- **Andover, Kansas, 29 April 2022 (EF3).** The City Hall camera shows the funnel clearly for minutes. One view only, but
  with the surveyed track it gives a real, rough size: see [andover](andover/README.md).
- **Goshen County, Wyoming, 5 June 2009.** Four of the five VORTEX2 photos were seen: different moments, no times.
- **Dodge City, Kansas, 24 May 2016.** Two openly licensed pictures five minutes apart by their cameras' clocks:
  ["stovepipe"](https://commons.wikimedia.org/wiki/File:A_large_%22stovepipe%22_shape_tornado_near_Dodge_City,_Kansas.jpg)
  by Lane Pearman (CC BY 2.0) and
  ["Evolution of a Tornado"](https://commons.wikimedia.org/wiki/File:Evolution_of_a_Tornado.jpg) by Jason Weingart (CC
  BY-SA 4.0). The second is eight shots stitched together, so it can't be measured. Their originals might overlap.

Commons has some 40 other tornado videos under open licenses, nearly all one view per tornado; its search was too busy to
finish. The NOAA photo library refused, NSSL's own full-size pictures are gone, and the Internet Archive and Flickr
couldn't be reached.

**Waurika, both sides (real).** Two people stood on the same road on opposite sides. Both photos show the funnel leaning
to the south going up, but by 22° (19 to 25) in one and 30° (27 to 32) in the other; the width 50 pixels up is 0.28 (0.20
to 0.36) and 0.19 (0.11 to 0.28) of that height. So the same lean comes out mirrored, as it should, but the amounts differ
by more than the reading errors: the views weren't quite opposite, not quite simultaneous, and a dark funnel against
light and a lit one against dark have different edges. Real outlines disagree more than the made-up ones. Nothing can be
given in metres: the distances and lenses aren't known. There's no radar file to compare with either, and Storm Events
has two tornadoes in that county that day (100 and 33 yards wide) without saying which this is.

**Radar against the survey (real).** The Dodge City tornado of 17:22 CST on 24 May 2016 (EF2, 5 miles, 550 yards) passed
15 to 17 km from the KDDC radar. For the first seven minutes the strongest rotation in the lowest tilts lies 30 to 480 m
beside the surveyed path. After that it jumps to other places 0.6 to 3.6 km off: other rotations in the same storm. So
radar can give the rough place the solver needs, but someone has to check it's the right one.

## If it goes into the app

- **Measured or filled in.** Solid only where at least two people from different sides saw both edges. Behind dust, trees
  or rain, and where the funnel melts into the cloud: dashed or see-through, and said in words. Fewer than three good
  videos, all from one side, or a stated error over the limits: no 3D, only the videos on the map.
- **What it is:** the visible funnel of cloud, as a smooth shape with its error. Not the wind, which reaches beyond it,
  and not its surface: few phones all see different sides of it.
- **How much computing:** the solver takes about half a second for five phones on one processor core and needs no graphics
  card. The result is a few numbers per moment, some kilobytes. Decoding videos is the heavy part and can be done on a few
  still pictures picked on the uploader's own phone.
- **Privacy:** consent for this use, with a license and a way to take it back; faces and number plates blurred before
  anyone else sees a picture; a camera's place shown only roughly, and never when it's a home; location data stripped from
  what's published.
- **Safety:** uploads open only after the warning has ended. Nothing counts, ranks or rewards how close someone was, and
  films from closer than a set distance aren't asked for: from 5 to 10 km the test is nearly as good (89 %) as from 1.5 to
  6 km (93 %).
