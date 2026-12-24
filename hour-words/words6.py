import sys;sys.path.insert(0,'code')
from ev import *
o=D['D_pd_obs'];f=D['D_pd_nbm'];print('nbm day sum: max',np.nanmax(f),'(6-hour amounts)')
for nm,w in(('fit',('learn','choose')),('test',('prove','new'))):
    g=np.isin(SP[:123],w)
    for js in((0,),(1,2),(3,4,5,6)):
        F_=f[g][:,:,js].ravel();O=o[g][:,:,js].ravel();ok=np.isfinite(F_+O)&(O>=.01);print(nm,'days ahead',[j+1 for j in js])
        for a,b in((0,.02),(.02,.05),(.05,.1),(.1,.2),(.2,.35),(.35,.6),(.6,1),(1,2),(2,9)):
            m=ok&(F_>=a)&(F_<b);y=O[m];x=F_[m]
            if m.sum()>20:print(f'  {a}-{b} n{m.sum()} 10/25/50/75/90',np.percentile(y,[10,25,50,75,90]).round(2),'75pct/f %.1f 25pct/f %.1f'%(np.percentile(y,75)/x.mean(),np.percentile(y,25)/x.mean()))
sys.argv=['x','test']
for MODE in('fit','test'):
    import io,contextlib
    src=open('code/words4.py').read().split("W=ok&wet")[0].replace("MODE=sys.argv[1];sys.argv=['x',MODE]",f"MODE='{MODE}';sys.argv=['x',MODE]")
    exec(src);Q=q/25.4;print(MODE,'share of wet hours at most the bound: (all, 68F+, May-Sep SE)')
    for a,b,c in((.0,.065,.1),(.065,.15,.2),(.15,9,.3)):
        m=ok&(o>=.01)&(Q>=a)&(Q<b);print('  ',a,c,rate(m,o<=c+.005),'|',rate(m&(T>=68),o<=c+.005),'|',rate(m&se&warm,o<=c+.005))
