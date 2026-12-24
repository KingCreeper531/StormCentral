#!/bin/sh
# One run: fetch, cut, score, save the scores (not the pictures), show all runs together. REPO is a checkout with node_modules.
set -e; cd "$(dirname "$0")"; REPO=${REPO:-/home/user/StormCentral}; rm -rf data; mkdir -p work
python3 fetch.py; python3 cases.py
"$REPO"/node_modules/.bin/esbuild score.ts --bundle --platform=node --format=esm --outfile=work/score.mjs --log-level=error
node work/score.mjs canada; cp work/score-canada.json results/$(ls data/eccc | head -1 | cut -c1-8)-$(ls data/eccc | head -1 | cut -c9-12).json; python3 pool.py
