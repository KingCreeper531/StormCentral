#!/bin/bash
# Thousands of made-up nights, this version beside the live one. First: mkdir -p tools/stay-sim/live && git archive af17bb118 src/lib | tar -x -C tools/stay-sim/live
# then: node tools/stay-sim/rule/build.mjs cap.ts (and cases.ts, jp.ts, times.ts, perf.ts); needs node_modules.
D=tools/stay-sim/rule; mkdir -p $D/res
(for k in is fi; do SHOW=1 node $D/out/cap.mjs $k 1000 1200 > $D/res/$k.json 2> $D/res/$k.txt; done) &
(for k in ec cm de; do SHOW=1 node $D/out/cap.mjs $k 1000 800 > $D/res/$k.json 2> $D/res/$k.txt; done) &
wait; echo done
