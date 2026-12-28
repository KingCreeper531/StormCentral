#!/bin/sh
# make.sh photo.json [look|film]   look: five places round the tornado, about 2 minutes; film: 17 seconds, about 2 hours on 4 cores
set -e; J=$1; PY=${PY:-python3}
for p in one dome; do [ $p -nt $p.cpp ] || g++ -O3 -march=native -ffast-math -fopenmp -o $p $p.cpp; done
$PY shape.py $J; set -- $($PY -c "import json,sys; s=json.load(open('$J')); print(*s['sun'], s['rain'])") "${2:-look}"
./dome dome.f32 $1 $2 $3; $PY sky.py $J; mkdir -p r; rm -f r/*.raw
if [ "$4" = film ]; then $PY path.py $J 408 17 | ./one shape.txt sky.f32 1280 720 2 > film.log; $PY cut.py $J film film.mp4
else $PY path.py $J 408 17 90 | ./one shape.txt sky.f32 1280 720 1 > look.log; fi
$PY cut.py $J beside beside.jpg
