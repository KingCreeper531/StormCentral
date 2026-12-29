i=0; for x in "$@"; do (sleep $((i*9)); timeout ${T:-560} bash run.sh $x > "o-${x// /-}.out" 2>&1; echo done >> "o-${x// /-}.out") & i=$((i+1)); done; wait
