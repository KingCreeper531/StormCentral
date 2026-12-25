#!/bin/sh
# From the repository's folder: the trial page into out-3d/site. Before it: photo3d.ts (city tiles), scripts/own-map (--out out-3d/map) and cut-radar.ts.
set -e
S=out-3d/site
mkdir -p $S/vendor $S/fonts
cp node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs $S/vendor/
for f in node_modules/maplibre-gl/dist/maplibre-gl-shared.mjs; do [ -f $f ] && cp $f $S/vendor/; done
cp node_modules/maplibre-gl/dist/maplibre-gl.css $S/
cp -r public/fonts/map $S/fonts/
npx esbuild trial-3d/weather/prisms.worker.ts --bundle --format=esm --minify --alias:@=./src --outfile=$S/prisms.worker.js --log-level=warning
npx esbuild trial-3d/weather/page.ts --bundle --format=esm --minify --alias:@=./src --outfile=$S/page.js --define:process.env.NEXT_PUBLIC_OWN_MAP_URL='"http://127.0.0.1:8790"' --define:process.env.NEXT_PUBLIC_OWN_MAP='"on"' --define:process.env.NEXT_PUBLIC_CARTO_KEY='""' --log-level=warning
printf '<!doctype html><meta charset=utf-8><title>loading</title><link rel=stylesheet href=/maplibre-gl.css><style>html,body,#map{margin:0;height:100%%}</style><div id=map></div><script type=module src=/page.js></script>' > $S/index.html
