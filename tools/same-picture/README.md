# Same picture?

Opens the radar page in many views with recorded answers and a fixed clock, before and after a change, and says how much of each picture differs. Nothing is asked of any server a second time, so a difference comes from the change and not from the weather.

```sh
npx next build                                             # in both checkouts: before and after the change
cd tools/same-picture
node shots.mjs <before checkout> /tmp/out/before record    # one time, with a connection: writes /tmp/out/rec
node shots.mjs <after checkout> /tmp/out/after replay
node compare.mjs /tmp/out/before /tmp/out/after
```

- A fourth argument picks views by name, separated by commas: `… replay moore3d,okc3d`. The views are in `views.mjs`; a new one has to be recorded first. For views of your own set `VIEWS=/path/of/a/file.mjs` with the same shape. `style` is the map style as the app saves it, `radar` its radar settings.
- `REC` is the folder of the recorded answers (default: `rec` beside the pictures). It stays out of git: it holds hundreds of megabytes and other people's pictures. The first recording's time is in `rec/now`, and every page believes it is that time.
- `N`: pages at one time (default 3; more than the machine has cores gives pages that never come to rest). `SCALE=2` for pictures somebody will look at. `PORT` when two run side by side; a port that is taken stops the run.
- `STEPS=/path/of/a/file.mjs`: does something on the page before the picture is taken, `export default async (page, name, out) => {}`. The map is `__m` in the page. `frame-time.mjs` here is one: how long a picture takes while the map turns, with the processor slowed 4 times. Run it with `N=1`.
- Playwright with its Chromium has to be installed on the machine (`npm install -g playwright`); it is not one of the app's packages.
- `NOT CALM` behind a view: tiles were still coming, or the map draws without end. Look at it before comparing.

What it can't say: how a real phone draws (the graphics chip is played by the processor here), and anything about places or answers that weren't recorded. Names on the map may move by a pixel or appear in another order without anything being wrong: up to about 1 % of a picture.
