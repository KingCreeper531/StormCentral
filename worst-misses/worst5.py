import sys;sys.path.insert(0,'code')
from worst4 import *
half=np.arange(len(CU))%2==0
def cv(k,j,m,add=None):
    e=E_[k][:,:,j];r=[]
    n0=np.zeros(len(CU));n1=n0.copy();d=n0.copy()
    for A in(half,~half):
        q=m&np.isfinite(e);b=e[q&A[:,None]].mean();t=q&~A[:,None]
        n0+=np.where(t,abs(e),0).sum(1);n1+=np.where(t,abs(e-b),0).sum(1);d+=t.sum(1);r.append(b)
    a=boot(n0,d);g=boot(n0-n1,d);tot=np.isfinite(e).sum();print(f"  {k} d{j+1} n {int(d.sum())} leans {r[0]:+.2f} {r[1]:+.2f} miss {a[0]:.2f} -> {a[0]-g[0]:.2f} gain {g[0]:.2f} ({g[1]:.2f}..{g[2]:.2f}); over all places {g[0]*d.sum()/tot:.3f}")
def cvr(j,m):
    p,y=P[:,:,j],wet[:,:,j];n0=np.zeros(len(CU));n1=n0.copy();d=n0.copy();w0=n0.copy();w1=n0.copy();sh=[]
    for A in(half,~half):
        q=m&np.isfinite(p)&np.isfinite(y);tr=q&A[:,None];s=np.linspace(-1,1,81);a=[0.6,.7,.8,.9,1,1.1]
        best=min(((np.mean((1/(1+np.exp(-(k*lg(p[tr])+c)))-y[tr])**2)),c,k) for c in s for k in a);c,k=best[1:];t=q&~A[:,None];z=1/(1+np.exp(-(k*lg(p)+c)));sh.append((round(c,2),k))
        n0+=np.where(t,(p-y)**2,0).sum(1);n1+=np.where(t,(z-y)**2,0).sum(1);d+=t.sum(1);w0+=np.where(t,(p>=.5)!=(y>.5),0).sum(1);w1+=np.where(t,(z>=.5)!=(y>.5),0).sum(1)
    g=boot(n0-n1,d);h=boot(w0-w1,d);print(f"  rain d{j+1} n {int(d.sum())} fits {sh} brier {n0.sum()/d.sum():.3f} -> {n1.sum()/d.sum():.3f} gain {g[0]:.4f} ({g[1]:.4f}..{g[2]:.4f}) wrong {100*w0.sum()/d.sum():.1f}% -> {100*w1.sum()/d.sum():.1f}% ({100*h[1]:+.1f}..{100*h[2]:+.1f})")
def ex(k,j,m,s,n=6):
    e=E_[k][:,:,j];o='hi' if k=='high' else 'lo';F_=hi if k=='high' else lo;v=np.where(m&np.isfinite(e),s*e,-99)
    for x in np.argsort(-v,axis=None)[:n]:
        c,i=np.unravel_index(x,e.shape);print(f"    {DAY[c][j]} {ids[i]} {nm[i]} said {F_[c,i,j]:.0f} was {D[f'D_{o}_obs'][c,i,j]:.0f} NWS {D[f'D_{o}_nws'][c,i,j]:.0f} day before high {TD[i,0,DI[c,j]-1]:.0f} rain {D['D_pd_obs'][c,i,j]:.2f} wind {D['D_wx_obs'][c,i,j]:.0f}")
nm=[ST[i]['name'] for i in ids]
print('A valleys: lows, dry (<10%), max wind<12, W, >900 m')
for j in(0,1,2,4):
    m=(D['D_popn'][:,:,j]<10)&(D['D_wx_nbh'][:,:,j]<12)&S((LON<-100)&(EL>900));cv('low',j,m)
    if j==0:
        ex('low',0,m,1);e=E_['low'][:,:,0]
        for s,ms in seas.items():q=m&np.isfinite(e)&np.isin(M[:,0],ms)[:,None];print('   ',s,q.sum(),round(e[q].mean(),2),end=';')
        st_=sorted((round(float(np.nanmean(np.where(m[:,i],e[:,i],np.nan))),1),ids[i],int((m[:,i]&np.isfinite(e[:,i])).sum())) for i in range(len(ids)) if (m[:,i]&np.isfinite(e[:,i])).sum()>=12);print('\n   ',st_)
print('B cold air: said 15+ colder / observed 15+ colder')
for j in(0,1,2,4):
    dr=hi[:,:,j]-(now if j==0 else hi[:,:,j-1]);cv('high',j,dr<=-15)
    ob=D['D_hi_obs'][:,:,j]-np.array([[TD[i,0,DI[c,j]-1] if DI[c,j]>0 else np.nan for i in range(len(ids))] for c in range(len(CU))]);show('observed: 15+ colder than day before (hindsight)','high',ob<=-15,j)
    for r in np.unique(R):
        q=(ob<=-15)&(R==r)&np.isfinite(E_['high'][:,:,j]);print('     ',r,q.sum(),round(E_['high'][:,:,j][q].mean(),1),end='')
    print()
ex('high',0,ob*0+1>0,1)
print('E of Appalachians, chance>=30, Oct-May');
for j in(0,1,2,4):cv('high',j,S(damm)&S(np.isin(M[:,j],(10,11,12,1,2,3,4,5))[:,None])&(D['D_popn'][:,:,j]>=30))
ex('high',0,S(damm)&(D['D_popn'][:,:,0]>=30),1,5)
print('C rain summer SE')
def rx(j,m,t,n=8):
    p,y=P[:,:,j],D['D_pd_obs'][:,:,j];v=np.where(m,p if t=='dry' else 1-p,-1);v=np.where((y<.005) if t=='dry' else (y>=.05),v,-1)
    for x in np.argsort(-v,axis=None)[:n]:
        c,i=np.unravel_index(x,p.shape);w=np.nanmax([D['D_nwsp12d'+z][c,i,j] for z in 'ABC']);print(f"    {DAY[c][j]} {ids[i]} {nm[i]} said {100*p[c,i]:.0f}% rain {y[c,i]:.2f} snow {D['D_sd_obs'][c,i,j]} NWS {w:.0f}%")
for j in(0,2,4):cvr(j,S(R=='SE')&S(np.isin(M[:,j],(6,7,8))[:,None]))
m=S(R=='SE')&S(np.isin(M[:,0],(6,7,8))[:,None]);rx(0,m,'dry')
p,y=P[:,:,0],wet[:,:,0]
for c in np.argsort([-np.nansum(np.where(m[c]&(p[c]>=.5)&(y[c]<.5),1,0)) for c in range(len(CU))])[:4]:
    g=m[c]&(p[c]>=.5);print('   day',DAY[c][0],'said 50+ at',g.sum(),'dry at',(g&(y[c]<.5)).sum())
print('D light winter precipitation MW')
for j in(0,2,4):cvr(j,S(R=='MW')&S(np.isin(M[:,j],(12,1,2))[:,None]))
m=S(R=='MW')&S(np.isin(M[:,0],(12,1,2))[:,None]);rx(0,m,'wet')
o=D['D_pd_obs'][:,:,0];q=m&(p<.3)&(y>.5);print('   amounts when rained at <30%: median',np.nanmedian(o[q]),'n',q.sum(),'share <=.02:',(o[q]<.025).mean(),'temp high<34:',(D['D_hi_obs'][:,:,0][q]<34).mean())
print('E bitter cold lows');
for j in(0,2):show('said low <15','low',lo[:,:,j]<15,j);cv('low',j,lo[:,:,j]<15)
ex('low',0,lo[:,:,0]<15,1,3);ex('low',0,lo[:,:,0]<15,-1,3)
