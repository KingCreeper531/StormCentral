# From one photo to a tornado you can go around

Research only; nothing here is part of the app. One photo gives the outline from **one** side. The far side, the depth and
the sky behind the tornado can't be seen in it: here they are guesses, and every picture and film made with this says so.

Two photos so far, both public domain. Neither is kept here, nor are the films and pages.

- **Dimmitt, Texas, June 2, 1995** (`dimmitt.json`): NOAA/NSSL, Harald Richter, the lowest of three in
  [this file](https://commons.wikimedia.org/wiki/File:Dimmit_Sequence.jpg). Wide, dark, lit from behind.
- **El Reno, Oklahoma, April 30, 1978** (`el-reno.json`): photo courtesy of NSSL, from
  [this page](https://www.spc.noaa.gov/faq/tornado/torscans.htm). A thin, bent, white rope, lit from the front.

## The next photo, step by step

Marking takes most of an hour the first time; the computer's look takes 2 to 3 minutes each time (4 cores, no graphics card).

1. **May it be used?** Public domain or an open license, with the photographer's name kept. No people hurt, no names, no
   plates, no street where somebody was hit.
2. Save it as `photo.png`, about 700 pixels wide, and copy `dimmitt.json` to a new name.
3. **Lens and direction:** `fov` is how many degrees wide the picture is (46 is a guess for a normal lens on a film camera;
   for a digital photo work it out from the lens given in the file). `pitch`: how far the camera looks up, so that the
   horizon falls where it is in the photo. `yaw`: turns the sky so that it lies behind the tornado as in the photo.
4. **Size:** `m_per_px`, metres per pixel at the tornado, from the surveyed width, or from something of known size *at the
   tornado's distance*. A pole near the camera doesn't help. `ground_row` and `foot_col`: where the tornado stands.
5. **Outline:** `core` (the dense part) and `sheath` (the thinner dust round it), each row as pixel row, left edge, right
   edge, from the top down. Eight or nine rows are enough. `dust_m`: height, how far out to the left and to the right, in
   metres, always eight rows. `cloud_base_m`: the height of the cloud base.
6. **What isn't sky:** `not_sky` holds shapes round the funnel, the ground, poles and things in the air; list the small
   ones in `small` (counting from 0), so they are just painted over. `wires`: from, to, thickness.
7. **Light:** `sun` is direction and height, seen from the camera (0 = straight ahead, 90 = right). Work it out from the
   place, date and time if they're known. `rain`: the direction of the dark side.
8. `PY=python3 ./make.sh yours.json` gives `yours-beside.jpg`: the photo above, ours below, from the same place. Compare the
   edges, change the numbers, run it again.
9. When it fits: `./make.sh yours.json turn` gives `yours-turn.html`, one page to turn with a finger (about 20 minutes);
   `./make.sh yours.json film` gives `yours-film.mp4`, once round in 17 seconds (about 2 hours).
   After `turn`, `python3 cut.py yours.json web folder` packs the same 72 pictures into one file for our website.

**The ground from above** (`fields`, may be left out): `python3 fields_get.py 16 34.4995 -102.3292 12 fields.png` fetches a square of
6 km from the U.S. Geological Survey's public domain aerial photos (The National Map), here farmland south of Dimmitt. Choose
a square without a town. It's today's fields, not those of the day, and not the tornado's exact place.

**The sky from elsewhere** (`far_level`, `far_dark`, `far_patch`, `far_clouds`, may be left out): black patches in the photo are dust and low
cloud near the tornado. From the photo's side they stay; from elsewhere they're filled in from the clean sky round them, and a
wide layer of cloud of our own covers the rest.

Settings for other shapes (see `el-reno.json`): `grid` (above 1 for a taller tornado), `sheath_thick` and `dust_thick`
(0 = none), `things` (how many boards in the air), `cloud_white` (how bright the funnel is, set by comparing with the
photo), `fade_m` (where a rope fades into the cloud), `own_cloud_base` (below 1: our own cloud isn't drawn from the
photo's side, because the photo already shows it), `light` (the light's colour), `own_sky_max`, `own_contrast` and `own_soft`
(how bright, how rich in contrast and how soft our own sky is), `stained_left` (columns at the left where the old film has gone off colour), `show_ground` (degrees the camera looks lower than in the photo).

Needs g++ with OpenMP, ffmpeg and Python with numpy, opencv, matplotlib and pillow.

## How wrong can the shape be?

`how_wrong.py`: 2,000 made-up tornadoes (leaning, bent, oval, lumpy) whose shape is known, rebuilt from their outlines.
The middle one, and in brackets where the worst tenth begins. Size known to 3 %:

| Photos | Width from sides not photographed | Place nearer or farther, in tornado widths | Volume | Overlap with the truth (1 = the same) |
|---|---|---|---|---|
| 1 | 9 % (20 %) | 0.21 (0.91) | 11 % (30 %) | 0.58 (0.16) |
| 2, from opposite sides | 11 % (20 %) | 0.20 (0.79) | 12 % (27 %) | 0.57 (0.17) |
| 2, 30° apart | 11 % (21 %) | 0.06 (0.09) | 11 % (26 %) | 0.77 (0.67) |
| 2, 90° apart | 6 % (13 %) | 0.02 (0.03) | 5 % (13 %) | 0.86 (0.78) |
| 3, 60° apart | 5 % (7 %) | 0.02 (0.03) | 3 % (9 %) | 0.88 (0.84) |

With the size known only to 15 %, as is usual, one photo gives the width to 14 % (30 %) and the volume to 23 % (62 %).
So one photo is good for the width and the look; it misses a lean towards or away from the camera. A second photo from
the *side* helps most. One from the opposite side shows the same outline mirrored and adds almost nothing.
The made-up tornadoes are smoother than real ones, their edges are read to 3 % of the width, and both photos are from the
same second: a real one will be worse.

## What is known and what is guessed for Dimmitt

- **From the photo:** the outline on both sides, the dust at the foot, the colours, the sky beside the funnel.
- **From a published abstract** (Rasmussen and Straka; read as a search extract only): the funnel about 225 m wide near
  the ground, 320 m at the cloud base, the dust about 400 m across.
- **Assumed:** the lens (46°), and so the distance of 1,070 m; the sun low behind the tornado, from the bright sky in the
  photo and the time of day, not proven.
- **From another picture:** the fields, from an aerial photo taken many years later, a few miles from the town.
- **Made up:** the depth (round), the far side, the sky behind the tornado and everywhere outside the photo, the wind's
  speed in the film. The film's turning isn't measured.

**What still gives it away:** the funnel's edge is smoother than the real one; a faint trace of the wires; the light turns from yellow-green to grey on the way to the back; a soft sky,
because the photo is only 700 pixels wide; no poles, road or houses.

## And for El Reno

No size is known: the funnel was simply taken as 1,000 m high, so everything in metres could be larger or smaller, the
distance too. The place and width of the rope come from the photo. Its brightness was set by hand to match. The storm
cloud above it, seen from the other sides, is made up, and so is the ground (the photo's pasture isn't rebuilt).

## Two photos of the same real tornado

Looked for again; none was found that is free to use, from the same moment and from different *sides*. Dimmitt's three
photos are one person's, one after the other. The only pair is [Waurika 1976](../README.md#real-material), 499 pixels
wide, from opposite sides: by the table above it would add almost nothing to one photo. Research teams took such pairs on
purpose (NSSL's 2009 project planned cameras 60° apart, a picture every 5 seconds); asking them would be the way.
