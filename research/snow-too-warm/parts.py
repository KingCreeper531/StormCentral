import json; src=open('judge.py').read().split("sets=[")[0]; exec(src)
for y in('2022','2026'):
    q=[r for r in R if r['w'] in GOT and r['m']=='best' and r['y']==y and r['T']>=3]
    for n,f in(('all',lambda r:1),('day',lambda r:r['day']),('night',lambda r:not r['day']),*((p,lambda r,p=p:r['part']==p) for p in('East','Interior West','Pacific')),('under 1000 m',lambda r:r['el']<1000),('1000 m and up',lambda r:r['el']>=1000),('heavy (75, 86)',lambda r:r['c'] in(75,86)),('new best match (from Nov 2026)',lambda r:r['new'])): print(y,n,say(ci([r for r in q if f(r)],white)))
