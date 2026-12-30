# Simulators for the lists of warnings abroad

- `rule/`: a made-up service with a history of messages, read by this version and the live one side by side. How to start: `rule/all.sh`.
- `timing/sim.test.ts`: the real keep.ts, gather.ts, stay.ts and kept-lists.ts with fake time and all sources. Copy it to `src/lib/server/world/` and run it with vitest.
- the same with `STORM=12:20:page` (files, seconds between them, `page` or `503`; `HOURS`): a storm's start, new files that are ready one after the other. Its lines are in `$SIM_OUT/storm.txt`.
- the same with `LIST503=3` (of ten): lists that answer 503 now and then, as the real loader rejects them (`Refused`).
- `timing/mock.mjs`, `watch.cjs`, `poll.mjs`: a made-up service on localhost, and a look at the running app on port 3397.

- `rule/undone.ts`: identifiers that come a second time, cancellations that are taken back, outages before empty lists. `node tools/stay-sim/rule/build.mjs undone.ts`, then `node tools/stay-sim/rule/out/undone.mjs no 1 250` (or `fi`, `is`, `ec`; from which seed, how many nights). `LOST` and `FALSE WHOLE` should be 0 or few; with `ID=<message> AT=<from>-<to minutes>` and one night it tells what happened to one message.

Since 6f5ee91f4 of warnings-abroad-stay the zips need the right sum (crc32) in their table, and the disk in memory knows `writeFileSync` and `renameSync`. `rule/app.ts` still has the schedule of bcf609ebb: its times aren't the real ones, those are in `timing/`.

Not for main.
