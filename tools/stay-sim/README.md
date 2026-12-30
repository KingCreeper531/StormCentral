# Simulators for the lists of warnings abroad

- `rule/`: a made-up service with a history of messages, read by this version and the live one side by side. How to start: `rule/all.sh`.
- `timing/sim.test.ts`: the real keep.ts, gather.ts, stay.ts and kept-lists.ts with fake time and all sources. Copy it to `src/lib/server/world/` and run it with vitest.
- `timing/mock.mjs`, `watch.cjs`, `poll.mjs`: a made-up service on localhost, and a look at the running app on port 3397.

Not for main.
