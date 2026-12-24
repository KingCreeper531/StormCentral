import sys;sys.path.insert(0,'code');MODE=sys.argv[1];sys.argv=['x',MODE]
import io,contextlib
with contextlib.redirect_stdout(io.StringIO()):exec(open('code/words2.py').read())
from build import ids,ST,C,runs,G,F,el
import datetime as dt
T=np.full(len(X),np.nan)
for k in np.unique(ci).astype(int):
    d,h,sp=C[k];n=runs(d,h)['nbm'];z=np.load(f'data/nbm/{n:%Y%m%d%H}.npz');sg=np.array(z['steps'],float);tv=F(z['v'][0]+.0065*(G['nbm_h']-el));i=np.where(ci==k)[0];a=st[i].astype(int)
    for s in np.unique(a):
        j=i[a==s];y=tv[:,s];g=np.isfinite(y);T[j]=np.interp(l[j],sg[g],y[g])
lon=np.array([ST[i]['lon'] for i in ids])[st.astype(int)];lat=np.array([ST[i]['lat'] for i in ids])[st.astype(int)];se=(lat<37)&(lon>-100);warm=np.isin(mo,(5,6,7,8,9))
W=ok&wet
for nm,a in(('BLEND',q),('HRRR',hr)):
    L=(a<2)&(T<68);print(nm,'light:',rate(W&L,kind==1));print('   measured when said and wet l/m/h',[round(100*(kind[W&L]==k).mean(),1) for k in(1,2,3)],'dry in %.0f%% of all said'%(100*(kind[ok&L]==0).mean()))
    for t,g in(('Southeast',se),('elsewhere',~se),('May-Sep',warm),('Oct-Apr',~warm),('1-12 h',l<=12),('13-25 h',l>12),('chance 20-39',pop<40),('40-59',(pop>=40)&(pop<60)),('60+',pop>=60)):print('  ',t,rate(W&L&g,kind==1))
    print('   left without a word, q<2 but 68F+:',rate(W&(a<2)&(T>=68),kind==1),'| share of wet hours that get the word %.0f%%'%(100*(W&L).sum()/W.sum()))
    print('   moderate 2.5-7.6:',rate(W&(a>=2.5)&(a<7.6),kind==2),'heavy 7.6+:',rate(W&(a>=7.6),kind==3))
    m=ok&(a>=5);print('   may be heavy (5+): when wet: in the hour',rate(W&(a>=5),kind==3),'| within 1 h',rate(W&(a>=5),o3>.30),'| more than light',rate(W&(a>=5),kind>=2),'| all said, within 1 h',rate(m,o3>.30))
    print('   of measured heavy hours: said may be heavy %.0f%%, said light %.0f%%'%(100*(a[W&(kind==3)]>=5).mean(),100*L[W&(kind==3)].mean()))
s=X[:,4];S=np.isfinite(s+pop)&(pop>=20)&(s>=.05)
print('SNOW light <1cm',rate(S&(sn>0)&(s<1),sn==1),'heavier 1.5+',rate(S&(sn>0)&(s>=1.5),sn>=2))
