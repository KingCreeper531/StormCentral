src=open('atleast.py').read().split("if mode=='cv':")[0];exec(src)
c=DT.c.values;w=np.asarray(wt(c));g=DT.comp.values;ga=a.comp.values
full=pd.read_pickle('dat/split2.pkl');full=full[~full.old_closed&~full.judge]   # every listed point of the training days, pictures or not
FW=np.ones(len(full))
def table(F,key):   # share of at least EF1,2,3 for each kind and degree
    q=F.groupby(key).c.agg(n='size',p1=lambda x:(x>=1).mean(),p2=lambda x:(x>=2).mean(),p3=lambda x:(x>=3).mean());return q
def look(q,keys,n0=15):
    r=np.zeros((len(keys),3))
    for i,k in enumerate(keys):
        if k in q.index and q.n[k]>=n0:r[i]=q.loc[k,['p1','p2','p3']].values
    return np.minimum.accumulate(r,1)
TS=np.zeros((len(c),3));TM=np.zeros((len(c),3));TU=np.zeros((len(c),3))
for tr,te in GroupKFold(5).split(c,groups=g):
    bad=set(g[te]);F=full[~full.comp.isin(bad)];q=table(F,['damage_txt','dod']);k=~np.isin(ga,list(bad))
    TS[te]=look(q,list(zip(DT.damage_txt.values[te],DT.dod.values[te])))
    Z=pd.concat([DT.iloc[tr],a[k],DT.iloc[te]],ignore_index=True);nn=len(tr)+k.sum();dp,db=dod_known(Z,np.vstack([XT[tr,0],OA[k],XT[te,0]]),np.arange(nn),nn+np.arange(len(te)),1/.0007)
    TM[te]=look(q,list(zip(DT.damage_txt.values[te],dp)));TU[te]=look(q,list(zip(DT.damage_txt.values[te],db)))
P=np.load('al_2.npy')[:,0]
for nm,p in(('kind by surveyor, usual degree, table',TU),('kind by surveyor, degree read by the model, table',TM),('photo + kind, direct',P),('NO MODEL: kind and degree by surveyor, table',TS)):
    th=pick(p,c,w,.96);o,_=stat(p,c,w,th);print('\n',nm,np.round(th,2));print({k:(round(float(x),3) if 'n ' not in k else x) for k,x in o.items()})
# what people pick is rougher than a surveyor's: one step off at random, a third too low, a third right, a third too high
r=np.random.default_rng(0);q=table(full,['damage_txt','dod']);mx=full.groupby('damage_txt').dod.max()
for off in(.3,.6):
    s=np.where(r.random(len(c))<off,r.choice([-1,1],len(c)),0);dg=np.clip(DT.dod.values+s,1,DT.damage_txt.map(mx).fillna(1).values);p=look(q,list(zip(DT.damage_txt.values,dg)));th=pick(TS,c,w,.96);o,_=stat(p,c,w,th);print('\n one step off in',off,{k:(round(float(x),3) if 'n ' not in k else x) for k,x in o.items()})
