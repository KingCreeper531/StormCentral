# The next tornado, from start to finish

For a tornado filmed by two or more cameras. Each step names its script. **Never done yet with real films from two sides:**
steps 1, 3, 4 and 6 were done for [Andover](andover/README.md) with one camera, step 5 only on made-up tornadoes.

## What the videos must have

| | Needed | Why (made-up tests, 120 scenes each) |
|---|---|---|
| Leave to use it | An open license or a written yes; the original file | No scraping, nothing private |
| Angle between the cameras | 60 to 120°, best about 90° | Two cameras are useful in 74, 82 and 79 % at 60, 90, 120°; 48 % at 30°, 51 % when opposite |
| Known things in each picture | 3 or more: corners, masts, crossings that a map or aerial picture shows, spread across the picture | With 2 instead of 3: 62 % instead of 82 %. With none: 0 % |
| Clocks | Within 1 s of each other: a clock in the picture, a lightning flash or a power flash both saw | 5 s off: 61 %. 15 s off: 31 % |
| Film speed | Proven real speed | Andover's doubt about it makes every size uncertain by half |
| The funnel | Both edges visible, at the same moments in all films | Heavy rain: 40 % even with five phones |
| Camera | Standing still, zoom not changing, place known to 30 m | |

"Useful" = place within 100 m, width 20 %, height 15 %, lean 5°, all at once. **A third camera is worth more than anything
else:** 88 % against 67 % with cameras all around. Angles: `two_sides.py`; the rest: `run_made_up.py`.

## The steps

1. **Collect** (outside the repository). Films, the survey's line from the Damage Assessment Toolkit, aerial picture, radar.
   *Waiting for a yes from the owners takes longest, and can't be planned.*
2. **Set the clocks.** Find one flash or event in all films. Check the film speed against a clock in the picture or against
   the radar (`andover/rad.py`). Stop here if the speed can't be shown: sizes would be a guess.
3. **Each camera's place, direction and lens** from its known things (`andover/cal.py`, `cal2.py`; the lists of points at
   the top are Andover's). It must miss by no more than a few pixels. Wide lenses bend lines: `cal.py` handles that, the solver doesn't,
   so straighten those points first.
4. **Read the edges** by hand: left and right at some 12 heights, at 6 moments the films share, plus the cloud base
   (the lists in `andover/along.py` and `meas.py` show how). Two people, or twice, to see the reading error.
5. **Solve** with `solve(cams, o, guess)` in `made_up_tornado.py`. **To write first:** a small reader that turns the marked points
   into its input. Per camera, with metres east and north of a rough foot from radar or survey:
   - `known`, `sig`: yaw, pitch, roll (radians), log(focal length / 1500 px), x, y, z, clock (s), and how unsure each is
   - `L`, `Lpx`: the known things in metres (x, y, z), and in pixels from the picture's middle, right and down, for a
     1920 px wide picture
   - `obs`, one per moment in `FRAMES`: (time, rows, left, right, row of the cloud base); 12 rows, not-a-number where unseen
   - `o` is `BASE` with the real errors put in; for a surveyed line also `path` and `path_line`, as in `trial`

   Try the reader on a made-up tornado before the real one.
6. **Check before believing.** Leave one camera out and solve again; leave out one known thing at a time; compare with the survey's
   line and width and the radar's rotation. If they disagree by more than the stated error, say so.
7. **Pictures.** `model(g, 0.0)` gives axis, radius and heights: write height, radius, axis east, axis north from the foot into
   `shape.txt`, then follow [film](film/README.md). Its list says what to change; also the cloud's height
   (`DECK` and the limits next to it), if it isn't about 1,100 m. One test picture from the ground and one from the air first, then a second of motion.

## How long it takes the computer (4 cores, no graphics card)

| | |
|---|---|
| Solving | About half a second for five phones; repeat 100 times for honest ranges |
| `two_sides.py`, `run_made_up.py` | 1 minute, 9 minutes |
| One test picture, 1440x810 | 6 to 14 s |
| The 18 s film (540 pictures) | 1 hour 40 minutes, then 3 minutes to cut |

Marking points and edges by hand is the real work. It hasn't been timed.

## What stays uncertain

- **Real films do worse than made-up ones.** Hills, lens bending, a wrongly marked edge and several vortices weren't tested.
- **The stated error is too small with two cameras:** the place is within twice the stated error in 86 % of scenes at 90°,
  72 % at 30°, instead of about 95 %. Widen it.
- **The shape is a round, bent tube.** Two cameras can't show that it's oval, nor what's hidden behind dust or trees.
- **Only the visible funnel** is measured, not the wind.
- Cloud, dust, light and spin in the pictures are drawn in. The label "Computer picture. Measured: … Drawn in: …" stays on every one.

**Fewer than two cameras?** Then only the Andover way is left: one still camera, the surveyed track and a proven film speed.
It gives a rough size and nothing about depth.
