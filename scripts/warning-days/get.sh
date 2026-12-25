#!/bin/bash
# get.sh <day> <day after the last, with hour>: a day's bulletins from Iowa State's archive, slowly and once. get.sh 2011-04-27 2011-04-28T12:00Z
mkdir -p out-days/iem; for p in TOR SVR SVS FFW FFS EWW SMW MWS SQW DSW; do f=out-days/iem/$1-$p.txt; [ -s $f ] || { curl -sf -m 110 -o $f "https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py?pil=$p&sdate=$1T00:00Z&edate=$2&limit=9999&fmt=text" || rm -f $f; sleep 3; }; echo "$p $(stat -c %s $f 2>/dev/null)"; done
