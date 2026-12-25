# Live use: a plan. Nothing here is switched on.

**What people would see:** the column, its track and the area ahead on the 3D map, only for rotation inside a Tornado Warning. Outside warnings there are far too many, and strength doesn't tell which matter (RESULT.md).

**Where it runs: on our server, once for everybody.**
- The phone would need 1.9 MB every 2 minutes for the lowest tilt alone, about 55 MB an hour, and 16 MB a volume for the whole column, about 200 MB an hour. That's too much. The work itself would be fine for it: 2.5 to 4.2 seconds a scan when slowed down.
- The server reads the live pieces (`unidata-nexrad-level2-chunks`, free) of radars with a Tornado Warning within 90 miles, and writes one small file for each: columns, track, motion, time of the look. A few KB, kept by Cloudflare for 15 seconds.
- The phone draws it, works out the place for now, cuts the area and picks the words. So an old file calls itself old, also when the server stops.

**What it costs (estimates from this machine, not measured on the server)**
- About 5 seconds of one core for each volume, every 4 to 5 minutes: 2 of 100 of a core for each radar. Ten radars at once: about a fifth of a core. A big outbreak with 30: over half a core.
- Memory: a volume is up to 90 MB unpacked. One at a time, tilt by tilt, under 400 MB. **With the web app and the radar map on 3.7 GB this has to be tried first.** It needs a limit of its own and has to stop while the app is built.
- Traffic into the server: about 200 MB an hour for each radar. New paid things: none.
- A limit on radars at once, those with a warning that says observed first. A radar left out says "not followed", never "nothing found".

**Order**
1. **A hidden run,** nothing shown: does it keep up, how old are the files really, how much memory. It must not use the days the tornado AI's unseen block needs, or its keeper agrees first.
2. **One more count on new cases:** the final radii, storms chosen as the live page would choose them, tornadoes under 8 minutes.
3. **People read the page:** does anybody take the edge of the area for safety? If so, no area.
4. Then, if all three hold, behind a switch that is off.

**Still unproven**
- Anything live. The delays are taken over from another measurement.
- Which of several columns belongs to the tornado: here the survey told us where to begin.
- The area at 15 minutes far from the radar: 86 of 100, and the range goes down to 64.
- The debris sign: failed. It needs another rule and new cases, or stays out.
- That a warning's "observed" is about this rotation. It holds for the warned area, not for one column in it.
