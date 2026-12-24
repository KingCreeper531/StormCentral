"""Writes the measured high, low (F) and rain (in) of the local days that the test needs"""
import sys,csv,gzip,json,glob;sys.path.insert(0,'code')
from build import *
P=sys.argv[1]
w=csv.writer(open(P+'/measured.csv','w'));w.writerow(['row','day','high_f','low_f','rain_in'])
need=set()
for f in glob.glob(P+'/given/*.gz'):
    I=json.load(gzip.open(f))
    for i,s in enumerate(I['s']):
        if not s.get('mid'):continue
        z=zoneinfo.ZoneInfo(ST[ids[i]]['tz']) 
        for j in (1,2,3):need.add((i,dt.datetime.fromtimestamp(s['mid'][j],z).date()))
f=lambda x,n:'' if not np.isfinite(x) else round(float(x),n)
for i,q in sorted(need):
    d=(q-D0).days
    if d<TR['day'].shape[2]:
        a,b,c=TR['day'][i,:3,d];w.writerow([i,q,f(a,1),f(b,1),f(c,3)])
