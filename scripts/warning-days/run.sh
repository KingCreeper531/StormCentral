#!/bin/bash
# run.sh <day> <from> <to> <every nth warning>: one day through the app, on four cores, and the comparison. Texts come from get.sh.
set -e; D=$1; O=out-days; H=scripts/warning-days
python3 $H/reader.py $O/iem $D $O/$D-truth.json; python3 $H/places.py $O/$D-truth.json $4 $O/$D-places.json
npx esbuild $H/replay.ts --bundle --platform=node --format=esm --tsconfig=tsconfig.json --outfile=$O/replay.mjs --log-level=error
for i in 0 1 2 3; do node $O/replay.mjs $O/iem $D $O/$D-places.json $2 $3 $O/$D-app-$i.json $i 4 & done; wait
python3 $H/compare.py $O/$D-truth.json $O/$D-places.json $2 $3 $O/$D-app-?.json
