# The measured tornado, drawn as if it had been filmed

**Measured:** place, height, width and sideways lean of the funnel, from [andover](../andover/README.md). **Drawn in:**
everything else, that is the cloud, dust, light, spin, houses and trees. A picture this lifelike of a real tornado must never pass for
real footage: `develop.py` writes the label on every picture, and it stays there.

A small volume renderer of our own (`film.cpp`, C++ and OpenMP, no graphics card): lines of sight walk through noise shaped
into a funnel, a cloud base and dust. Soft, ragged edges would change the size, so the program measures its own drawing at
every height and corrects it until it's as wide as measured (within a metre).

```bash
g++ -O3 -march=native -ffast-math -fopenmp -o film film.cpp
python3 ground.py LAT LON data        # heights, aerial picture, trees and houses round the tornado's foot
python3 prepare.py MEASURED data shape.txt   # the measured shape, and open places to stand 1.5 miles away
mkdir r && bash run.sh 1440 810 288.3 0.8    # size, then where the sun stands: direction and height in degrees
python3 cut.py r 1440 810 film.mp4
```

`run.sh` only calculates what's missing, so it can be stopped and started again. A picture takes some 6 to 14 s on 4
cores at that size. Python needs numpy, scipy, matplotlib, pillow and opencv; `cut.py` needs ffmpeg.

**For another tornado,** change: the place to stand and the way of the camera (`shots.py`, and the clearing round that
place in `things` in `film.cpp`), the side the real camera looked from (`drawn_width`), the clear slot (`SLOTAZ`), the
sizes in `cut.py`, the sun.

**Andover:** the sun was at the horizon in the west-northwest (288 degrees); by radar the tornado was at this place at
about 8:17 PM CDT, sunset was at 8:16.

**Not real:** the houses and trees are guessed from the aerial picture's colours. Neighbourhoods and fields are where they are,
single houses aren't. Everything stands undamaged on purpose, and there are no people.

Ground: USGS The National Map (aerial pictures) and the open Terrarium elevation tiles.
