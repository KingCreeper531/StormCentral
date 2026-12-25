#!/bin/bash
# Builds the trial page and serves it: npm ci, then: bash trial-3d/rotation/page.sh data   -> http://127.0.0.1:3291/rotation.html?id=...
# "data" also makes the replays' data (needs the network). Without it only the page is built. "noserve" doesn't serve.
set -e; O=out-3d; S=$O/site; mkdir -p $S; B="npx esbuild --bundle --format=esm --log-level=warning"
if [ "$1" = data ]; then $B trial-3d/rotation/data.ts --platform=node --target=node22 --outfile=$O/rotation-data.mjs; while IFS='|' read -r n id name tz; do node $O/rotation-data.mjs "$n" "$id" "$name" "$tz" $S --houses; done < trial-3d/rotation/replays.txt; fi
$B trial-3d/rotation/page.ts --minify --outfile=$S/rotation.js '--define:process.env.NEXT_PUBLIC_OWN_MAP_URL=""' '--define:process.env.NEXT_PUBLIC_OWN_MAP=""' '--define:process.env.NEXT_PUBLIC_CARTO_KEY=""' '--define:process.env.NODE_ENV="production"' --target=es2022
cp trial-3d/rotation/page.html $S/rotation.html; cp node_modules/maplibre-gl/dist/maplibre-gl.css $S/; cp -r public/vendor public/fonts $S/
[ "$1" = noserve ] || [ "$2" = noserve ] || python3 trial-3d/rotation/serve.py
