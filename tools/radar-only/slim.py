"""Puts the tables of read.py for some days into one file each, without the pictures (a, w, turn), and lists the
checksums. python slim.py <folder of read.py> <days.txt> <name>  ->  <name>.parquet, <name>-far.parquet, <name>.json"""
import json, os, sys
import pandas as pd, pyarrow.parquet as pq
src, days = sys.argv[1], open(sys.argv[2]).read().split()
to = os.path.abspath(sys.argv[3]); out, name = os.path.split(to)
same = {}
for end in ('', '-far'):
    parts = []
    for d in days:
        f = f'{src}/{d}{end}.parquet'
        cols = [c for c in pq.read_schema(f).names if c not in ('a', 'w', 'turn')]
        t = pd.read_parquet(f, columns=cols); parts.append(t)
        j = json.load(open(f'{src}/{d}{end}.json')); assert j['looks'] == len(t), (d, end, j['looks'], len(t))
        same.setdefault(d, []).append(j['same if'])
    t = pd.concat(parts, ignore_index=True); t.to_parquet(f'{out}/{name}{end}.parquet', compression='zstd', index=False)
    print(name + end, len(days), 'days', len(t), 'looks', os.path.getsize(f'{out}/{name}{end}.parquet') // 1000, 'kB')
json.dump(same, open(f'{out}/{name}.json', 'w'), indent=0)
