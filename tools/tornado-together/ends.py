"""
What would it bring at most if everything had been known 3, 5 or 10 minutes earlier?  python ends.py <folder>
The folder holds judge/ (the judge's work folder), tables2/ (branch tornado-tables, 218299d6), old59.txt and new12.txt (the days). Explains only.
"""
import sys

import numpy as np

import rows
import count as C

W = sys.argv[1]
def main():
    tr=C.Truth(f'{W}/judge'); T=f'{W}/tables2'
    for g,f,one in (('59 days up to 2022','old59.txt',f'{T}/storms/older-days.parquet#first'),('12 days since 2023','new12.txt',f'{T}/storms/newer-days.parquet')):
        days=open(f'{W}/{f}').read().split(); w=rows.day_weights(days,f'{W}/judge'); wt=np.array([w[d] for d in days],float)[:,None]
        print(g, 'tornadoes',sum(x['day'] in set(days) for x in tr.tor),flush=True)
        for name,p in (('path 1',one),('path 2',f'{T}/open-days')):
            q=rows.load(p,days)
            for s in (0,180,300,600):
                x=q.assign(t=q.t-s, lat=q.lat-q.north*s/1000/111.195, lon=q.lon-q.east*s/1000/111.195/np.cos(np.radians(q.lat)))
                m=C.Counted(tr,days,x).at(2.7,wt); 
                a=C.Counted(tr,days,x); al=(a.all@wt/wt.sum())[:,0]
                print(f'  {name} known {s//60} min earlier: right {100*m[1,0]/m[0,0]:.1f} found {100*m[3,0]/al[0]:.1f} early {100*m[2,0]/m[1,0]:.0f}',flush=True)
if __name__=='__main__': main()
