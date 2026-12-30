# The whole way: keep.ts, reader.ts, gather.ts and load() together

Made-up services answer real `Response`s (also 503 and 429 with `Retry-After`), the clock is made up, the disk is in memory. `live` is `src/lib` of the version to compare with, in `tools/stay-sim/live/src/lib`; `new` is this one's `src/lib`.

    node tools/stay-sim/whole/build.mjs direct.ts direct2.ts more.ts scenes.ts two.ts updown.ts steps.ts
    node tools/stay-sim/whole/out/direct-new.mjs   # and -live

`build.mjs` expects this folder beside `src` and `tools` (as `mine/` in the folder it was written in): set `B` in it if it lies elsewhere. `judge.ts` counts: in effect and not shown, "whole" though something is missing, later than live.

Not for main.
