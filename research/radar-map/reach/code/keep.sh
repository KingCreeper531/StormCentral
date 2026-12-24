#!/bin/bash
# keeps one moment's raw files for the cost test and the raw picture
cd "$(dirname "$0")"; f=cclear251005-251005-05; until [ -e ../data/raw/$f.ok ]; do sleep 1; done; cp -rl ../data/raw/$f ../data/raw_keep
