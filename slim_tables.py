"""Puts the tables of read.py for some days into one file each, without the pictures (a, w, turn), and lists the
checksums. python3 slim_tables.py <folder of read.py> <days.txt> <name>  ->  read/<name>.parquet, <name>-far.parquet, <name>.json"""
import json, os, sys
import pandas as pd, pyarrow.parquet as pq
src, days, name = sys.argv[1], open(sys.argv[2]).read().split(), sys.argv[3]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'read'); os.makedirs(out, exist_ok=True)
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
