#!/bin/bash
cd "$(dirname "$0")"; while pgrep -f "maps3.sh ../../stick-reach" >/dev/null; do sleep 5; done
./maps3.sh ../../stick bigwinter-260125-06 lakes-251110-12 northwest-251210-10
