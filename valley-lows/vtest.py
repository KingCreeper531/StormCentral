"""TEST days, held-out half. Opened once, after the freeze."""
import sys;sys.path.insert(0,'code')
import os
from vfit import *
if '--open' not in sys.argv: sys.exit('frozen rule first')
loadobs()
R=load(TEST);H=HELD
oth={r.split(',')[0][:10] for r in open('data/valley/other_days.csv')}
ramp=lambda x,a,b:np.clip((x-a)/(b-a),0,1)
DF=np.clip((30-DEP['tpi10'])/90,0,1);AMT={1:1.75,3:1.5}
REG=np.where(lo>-80.5,'East',np.where(lo>-95,'East',np.where(lo>-104.5,'Plains',np.where(lo>-115,'Rockies','Pacific'))))
for lead in(1,3):
    dd,F,W,P,O,F0=stack(R,lead);N=(1-ramp(P,0,40))*(1-ramp(W,3,9));C=AMT[lead]*N*DF;G=F0-C
    g=np.isfinite(F)&np.isfinite(O)&(abs(F-O)<=25)&np.isfinite(C)&H
    # reports broken: far from the bare grid value too
    g=np.isfinite(F0)&np.isfinite(O)&np.isfinite(C)&(abs(F0-O)<=25)&H
    a,b,c=abs(F-O),abs(F0-O),abs(G-O);mo=np.array([(d+dt.timedelta(lead)).month for d in dd])[:,None]
    def line(t,m):
        m=m&g
        if m.sum()<100:print(f'  {t:40} n {m.sum()}');return
        s=lambda x:np.where(m,x,0).sum(1);n=m.sum(1);A_=boot(s(a-c),n);B_=boot(s(b-c),n);L=boot(s(G-O),n)
        print(f'  {t:40} n {m.sum():6} days {(n>0).sum():3} shipped {a[m].mean():.2f} no-height {b[m].mean():.2f} rule {c[m].mean():.2f} | gain on shipped {A_[0]:+.2f} ({A_[1]:+.2f}..{A_[2]:+.2f}) depth part {B_[0]:+.2f} ({B_[1]:+.2f}..{B_[2]:+.2f}) | lean {(F-O)[m].mean():+.2f} -> {L[0]:+.2f} ({L[1]:+.2f}..{L[2]:+.2f})')
    T=np.ones_like(g);dh=el-NH;print(f'\nlead {lead}, {len(dd)} days, held-out places')
    line('all',T);line('airports',T&APT);line('mountain stations',T&~APT);line('RULE TAKES OFF 1 F OR MORE',C>=1);line('  airports',(C>=1)&APT);line('  mountain stations',(C>=1)&~APT);line('off 0.3-1',(C>=.3)&(C<1));line('off <0.3',C<.3)
    for r in('East','Plains','Rockies','Pacific'):line(r,T&(REG==r))
    line('coast (within ~40 km, by height <60 m, W or E edge)',T&(el<60)&((lo<-117)|(lo>-82)))
    for n,ms in(('winter',(12,1,2)),('spring',(3,4,5)),('summer',(6,7,8)),('fall',(9,10,11))):line(n,T&np.isin(mo,ms))
    line('above 900 m',T&(el>900));line('below 900 m',T&(el<=900));line('windy or wet',(P>=40)|(W>=9));line('ridge places tpi10>100',T&(DEP['tpi10']>100))
    for q,r in((-9999,-200),(-200,-100),(-100,-50),(-50,50),(50,100),(100,200),(200,9999)):line(f'place vs grid {q}..{r} m',T&(dh>q)&(dh<=r))
    line('since Blend 5.0',T&np.array([d>=dt.date(2026,5,8) for d in dd])[:,None])
    line('without the other study\'s days',T&np.array([d.isoformat() not in oth and (d+dt.timedelta(1)).isoformat() not in oth for d in dd])[:,None])
    line('W>900 dry calm (the first lead)',(P<10)&(W<7)&W_)
