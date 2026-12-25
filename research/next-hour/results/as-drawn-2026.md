# Inside the lines as the app draws them, on the proof days of 2026

The map's lines are simpler than the forecast (`src/lib/next-hour/edges.ts`), so they're counted on their own (`drawn.py`, `drawn.ts`): three sizes of a phone's map over the mainland, 3 starts a day (hours 1, 10, 19 and 4, 13, 22 in turn), 33 days, every 2-minute scan, at places where it wasn't there yet. "Inside a line" has the circles of small storms in it. The numbers have no ranges.

- rain, view 2 x 3 degrees: inside a line 66 % of 64556; came inside the dots 59 %, inside the dashes 92 %
- rain, view 5 x 7 degrees: inside a line 61 % of 72970; came inside the dots 61 %, inside the dashes 92 %
- rain, view 14 x 17.5 degrees: inside a line 44 % of 76550; came inside the dots 63 %, inside the dashes 91 %
- storms, view 2 x 3 degrees: inside a line 39 % of 12048, strong ones (45 dBZ) 63 % of 1760; came inside the dots 59 %, inside the circles 40 % (only 198 places), inside the dashes 87 %
- storms, view 5 x 7 degrees: inside a line 40 % of 13251, strong ones (45 dBZ) 62 % of 1871; came inside the dots 60 %, inside the circles 27 % (2386 places), inside the dashes 87 %
- storms, view 14 x 17.5 degrees: not drawn, the app says to zoom in

What was tried and dropped, because fewer storms came inside than the key promises: 9 pixels of room around every storm (40 % inside the dashes at 5 x 7 degrees, on 3 days), and circles of 20 pixels (39 % inside dots and circles at 5 x 7 degrees).

A circle is wider than the storm it stands for: that's why fewer come inside it, and why its key says "maybe" and not "likely".

## Beside Canada's own radar map

One minute (2026-12-25 04:30 UTC) at 15 towns from Windsor to Quebec City, this grid against Environment Canada's RADAR_1KM_RRAI: on the same side of 20 dBZ (0.65 mm/h) in all 15. In Montreal, Saint-Jérôme and Quebec City theirs had 3.6 to 5.2 mm/h, the echo here comes to 1.1 with the usual formula (Z = 200 R^1.6). In winter rain under a melting layer that formula can run low or high; only gauges can tell. It doesn't change whether it rains.
