import sys;sys.path.insert(0,'code')
from ev import *
import datetime as dt
from truth import D0
R=np.array([ST[i]['region'] for i in ids]);K=np.array([ST[i]['kind'] for i in ids]);EL=np.array([ST[i]['elev'] for i in ids]);LON=np.array([ST[i]['lon'] for i in ids]);LAT=np.array([ST[i]['lat'] for i in ids])
hiW=[(.844,.156,1.715),(.871,.125,2.103),(.863,.129,2.365),(.863,.129,2.365)]
W=dict(high=[(.844,.156,1.715),(.871,.125,2.103),(.863,.129,2.365),(.918,.072,2.677)],low=[(1.021,-2.694),(1.02,-2.729),(1.03,-3.441),(1.033,-3.721)])
st=[0,1,2,2,3,3,3]
import re
# shipped STEPS by days ahead 1,2,3,4-5,6-7 (us-mix.ts)
s=open('/home/user/StormCentral/src/lib/us-mix.ts').read()
S_=[(tuple(map(float,a.split(','))),tuple(map(float,b.split(',')))) for a,b in re.findall(r'high: highOf\(([^)]*)\), low: temp\(([^)]*)\), wind',s)]
assert len(S_)==5
stp=[0,1,2,3,3,4,4]
hi=np.full(D['D_hi_obs'].shape,np.nan);lo=hi.copy()
for j in range(7):
    (a,b,c),(d,e,f)=S_[stp[j]];x=a*D['D_hi_nbh'][:,:,j]+b*D['D_hi_app'][:,:,j]
    y=x+c
    if j<2:y=x+c*np.clip(x/38,0,1)
    hi[:,:,j]=y;lo[:,:,j]=d*D['D_lo_nbh'][:,:,j]+f
E_=dict(high=hi-D['D_hi_obs'],low=lo-D['D_lo_obs'])
CU=[C[i] for i in Z['used']] if len(Z['used'])<len(C) or Z['used'].max()>=0 else C
DAY=[[c[0]+dt.timedelta(j+(c[1]>=12)) for j in range(7)] for c in CU]
M=np.array([[d.month for d in r] for r in DAY]);DI=np.array([[(d-D0).days for d in r] for r in DAY])
TR=np.load('data/truth.npz');TD=TR['day'] # st,4,day
if __name__=='__main__':
    def row(n,e,m,al):
        q=m&np.isfinite(e);v=e[q]
        if len(v)<60:return
        nd=len(np.unique(np.where(q)[0]));print(f"   {n:34} n {len(v):6} days {nd:3} miss {abs(v).mean():5.2f} bias {v.mean():+5.2f}  >8F {100*(abs(v)>8).mean():4.1f}%  share of all error {100*abs(v).sum()/al:4.1f}% (of cases {100*len(v)/tot:4.1f}%)")
    for k in('high','low'):
        for j in(0,2,5):
            e=E_[k][:,:,j];al=np.nansum(abs(e));tot=np.isfinite(e).sum();print(f"\n{k} day {j+1}: miss {np.nanmean(abs(e)):.2f} bias {np.nanmean(e):+.2f}")
            sh=lambda v:np.broadcast_to(v,e.shape)
            for r in np.unique(R):row('region '+r,e,sh(R==r),al)
            for r in('c','m',''):row('kind '+(r or 'inland'),e,sh(K==r),al)
            for a,b in((0,300),(300,900),(900,1500),(1500,4000)):row(f'elev {a}-{b}',e,sh((EL>=a)&(EL<b)),al)
            for nm,ms in(('winter',(12,1,2)),('spring',(3,4,5)),('summer',(6,7,8)),('fall',(9,10,11))):row(nm,e,np.isin(M[:,j],ms)[:,None]&np.ones(e.shape,bool),al)
            o=0 if k=='high' else 1
            prev=np.array([[TD[i,o,DI[c,j]-1] if 0<DI[c,j]<TD.shape[2] else np.nan for i in range(len(ids))] for c in range(len(CU))]);ob=D['D_hi_obs' if o==0 else 'D_lo_obs'][:,:,j];ch=ob-prev
            for a,b in((-99,-15),(-15,-8),(-8,8),(8,15),(15,99)):row(f'change from day before {a}..{b}',e,(ch>a)&(ch<=b),al)
            w=D['D_pd_obs'][:,:,j]
            row('dry day',e,w<.005,al);row('wet .01-.25',e,(w>=.005)&(w<.25),al);row('wet >.25',e,w>=.25,al)
