#!/bin/bash
cd "$(dirname "$0")"; while pgrep -f "out/rot.mjs" > /dev/null; do sleep 3; done
nice -n 19 node out/rot2.mjs 25031922,26051822,25033101,26040223,25091421,26060618,26061420,25060612 > ../tmp/rot2.log 2>&1
