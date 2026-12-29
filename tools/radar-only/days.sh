#!/bin/bash
# The frozen package on any days, from the raw files to the lists. No outcome is read.   bash days.sh <days.txt> <work folder> [processes]
# Starts again where it stopped: days that are read aren't read twice. Each step can also run on its own (README.md).
set -e
H=$(cd "$(dirname "$0")" && pwd); L=$(realpath "$1"); W=$2; N=${3:-4}; P="python3 -W ignore"
export OMP_NUM_THREADS=1 NUMBA_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
$P "$H/frozen.py" sums check
mkdir -p "$W/first"; cp "$H"/frozen/first-fold?.txt "$H/frozen/first.json" "$W/first/"; cd "$W"
$P "$H/get_lists.py" lists "$L"
$P "$H/rows.py" lists rows "$L" "$N"
if [ -n "$TEACH_CHANCES" ]; then mkdir -p first/chances; for d in $(cat "$L"); do cp "$TEACH_CHANCES/$d.npy" first/chances/; done; fi   # days of `teach`: left-out chances
$P "$H/frozen.py" chances rows first "$L"
$P "$H/read.py" rows first "$H/frozen/decode-one.cjs" looks "$L" "$N" all
$P "$H/second_rows.py" rows first looks "$L" second-rows
$P "$H/frozen.py" second rows second-rows "$H/frozen" "$L" second
$P "$H/nets.py" rows first looks "$H/frozen/scale.json" "$L" nets.parquet
$P "$H/slim.py" looks "$L" slim
$P "$H/ideas.py" rows first lists slim.parquet nets.parquet "$L" ideas
$P "$H/frozen.py" lists rows second ideas "$L" out
