# From one photo to a tornado you can go around

Research only; nothing here is part of the app. One photo gives the outline from **one** side. The far side, the depth and
the sky behind the tornado can't be seen in it: here they are guesses, and every picture and film made with this says so.

The photo used: Dimmitt, Texas, June 2, 1995, NOAA/NSSL, Harald Richter, public domain, the lowest of three in
[this file](https://commons.wikimedia.org/wiki/File:Dimmit_Sequence.jpg). It isn't kept here, nor is the film.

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
8. `PY=python3 ./make.sh yours.json` gives `beside.jpg`: the photo above, ours below, from the same place. Compare the
   edges, change the numbers, run it again.
9. When it fits: `PY=python3 ./make.sh yours.json film` gives `film.mp4`, once round in 17 seconds (about 2 hours).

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
  photo and the time of day, not proven; the fields.
- **Made up:** the depth (round), the far side, the sky behind the tornado and everywhere outside the photo, the wind's
  speed in the film. The film's turning isn't measured.

**What still gives it away:** patches of cloud beside the foot that aren't in the photo; a pale strip along the left edge
where the photo's sky ends; the funnel's upper left corner spreads more than the real one; a faint trace of the wires; a
soft sky, because the photo is only 700 pixels wide; no poles, road or houses.

## Two photos of the same real tornado

Looked for again; none was found that is free to use, from the same moment and from different *sides*. Dimmitt's three
photos are one person's, one after the other. The only pair is [Waurika 1976](../README.md#real-material), 499 pixels
wide, from opposite sides: by the table above it would add almost nothing to one photo. Research teams took such pairs on
purpose (NSSL's 2009 project planned cameras 60° apart, a picture every 5 seconds); asking them would be the way.
