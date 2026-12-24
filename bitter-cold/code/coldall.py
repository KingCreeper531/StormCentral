from coldj import *
A=[]
for days,f in((FIT,'today_fit'),(TEST,'today_test'),(CHOOSE,'cold_choose'),(JUDGE,'cold_judge')):
    F=np.load(f'data/{f}.npy')
    for k in np.unique(F[:,0]):A.append((days[int(k)],F[F[:,0]==k]))
for d in NOW:
    if d in{x[0] for x in A}:continue
    r=np.array(today.rows(d))
    if len(r):A.append((d,np.c_[np.zeros(len(r)),r]))
assert len({x[0] for x in A})==len(A)
W=[];D_=[]
for k,(d,F) in enumerate(sorted(A,key=lambda x:x[0])):
    G=F.copy();G[:,0]=k;W.append(G);D_.append(d)
F=np.vstack(W);yr=np.array([d.year+(d.month>7) for d in D_])[F[:,0].astype(int)]
h,n,m,tau,o,raw,add=parts(F);C=cand(F);hif=.755*F[:,4]+.249*F[:,3]+1.16
S={'mix as is':C['as shipped'],'mix, fade 20..-10':C['fade 20..-10'],'best match alone':h}
def mm(t,e):k=t[:,0].astype(int);return np.bincount(k,abs(e),200),np.bincount(k,minlength=200)
RN=np.random.default_rng(7).integers(0,10**9,(1000,200))
def bt(a,d):q=d>0;a,d=a[q],d[q];i=RN[:,:len(a)]%len(a);s=a[i].sum(1)/d[i].sum(1);return a.sum()/d.sum(),*np.percentile(s,[5,95])
for nm,c in(('measured high<=20',F[:,7]<=20),('forecast high<=20',hif<=20),('forecast low<10',raw<10)):
    for w in(0,2025,2026,2027):
        q=c&np.isfinite(raw+o+m+h)&((yr==w)|(w==0))
        if q.sum()<20:continue
        t=F[q];b,d=mm(t,(S['mix as is']-o)[q])
        print(nm,'ALL' if w==0 else f'winter {w-1}/{w%100}','n',q.sum(),'days',(d>0).sum(),'|',' | '.join(f'{k} {abs(v-o)[q].mean():.2f} ({(v-o)[q].mean():+.2f})'+('' if k=='mix as is' else ' against mix %+.2f (%+.2f..%+.2f)'%bt(b-mm(t,(v-o)[q])[0],d)) for k,v in S.items()))
        if w==0:
            for T,x in((11,'6 AM'),(17,'noon'),(23,'6 PM')):
                z=q&(F[:,1]==T);print('     ',x,*[f'{k} {abs(v-o)[z].mean():.2f}' for k,v in S.items()])
