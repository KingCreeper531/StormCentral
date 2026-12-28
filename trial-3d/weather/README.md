# Trial: sun, night and weather on the 3D map

A page of its own, nothing in the app changes. It stands on the trial of the 3D buildings (`trial-3d/page3d.ts`).

- `sunlight.ts`: light, sky, the ground's tint, shadows and windows for a place and a minute
- `prisms.ts` (in `prisms.worker.ts`): a tile's buildings as walls and roofs, from the same tile the map draws
- `layers.ts`: shadows and tint (under the buildings), lit windows (on the walls)
- `radar-cut.ts`, `drops.ts`: rain and snow from a square of NOAA's radar grid, on a canvas of its own
- `allowed.ts`: who gets how much: less motion, data saver, low battery, small or slow devices; it listens for changes
- `cut-radar.ts`, `check-kind.ts`, `contrast.ts`, `frames.js`, `shot.js`, `build.sh`: data, checks, measurements, pictures

## What became of it (28 December 2026)

- **Shadows** are in the app (`src/lib/map/city-shadows.ts`), on the light map.
- **The sun's side** and **lit windows** were there already, as parts of the 3D buildings.
- **The tint of sky and ground** stays out: in twilight it makes a red warning line weaker (2.0 : 1 on the light map, without it 2.8).
- **Falling rain and snow stay out. Please don't start them a third time**, for two reasons, tried in the app itself with the snow over Buffalo of November 18, 2022:
  1. Close in, the radar's colors lie over the whole city wherever something falls. Under them a flake can't be seen (they cover 85 %), but for the gaps where the radar shows nothing, and there it would be false. Over them it lies on the radar's colors and on the names, and nothing may.
  2. To lie under the colors the map itself has to draw them, and then it's drawn all the time: 69 pictures in 6 seconds at rest instead of none (phone size, processor slowed 4x, no graphics chip). A canvas of its own over the map costs little (1.5 ms a picture, see below), but lies over everything.

  Rain or snow wasn't the hurdle: NOAA's file of it (`PrecipFlag`, 165 to 225 KB) can be read in the browser.

## Where things sit

In the page: the ground, shadows and tint, the buildings, the windows, the names. Agreed for the app: the ground, shadows and tint (under `slot-base`), radar, the buildings (layer `buildings-3d`, source `houses`, source layer `buildings`), the windows, a storm, warnings, drops, names. Its tiles have `h` and `m` in meters, and `p` = 1 for a building that is drawn by its parts. The guess where no height is known will come from one shared place.

## Measured (25 December 2026)

**Sun.** Height at noon within 0.2° of what latitude and season give (Chicago in winter and summer, Norman, Miami). Sunrise and sunset in Chicago on December 21 within 2 minutes of timeanddate.com.

**Time for a picture of the turning map**, phone-sized (390 x 844, 1.5 dots a pixel), processor slowed 4x, Chicago with 4,728 buildings in view. Drawn by software, without a graphics chip: only the differences count, not the times. Middle (10 to 90 % of 30):

| | our and MapLibre's code | until it's drawn |
|---|---|---|
| flat map, no buildings | 14 ms | 63 (56 to 166) ms |
| 3D buildings as in the trial | 16 ms | 104 (86 to 136) ms |
| shadows, only when the map rests | 16 ms | 93 (75 to 156) ms |
| windows, only when the map rests | 16 ms | 106 (84 to 119) ms |
| shadows also while it moves | 18 ms | 134 (113 to 163) ms |
| windows also while it moves | 18 ms | 151 (120 to 180) ms |

Drops: 1.5 ms a picture (up to 2.1), 30 a second, with about 100 on the screen. They don't make the map draw again. So shadows and windows go when the map moves and come back within 0.4 seconds when it rests (`still=0` in the address shows them anyway).

**Rain or snow** (`check-kind.ts`). Ten moments from January to March and November to December 2026, other days than the limits come from: 790 airports that reported snow, 740 with rain, 11,914 with nothing. "Seen" is with the right kind.

| | snow seen | rain seen | snow shown as rain, rain as snow | shown where the airport reports nothing |
|---|---|---|---|---|
| NOAA's files of kind and rate | 358 (45 %) | 421 (57 %) | 2, 25 | 197 (1.7 %) |
| the radar picture and the temperature, 20 dBZ for both | 93 (12 %) | 206 (28 %) | 0, 6 | 53 (0.4 %) |
| the same, snow from 5 dBZ on (`fallingFrom`) | 430 (54 %) | 206 (28 %) | 0, 15 | 189 (1.6 %) |
| the same, rain from 10 dBZ on as well | 430 (54 %) | 409 (55 %) | 1, 15 | 491 (4.1 %) |

The third is the choice: no more false drops than with NOAA's files, and rain begins where the app's "Rain now" does. It leaves out half of the light rain. The temperature is the airport's own here; the app's, from a forecast or a station further off, will be wrong more often, and that isn't measured.

The two limits on these days, where NOAA's map says "cool rain": up to 0.5 °C 31 snow and 6 rain, from 2.5 °C on 81 rain and no snow, between them 34 and 46. The upper one holds, the lower one is right about five times in six there.

The page still shows squares of NOAA's own two files (`cut-radar.ts`), because its moments are past ones.

**Contrast** (`contrast.ts`, calculated, every 10 minutes of a winter and a summer day). Radar's colors shift by at most 1.9 on the dark map and 6.9 on the light one; neighbors in the legend stay 8.4 and 8.6 apart (without the light 8.4 and 8.8). A red warning line would fall to 2.0 : 1 on the light map in twilight (without the light 2.8). So while a warning is on the map the ground stays as it always is, and no window is lit.

## Not done

- No real phone or graphics chip has drawn this yet.
- Shadows fall on the ground only, not on other buildings. Hills aren't considered. A tower outside the loaded tiles throws none.
- On an aerial photo the photo's own shadows are there too, from another hour.
- Clouds: the page takes a number; under rain and snow from the radar it counts as closed.
- For the app: one short line over the map, and the same said in a sentence for screen readers. If 3D can't be had, the flat map stays.
