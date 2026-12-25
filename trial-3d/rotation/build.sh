#!/bin/sh
# Bundles one of the trial's programs for node: build.sh <in.ts> <out.mjs>
npx esbuild "$1" --bundle --platform=node --format=esm --target=node22 --outfile="$2" --log-level=error --tsconfig=tsconfig.json
