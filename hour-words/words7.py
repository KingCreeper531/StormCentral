import sys;sys.path.insert(0,'code')
from ev import *
import io,contextlib
ST_=np.array([.1,.2,.3,.5,.75,1,1.5,2,3,4,6]);up=lambda x:ST_[np.clip(np.searchsorted(ST_,x-1e-9),0,10)]
o=D['D_pd_obs'];f=D['D_pd_nbm']
for nm,w in(('fit',('learn','choose')),('test',('prove',))):
    g=np.isin(SP[:123],w)
    for js in((0,),(1,2),(3,4),(5,6)):
        F_=f[g][:,:,js];O=o[g][:,:,js];b=up(.06+1.4*F_ if js[0]<3 else .25+.75*F_);r=[]
        for a,c in((0,.05),(.05,.2),(.2,.6),(.6,9),(0,9)):
            m=np.isfinite(F_+O)&(O>=.01)&(F_>=a)&(F_<c);k=m&(O<=b);r.append('%.0f%% (%.0f..%.0f) n%d'%(*[100*x for x in boot(k.sum((1,2)).astype(float),m.sum((1,2)).astype(float))],m.sum()))
        print(nm,'days ahead',[j+1 for j in js],'day amount within the bound, by forecast 0-.05/.05-.2/.2-.6/.6+/all:',' | '.join(r))
for MODE in('fit','test'):
    src=open('code/words4.py').read().split("W=ok&wet")[0].replace("MODE=sys.argv[1];sys.argv=['x',MODE]",f"MODE='{MODE}';sys.argv=['x',MODE]")
    exec(src);Q=q/25.4;h=T>=68
    B=np.where(Q<.065,np.where(h,.2,.1),np.where(Q<.15,np.where(h,.3,.2),np.where(h,.5,.3)));m=ok&(o>=.01)
    print(MODE,'hour bound: all',rate(m,o<=B+.005),'cool',rate(m&~h,o<=B+.005),'warm',rate(m&h,o<=B+.005),'SE warm months',rate(m&se&warm,o<=B+.005),'q>=.15',rate(m&(Q>=.15),o<=B+.005))
