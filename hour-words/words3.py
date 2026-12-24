import sys;sys.argv=['x','fit'];sys.path.insert(0,'code')
import io,contextlib
with contextlib.redirect_stdout(io.StringIO()):exec(open('code/words2.py').read())
from build import ids,ST
S=np.isin(mo,(5,6,7,8,9));lon=np.array([ST[i]['lon'] for i in ids])[st.astype(int)];lat=np.array([ST[i]['lat'] for i in ids])[st.astype(int)]
W=ok&wet
print('light<2 warm',rate(W&(q<2)&S,kind==1),'cold',rate(W&(q<2)&~S,kind==1));se=(lat<37)&(lon>-100)
print('SE warm',rate(W&(q<2)&S&se,kind==1),'other warm',rate(W&(q<2)&S&~se,kind==1),'SE cold',rate(W&(q<2)&~S&se,kind==1))
c=q/np.clip(pop,1,100)*100
for nm,g in(('all',W),('warm',W&S),('cold',W&~S)):
    print(nm)
    for a,b in((0,.5),(.5,1),(1,1.5),(1.5,2),(2,3),(3,4),(4,6),(6,9),(9,13),(13,99)):
        m=g&(c>=a)&(c<b)
        if m.sum()>20:print(f'  cond {a}-{b} n{m.sum()}',' '.join('%.0f'%(100*(kind[m]==k).mean()) for k in(1,2,3)),'heavy+-1h %.0f'%(100*(o3[m]>.3).mean()))
for a in(2,2.5,3,4):print('cond<',a,rate(W&(c<a),kind==1),'amount<2 and cond<',rate(W&(c<a)&(q<2),kind==1),'warm',rate(W&(c<a)&(q<2)&S,kind==1))
for a in(5,6,8,10):print('q>=',a/2,'& cond>=',a,'not light',rate(W&(c>=a),kind>=2),'heavy',rate(W&(c>=a),kind==3))
for a in(3.5,4,5,6):print('q>=',a,'not light',rate(W&(q>=a),kind>=2),'warm',rate(W&(q>=a)&S,kind>=2),'cold',rate(W&(q>=a)&~S,kind>=2))
print('----- by temperature (measured air temp F of the hour as stand-in for the forecast, and forecast) ')
import datetime as dt
from build import C,runs,G,F,el
T=np.full(len(X),np.nan)
for k in np.unique(ci).astype(int):
    d,h,sp=C[k];n=runs(d,h)['nbm'];z=np.load(f'data/nbm/{n:%Y%m%d%H}.npz');sg=np.array(z['steps'],float);tv=F(z['v'][0]+.0065*(G['nbm_h']-el))
    i=np.where(ci==k)[0];a=st[i].astype(int)
    for s in np.unique(a):
        j=i[a==s];y=tv[:,s];g=np.isfinite(y);T[j]=np.interp(l[j],sg[g],y[g])
np.save('data/words/T_fit.npy',T)
for a,b in((-50,40),(40,50),(50,60),(60,65),(65,70),(70,75),(75,80),(80,120)):print(f'  {a}-{b}F light(q<2)',rate(W&(q<2)&(T>=a)&(T<b),kind==1),'| q>=5 not light',rate(W&(q>=5)&(T>=a)&(T<b),kind>=2))
for cut in(65,68,70,72,75):print('light q<2 &T<',cut,rate(W&(q<2)&(T<cut),kind==1),'SE',rate(W&(q<2)&(T<cut)&se,kind==1),'warm months',rate(W&(q<2)&(T<cut)&S,kind==1),'share of wet hours with word %.0f'%(100*(W&(q<2)&(T<cut)).sum()/W.sum()))
H=W&(T>=70);print('hot: light by q');[print('  q',a,b,rate(H&(q>=a)&(q<b),kind==1)) for a,b in((0,.25),(.25,.5),(.5,1),(1,2))]
