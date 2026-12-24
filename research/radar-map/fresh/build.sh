#!/bin/bash
cd "$(dirname "$0")/ts"; $REPO/node_modules/.bin/esbuild $1.ts --bundle --platform=node --format=esm --alias:@=$PWD/../../../app/src --outfile=../out/$1.mjs --log-level=warning
