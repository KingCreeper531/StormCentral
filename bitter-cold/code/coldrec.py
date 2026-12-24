"""the record: every airport-day with a measured high of 20 F or less"""
from coldj import *
import csv
rows=[]
def add(days,tag):
    for k,d in enumerate(days):
        F=np.array(today.rows(d))
        if not len(F):print('none',d);continue
        F=np.c_[np.full(len(F),0),F];h,n,m,tau,o,raw,ad=parts(F);lo=np.minimum(raw+ad,m)
        a,b,mx,th,oh=F[:,3:8].T;r=np.clip(th/4,0,1);q=lambda c:c[0]*b+c[1]*a
        def up(c):w=q(c);return w+c[2]*np.clip(w/38,0,1)
        hi=np.maximum(up((.416,.587,1.136))*(1-r)+up((.755,.249,1.161))*r,mx)
        for i in np.where(oh<=20)[0]:rows.append([d,tag,ids[int(F[i,2])],{11:'11Z',17:'17Z',23:'23Z'}[int(F[i,1])]]+[('' if x!=x else round(float(x),1)) for x in(oh[i],a[i],b[i],hi[i],o[i],h[i],n[i],lo[i])])
add(NOW,'this_winter');add(CHOOSE,'earlier_choose');add(JUDGE,'earlier_judge')
with open('data/cold_days.csv','w',newline='') as f:
    w=csv.writer(f);w.writerow('date,set,airport,issued,high_measured,high_best_match,high_blend,high_mix,low_measured,low_best_match,low_blend,low_mix'.split(','));w.writerows(rows)
W=[r for r in rows if r[1]=='this_winter'];print(len(rows),'rows; this winter',len(W)//3,'airport days on',len({r[0] for r in W}),'days')
v=[(abs(r[9]-r[8]),abs(r[11]-r[8]),r[11]-r[8]) for r in W if '' not in r[8:]];print('this winter low: best match %.2f mix %.2f bias %+.2f'%tuple(np.mean(v,0)),len(v))
v=[(abs(r[5]-r[4]),abs(r[7]-r[4]),r[7]-r[4]) for r in rows if '' not in r[4:8]];print('all high: best match %.2f mix %.2f bias %+.2f'%tuple(np.mean(v,0)),len(v))
