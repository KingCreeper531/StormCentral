# Calculates the pictures that are still missing: run.sh W H sun-direction sun-height
${PY:-python3} shots.py r | while read f rest; do [ -s "$f" ] || echo "$f $rest"; done | ./film data shape.txt $3 $4 $1 $2
