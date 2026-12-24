#!/bin/sh
# Opens the closed weeks. To be run once, after the final rules are pushed and somebody fresh has read them.
set -e
seq 2009 2026 | xargs -P4 -n1 python3 prep.py closed
seq 2009 2026 | xargs -P4 -n1 python3 tracks.py closed
for m in any fake real; do python3 crossings.py closed $m; done
python3 towns.py closed blind > /dev/null
python3 result.py closed; python3 result.py all
