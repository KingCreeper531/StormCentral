#!/bin/bash
cd "$(dirname "$0")/.."; export OMP_NUM_THREADS=1; P=../height/venv/bin/python; M=$PWD/maps
{ $P code/own.py stick-proof practice line "exam_version=$M/A+est/{frame}.npz" "to_build=$M/B+est/{frame}.npz" "no_estimate=$M/B/{frame}.npz" "no_forecast=$M/C/{frame}.npz"
for t in one bucket; do $P code/own.py stick-proof practice $t "to_build=$M/B+est/{frame}.npz"; done
for c in 10 15 20 30; do CUT=$c $P code/own.py stick-proof practice line "to_build=$M/B+est/{frame}.npz" "evened_2km=$M/B+est/{frame}.npz~4"; done
$P code/disagree.py stick-proof practice "$M/B+est/{frame}.npz"; $P code/strength.py stick-proof practice "$M/B/{frame}.npz"; } > data/final.txt 2>&1
cd ../stick-proof/code; for r in hsr base; do python3 stick.py score noaa:$r "$M/B+est/{frame}.npz" --by distance,terrain,weather,edge,coast,kind,case > ../results/new_$r.txt 2>&1; done
cd ../../proof/code; python3 miss.py > ../data/miss.txt 2>&1; echo FINALDONE
