# "At least EFx" from one photo. mode cv: training side only. mode judge: once, with the frozen choices.
import sys;sys.argv=[sys.argv[0],'none']+sys.argv[1:];exec(open('round2.py').read().split("if mode=='info'")[0])
mode=sys.argv[2]
KT=sorted(allkinds:=set(KINDS))
hot=lambda k:np.stack([(np.asarray(k)==q)*1. for q in KT],1)*3
OA=OE.loc[a.objectid].values
def rows(D,XX,person):   # three versions of every picture
    n=len(D);Z=XX.reshape(-1,XX.shape[2]);k=np.repeat(D.kind.values,3);return np.hstack([Z,hot(k)]) if person else Z
class M4:
    """Chance of at least EF1, EF2, EF3: one model each, strong damage no rarer than the rest while learning, then put back to the real mix."""
    def __init__(s,C):s.C=C
    def fit(s,X,y,w):
        s.m=[]
        for k in(1,2,3):
            t=y>=k;v=np.where(t,.5/t.sum(),.5/(~t).sum())*len(y);m=make_pipeline(StandardScaler(),LogisticRegression(C=s.C,max_iter=300)).fit(X,t,logisticregression__sample_weight=v)
            s.m.append((m,np.log(w[t].sum()/w[~t].sum())))
        return s
    def predict(s,X):p=np.column_stack([1/(1+np.exp(-(m.decision_function(X)+o))) for m,o in s.m]);return np.minimum.accumulate(p,1)
DT=d[T].reset_index(drop=True);XT=X[T]
def setup(person,use):
    A=rows(DT,XT[idx(use)] if 0 else XT,person);return A
def stat(P,c,w,th):
    say=np.zeros(len(c),int)
    for k in(1,2,3):say[P[:,k-1]>=th[k-1]]=k
    o={}
    for k in(1,2,3):
        i=say>=k;e=say==k
        o[f'true, said EF{k}+']=np.average(c[i]>=k,weights=w[i]) if i.any() else np.nan;o[f'n EF{k}']=int(e.sum())
    s=c>=3;o['EF3+ told EF1+']=(say[s]>=1).mean();o['EF3+ told EF2+']=(say[s]>=2).mean();o['EF3+ told EF3+']=(say[s]>=3).mean();o['EF2+ told EF2+']=np.average(say[c>=2]>=2,weights=w[c>=2]);o['EF0-1 told EF2+']=np.average(say[c<=1]>=2,weights=w[c<=1]);o['EF0 told EF2+']=(say[c==0]>=2).mean();o['anything said']=np.average(say>=1,weights=w);return o,say
def pick(P,c,w,goal):
    th=[]
    for k in(1,2,3):
        p=P[:,k-1];o=np.argsort(-p);t=np.cumsum((c[o]>=k)*w[o])/np.cumsum(w[o]);last=np.r_[p[o][:-1]>p[o][1:],True];ok=np.where((t>=goal)&last&(np.arange(len(o))>=20))[0];th.append(float(p[o][ok[-1]]) if len(ok) else 2.)
    return th
if mode=='cv':
    c=DT.c.values;w=wt(c);w=w.values if hasattr(w,'values') else w;g=DT.comp.values;ga=a.comp.values;res={}
    for nm,person,C in(('photo alone',0,.0007),('photo + person says what was hit',1,.0007),('same, looser',1,.003)):
        P=np.zeros((len(c),3,3))
        for tr,te in GroupKFold(5).split(c,groups=g):
            bad=set(g[te]);k=~np.isin(ga,list(bad));A=np.vstack([rows(DT.iloc[tr],XT[tr],person),np.hstack([OA[k],hot(a.kind.values[k])]) if person else OA[k]]);y=np.r_[np.repeat(c[tr],3),a.c.values[k]]
            ww=wt(y);ww=getattr(ww,'values',ww);m=M4(C).fit(A,y,ww);P[te]=m.predict(rows(DT.iloc[te],XT[te],person)).reshape(len(te),3,3)
        res[nm]=P;np.save(f'al_{len(res)}.npy',P)
        for goal in(.97,):
            # limits from the changed AND clean pictures together
            th=pick(P.reshape(-1,3),np.repeat(c,3),np.repeat(w,3),goal);print('\n==',nm,'limits',np.round(th,3))
            for v,l in(([0],'clean'),([1,2],'changed')):
                o,_=stat(P[:,v].reshape(-1,3),np.repeat(c,len(v)),np.repeat(w,len(v)),th);print(l,{k:(round(float(x),3) if 'n ' not in k else x) for k,x in o.items()})
