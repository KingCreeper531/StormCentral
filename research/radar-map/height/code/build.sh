#!/bin/bash
# build.sh <name>...   bundles ts/<name>.ts against our copy of the app's code (../app)
cd "$(dirname "$0")/ts"; for n in "$@"; do $REPO/node_modules/.bin/esbuild $n.ts --bundle --platform=node --format=esm --alias:@=$PWD/../../app/src --outfile=../out/$n.mjs --log-level=warning; done
