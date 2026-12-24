import sys;sys.path.insert(0,'code')
from worst import *
import zoneinfo
HT=TR['t'];Zs=[zoneinfo.ZoneInfo(ST[i]['tz']) for i in ids]
import calendar
T0h=calendar.timegm((2024,12,1,0,0,0))//3600
bad=np.zeros(D['D_hi_obs'].shape,bool);tmax_h=np.full(D['D_hi_obs'].shape,np.nan);n24=np.zeros(bad.shape)
for c in range(len(CU)):
    for i in range(len(ids)):
        for j in range(7):
            d=DAY[c][j];a=int(dt.datetime(d.year,d.month,d.day,tzinfo=Zs[i]).timestamp()//3600)-T0h
            v=HT[i,a:a+25] if a+25<=HT.shape[1] else HT[i,a:a+1]*np.nan
            g=np.isfinite(v)
            if g.sum()>=20:
                x,y=np.nanmax(v),np.nanmin(v);h,l=D['D_hi_obs'][c,i,j],D['D_lo_obs'][c,i,j];tmax_h[c,i,j]=np.nanargmax(v)
                bad[c,i,j]=not(x-3<=h<=x+7 and y-7<=l<=y+3)
print('days whose report disagrees with its own hourly readings: %.2f%%'%(100*bad.mean()));np.savez_compressed('data/bad.npz',bad=bad,tmax_h=tmax_h)
for k in E_:E_[k]=np.where(bad,np.nan,E_[k])
YH=np.array([[[TD[i,0,DI[c,j]-1] if DI[c,j]>0 else np.nan for j in range(7)] for i in range(len(ids))] for c in range(len(CU))])
now=np.array([[TD[i,0,DI[c,0]-1] if DI[c,0]>0 else np.nan for i in range(len(ids))] for c in range(len(CU))])
damm=np.isin(ids,['ROA','GSP','RDU','GSO','CLT','AVL','AGS','ATL','LYH','RIC','DCA','BWI','CAE','CHO']);
def b(e,m):
    q=m&np.isfinite(e);n=np.where(q,abs(e),0).sum(1);d=q.sum(1);s=np.where(q,e,0).sum(1);
    return q.sum(),(d>0).sum(),boot(n,d),boot(s,d)
def show(t,k,m,j=0,base=None):
    e=E_[k][:,:,j];r=b(e,m);nws=(D['D_hi_nws' if k=='high' else 'D_lo_nws']-D['D_hi_obs' if k=='high' else 'D_lo_obs'])[:,:,j];nws=np.where(bad[:,:,j],np.nan,nws);w=b(nws,m&np.isfinite(e));o=b(e,m&np.isfinite(nws))
    al=np.nansum(abs(e));print(f"{k:4} d{j+1} {t:44} n {r[0]:5} days {r[1]:3} miss {r[2][0]:.2f} ({r[2][1]:.2f}-{r[2][2]:.2f}) lean {r[3][0]:+.2f} ({r[3][1]:+.2f}..{r[3][2]:+.2f}) share {100*np.where(m&np.isfinite(e),abs(e),0).sum()/al:4.1f}% of {100*r[0]/np.isfinite(e).sum():4.1f}% | same cases ours {o[2][0]:.2f} NWS {w[2][0]:.2f} lean {w[3][0]:+.2f}")
S=lambda v:np.broadcast_to(v,(len(CU),len(ids)))
if __name__=='__main__':
    for j in(0,1,2,4):
        f=hi[:,:,j];g=lo[:,:,j];dr=f-(now if j==0 else hi[:,:,j-1]);mo=M[:,j][:,None]
        cool=S(np.isin(mo,(10,11,12,1,2,3,4,5)))
        print()
        show('all','high',S(True),j)
        show('we say 15+ colder than the day before','high',dr<=-15,j);show('we say 8-15 colder','high',(dr>-15)&(dr<=-8),j)
        show('we say 8-15 warmer','high',(dr>=8)&(dr<15),j);show('we say 15+ warmer','high',dr>=15,j)
        show('E of Appalachians, Oct-May, chance>=30','high',S(damm)&cool&(D['D_popn'][:,:,j]>=30),j)
        show('E of Appalachians, Oct-May, rest','high',S(damm)&cool&(D['D_popn'][:,:,j]<30),j)
        show('we say high below 20','high',f<20,j);show('we say high below 20, Rockies/Plains N','high',(f<20)&S(LON<-95),j)
        show('chance 30-70','high',(D['D_popn'][:,:,j]>=30)&(D['D_popn'][:,:,j]<70),j);show('chance >=70','high',D['D_popn'][:,:,j]>=70,j);show('chance <10','high',D['D_popn'][:,:,j]<10,j)
        show('W coast sites','high',S((K=='c')&(LON<-115)),j)
        show('models differ 6+ (app vs blend)','high',abs(D['D_hi_app']-D['D_hi_nbh'])[:,:,j]>=6,j)
        show('all','low',S(True),j)
        show('we say low below 0','low',g<0,j);show('we say low 0-15','low',(g>=0)&(g<15),j)
        dry=D['D_popn'][:,:,j]<10;calm=D['D_wx_nbh'][:,:,j]<12
        show('dry, day wind<12, W of -100, >900 m','low',dry&calm&S((LON<-100)&(EL>900)),j);show('dry, day wind<12, elsewhere','low',dry&calm&S(~((LON<-100)&(EL>900))),j)
        show('windy day 20+','low',D['D_wx_nbh'][:,:,j]>=20,j);show('range 35+ said','low',(f-g)>=35,j)
        for r in np.unique(R):show('region '+r,'low',S(R==r),j)
        show('models differ 6+','low',abs(D['D_lo_app']-D['D_lo_nbh'])[:,:,j]>=6,j)
