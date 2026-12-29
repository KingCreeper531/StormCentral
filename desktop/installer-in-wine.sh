. /tmp/bench/wenv.sh
EXE=/home/user/away/dist/desktop/StormCentral-Setup-0.11.0.exe
wine explorer /desktop=x,1024x768 >/dev/null 2>&1 &
sleep 6
AD=$(ls -d $WINEPREFIX/drive_c/users/*/AppData/Roaming | grep -v Public | head -1)
D=$AD/StormCentral; mkdir -p $D
M=$D/open-after-update
one() { # name, marker?, args
  name=$1; mark=$2; shift 2
  rm -f $M; [ $mark = 1 ] && : > $M
  t0=$(date +%s.%N); wine $EXE "$@" >/dev/null 2>&1 & p=$!
  seen=0; first=; 
  for i in $(seq 1 400); do
    n=$(pgrep -af 'StormCentral\.exe' | grep -v pgrep | grep -v -- --type= | head -3)
    if [ -n "$n" ] && [ $seen = 0 ]; then seen=1; first=$(echo "$(date +%s.%N)-$t0" | bc); echo "$name: app started after ${first}s: $n"; fi
    kill -0 $p 2>/dev/null || { [ -z "$dn" ] && dn=$i && echo "$name: installer done after $(echo "$(date +%s.%N)-$t0" | bc)"; [ $((i-dn)) -gt 40 ] && break; }
    sleep .2
  done
  dn=; [ $seen = 0 ] && echo "$name: app NOT started"
  [ -e $M ] && echo "$name: marker still there" || echo "$name: marker gone"
  wine taskkill /F /IM StormCentral.exe >/dev/null 2>&1; sleep 2
}
one "first install silent" 0 /S
ls $WINEPREFIX/drive_c/users/*/AppData/Local/Programs/*/ 2>/dev/null | head -5
one "update on quit, nobody waits" 0 --updated /S
one "update on quit, somebody waits" 1 --updated /S
one "restart now, no marker" 0 --updated /S --force-run
one "restart now, marker" 1 --updated /S --force-run
one "by hand, marker" 1; import -window root $S/hand.png
