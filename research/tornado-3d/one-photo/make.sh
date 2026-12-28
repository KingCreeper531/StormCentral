#!/bin/sh
# make.sh photo.json [look|turn|film]   look: five places round the tornado, 2 to 3 minutes; turn: 72 stills in one page to turn by hand, about 20 minutes; film: 17 seconds, about 2 hours on 4 cores
set -e; J=$1; PY=${PY:-python3}
for p in one dome; do [ $p -nt $p.cpp ] || g++ -O3 -march=native -ffast-math -fopenmp -o $p $p.cpp; done
$PY shape.py $J; set -- $($PY -c "import json,sys; s=json.load(open('$J')); print(*s['sun'], s['rain'])") "${2:-look}"
./dome dome.f32 $1 $2 $3; $PY sky.py $J; $PY fields.py $J; mkdir -p r; rm -f r/*.raw
if [ "$4" = film ]; then $PY path.py $J 408 17 | ./one shape.txt sky.f32 1280 720 2 > film.log; $PY cut.py $J film ${J%.json}-film.mp4
elif [ "$4" = turn ]; then $PY path.py $J 72 0 | ./one shape.txt sky.f32 1280 720 2 > turn.log; $PY cut.py $J turn ${J%.json}-turn.html
else $PY path.py $J 408 17 90 | ./one shape.txt sky.f32 1280 720 1 > look.log; fi
$PY cut.py $J beside ${J%.json}-beside.jpg
