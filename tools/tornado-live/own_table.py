"""
Do the radars' own storm tables (Level III, NCR) hold the same storms as Iowa State's list?  python own_table.py <lists/2025-04-02.parquet>

Four radars, 19 to 23 UTC of an open day: place, rotation rank and TVS of every storm. A try, not part of the loop.
"""
import bz2
import collections
import datetime as dt
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor

import pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tornado-look"))
import radar  # noqa: E402

d, W = dt.date(2025, 4, 2), sys.argv[1]
q=pd.read_parquet(W); day0=dt.datetime(2025,4,2,tzinfo=dt.timezone.utc).timestamp()
def table(b):
    i=b.find(b'BZh')
    if i>0:
        try: b=b[:i]+bz2.decompress(b[i:])
        except Exception: pass
    return b
def lines(b): return re.findall(rb'[\x20-\x7e]{20,}',b)
ROW=re.compile(r'\b([A-Z]\d)\s+(\d{1,3})/\s*(\d{1,3})\s+(\S+)\s+(\S+)\s+(UNKNOWN|\S+/\s*\S+/\s*<?>?\s*\S+)\s+(\d+)\s+(\d+)\s+<?>?\s*([\d.]+)\s+<?>?\s*([\d.]+)\s+(NEW|NO DATA|\d+/\s*\d+)')
tot=collections.Counter(); shown=0
for s in ('NQA','LZK','PAH','VWX'):
    x=radar.level3_files(s,'NCR',d); w=q[(q.NEXRAD==s)&(q.t>=day0+68400)&(q.t<day0+82800)]
    ks=[k for k in sorted(x) if day0+68400<=k<day0+82800]
    with ThreadPoolExecutor(12) as e: bs=list(e.map(lambda k: table(radar.get(f"{radar.L3}/{x[k][0]}").content),ks))
    seen=set()
    for k,b in zip(ks,bs):
        rows=[r for l in lines(b) for r in ROW.findall(l.decode())]; rows=list(dict.fromkeys(rows)); m=w[w.t==k//60*60]
        if not shown and rows: shown=1; print([l.decode() for l in lines(b)][:8]); print(m.head(3).to_string())
        seen.add(k//60*60)
        A={(int(r[1])%360,int(int(r[2])*1.852)) for r in rows}; B={(int(a)%360,int(g)) for a,g in zip(m.AZIMUTH,m.RANGE)}
        tot['scans']+=1; tot['cells ncr']+=len(A); tot['cells iowa']+=len(B); tot['both']+=len(A&B); tot['same scans']+=A==B; ncr_only=[r for r in rows if (int(r[1])%360,int(int(r[2])*1.852)) not in B]; tot['only ncr']+=len(ncr_only)
        if (A-B or B-A) and tot['shown']<4: tot['shown']+=1; print(s,k,'only ncr',ncr_only[:3],'only iowa',sorted(B-A)[:4],[l.decode() for l in lines(b) if any(f'{a:3d}/{g:3d}' in l.decode() for a,g in sorted(B-A)[:2])][:2])
        R=collections.defaultdict(set); [R[(int(r[1])%360,int(int(r[2])*1.852))].add((r[3]=='TVS',r[4])) for r in rows]
        for a,g,t,rk in zip(m.AZIMUTH,m.RANGE,m.tvs,m['rank']):
            z=R.get((int(a)%360,int(g)))
            if z: v=next(iter(z)); n=re.match(r'\d+',v[1]); tot['rank same']+=(int(n[0]) if n else 0)==rk; tot['tvs same']+=v[0]==t; tot['rank seen']+=1
    tot['iowa scans without NCR']+=len(set(w.t)-seen); tot['iowa scans']+=w.t.nunique()
print(dict(tot)); print('last scan only ncr',sorted(A-B)[:5],'only iowa',sorted(B-A)[:5])
