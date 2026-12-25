# Builds the trial page of past tornadoes and serves it: npm ci, then: bash trial-3d/past.sh [data]   -> http://127.0.0.1:3290/past.html?id=moore-2013
set -e; O=out-3d; S=$O/site; mkdir -p $S $O/pics; B="npx esbuild --bundle --format=esm --log-level=warning"
if [ "$1" = data ]; then $B trial-3d/past-data.ts --platform=node --outfile=$O/past-data.mjs; for t in moore-2013 andover-2022; do node $O/past-data.mjs $t --houses; done; fi
$B trial-3d/past-page.ts --outfile=$S/past.js '--define:process.env.NEXT_PUBLIC_OWN_MAP_URL=""' '--define:process.env.NEXT_PUBLIC_OWN_MAP=""' '--define:process.env.NEXT_PUBLIC_CARTO_KEY=""' '--define:process.env.NODE_ENV="production"' --target=es2022
cp trial-3d/past.html $S/; cp node_modules/maplibre-gl/dist/maplibre-gl.css $S/; cp -r public/vendor public/fonts $S/; [ "$1" = noserve ] || python3 trial-3d/serve.py
