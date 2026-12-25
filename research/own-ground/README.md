# Our own finer ground for the 3D map: is it worth it?

Measured on December 25, 2026. Nothing is built or stored.

**Advice: build it for the whole US down to zoom 13, for about 40 cents a month. The better look close in is one reason. The other is data: it takes about a third of what the map's ground takes today, at the zooms people use with a storm.** 1 m lidar: leave it.

## What we have is better than we thought
The free squares already hold USGS's 10 m heights from zoom 11 on. The app stops asking at zoom 12, about 30 m a dot. Asking the same source closer looks almost the same as heights made anew from USGS's files (3 % of the dots differ visibly, in the Rockies). So the look needs no storage. That part costs no money and could come alone, only for somebody who has 3D on and isn't on data saver or a slow line; it costs them more data. But those files are big, and closer in there are more of them: in 3D at zoom 12.5 a phone would load 6 to 9 MB instead of 1.4 to 2.1. That's why the free way alone is out.

## 1. What people see (pictures 1 to 4)
| Zoom | Difference to today |
|---|---|
| up to 11 (storms, counties) | none |
| 12 to 13 | hills get their real shape: ridges, gullies, cut banks. Clear in the Rockies, at La Crosse and in Pittsburgh |
| 14 and closer | clearest, but the La Crosse picture in 3D has zoom 14 heights in front; with zoom 13 ones it would be a little softer (not pictured) |
| flat Kansas | none at any zoom |

1 m lidar adds fine lines on slopes from zoom 13 on and nothing in the streets. Shading and 3D are off unless somebody switches them on, so only they see any of this.

## 2. The smallest form
Average for one square of the lower 48, in KB:
| | zoom 11 | zoom 12 | zoom 13 |
|---|---|---|---|
| today's PNG | 119 | 109 | 94 |
| WebP, nothing rounded | 90 | 80 | 67 |
| WebP, rounded to 0.5 m | 36 | 28 | 19 |
| WebP, rounded to 0.25 m | 44 | 35 | 26 |

- Rounding: 1 m up to zoom 10, 0.5 m at 11 and 12, 0.25 m at 13. Against today's picture no dot differs visibly (checked in the Rockies, the Smokies and Kansas).
- Squares of 256 or 512: the same (1 % apart). 256 stays.
- Leaving out squares that the coarser one describes within 1 m (99 of 100 dots): 35 % of zoom 13 and 73 % of zoom 14 go. They're the small ones, so it saves about a fifth of zoom 13's bytes.

## 3. Size and price
Lower 48, Alaska, Hawaii and Puerto Rico, from samples of 12 to 60 squares for each zoom and region (so give or take 15 %):
| Down to | GB | a month now | from March 15, 2027 |
|---|---|---|---|
| zoom 12, as today | 8 | $0.11 | $0.14 |
| **zoom 13, flat squares left out** | **25** | **$0.37** | **$0.46** |
| zoom 14, flat squares left out | 51 | $0.77 | $0.95 |

- With world and US map (89 GB) and Cloudflare's 10 free GB: about $1.55 a month, from March 15 about $1.90. Far below $10.
- Packed into one file for each zoom 10 square: about 15,300 files, so as many writes; a million are free each month.
- Building: 1.2 million squares, 52 ms each on one core. On ten of GitHub's free machines about half an hour of computing, plus loading about 100 GB from AWS (not tried).

## 4. Data on a phone (one screen, 412 x 620, in KB)
| | today | ours |
|---|---|---|
| Rockies, zoom 11 | 1,567 | 487 |
| Rockies in 3D, zoom 10.5 | 9,341 | 3,386 |
| Kansas in 3D, zoom 10.5 | 7,179 | 1,913 |
| Rockies in 3D, zoom 12.5, finer | 2,095 | 1,727 |
| Rockies, zoom 13, finer | 257 | 151 |

That holds if the map takes its ground one step coarser past zoom 12 than it does now; with today's step it would be more than today close in. With data saver or a slow line the map takes one step less everywhere, as today: 1,755 instead of 3,668 KB in 3D at zoom 10.5.

## 5. What lies on the ground
By reading, not tried: roads and radar are painted on whatever ground there is and move with it. Buildings stand on it too (MapLibre gives each one height at its middle), so on a steep slope they can stick out a little or sink in, as today. The heights themselves move little: in 4 of 5 squares, 99 of 100 dots by less than 3 m. The storm in 3D wasn't looked at.

## 6. A slow phone
Unpacking and cleaning takes the same for WebP and PNG: about 10 ms a square on a processor slowed down six times. At storm zooms the number of squares is the same. In 3D at zoom 12.5 there are about 20 more, so 0.2 s more work, spread out. The drawing itself was not measured on a real phone.

## If it's built
Ours first, the free squares as the way back, as the own map does it (src/lib/own-map/tiles.ts), in src/components/map/elevation-protocol.ts. Outside the US everything stays as it is. The heights come from the free squares themselves, so the source line on the map stays. They don't change, so it's built once, not every month.
