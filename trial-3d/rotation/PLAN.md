# Live use: a plan. Nothing here is switched on.

**Nothing of this goes into the app, not even behind a switch or marked as an experiment, until both are true:** the tornado AI has passed its exam on the sealed days, and the owner has said yes to this feature itself. Until then it stays on its branch and its own page.

**What it depends on: the tornado AI's strong flag** (version 1, level 0.25, frozen in 78cd3b3c on tornado-ai-2; exam not taken yet).
- A track would start at a flag and follow the column nearest to it. Rotation alone can't start one: there are far too many, and strength doesn't tell which matter (RESULT.md).
- **How often such a flag is wrong:** 69 of 100 on 420 open days (range 65 to 73), on 140 calmer days 82 (76 to 86). It finds 27 of 100 tornadoes. About 3 flags a day.
- So about 7 of 10 tracks would follow a storm without a tornado near, and 7 of 10 tornadoes would have none. The exam's own numbers replace these.
- Starting inside a Tornado Warning as well would reach more tornadoes (44 of 100). That is a second choice for the owner, with its own count.
- Never counted: a flag together with the tracker, so also not how often it starts at the wrong column.

**Where it runs: on our server, once for everybody.**
- The phone would need 1.9 MB every 2 minutes for the lowest tilt alone, about 55 MB an hour, and 16 MB a volume for the whole column, about 200 MB an hour. That's too much. The work itself would be fine for it: 2.5 to 4.2 seconds a scan when slowed down.
- The server reads the live pieces (`unidata-nexrad-level2-chunks`, free) of radars within 90 miles of a flag, and writes one small file for each: columns, track, motion, time of the look. A few KB, kept by Cloudflare for 15 seconds.
- The phone draws it, works out the place for now, cuts the area and picks the words. So an old file calls itself old, also when the server stops.

**What it costs (estimates from this machine, not measured on the server)**
- About 5 seconds of one core for each volume, every 4 to 5 minutes: 2 of 100 of a core for each radar. Ten radars at once: about a fifth of a core. A big outbreak with 30: over half a core.
- Memory: a volume is up to 90 MB unpacked. One at a time, tilt by tilt, under 400 MB. **With the web app and the radar map on 3.7 GB this has to be tried first.** It needs a limit of its own and has to stop while the app is built.
- Traffic into the server: about 200 MB an hour for each radar. New paid things: none.
- A limit on radars at once, the highest chance first. A radar left out says "not followed", never "nothing found".

**Order**
1. **The AI's exam and the owner's yes.** Nothing below starts before.
2. **A hidden run,** nothing shown: does it keep up, how old are the files really, how much memory. It must not use the days the tornado AI's unseen block needs, or its keeper agrees first.
3. **One more count on new cases:** the final radii, tracks started by the AI's flags, tornadoes under 8 minutes.
4. **People read the page:** does anybody take the edge of the area for safety? If so, no area.
5. Then the owner decides again. The place for it on the 3D map is prepared on buildings-3d (SLOTS in `src/lib/map/dress.ts`).

**Still unproven**
- Anything live. The delays are taken over from another measurement.
- Which of several columns belongs to the tornado: here the survey told us where to begin, a flag would be less sure.
- The area at 15 minutes far from the radar: 86 of 100, and the range goes down to 64.
- The debris sign: failed. It needs another rule and new cases, or stays out.
- That a warning's "observed" is about this rotation. It holds for the warned area, not for one column in it.
