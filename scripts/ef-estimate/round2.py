import sys,json;from pmodel import *
mode=sys.argv[1];C=.0007
d=pd.read_pickle('dat/split2.pkl');d=d[~d.old_closed]
def E(pre,ids,ext='.jpg.npy'):
    k=[i for i in ids if __import__('os').path.exists(f'e3/{pre}_{i}{ext}')];x=np.stack([np.load(f'e3/{pre}_{i}{ext}') for i in k]);return k,x/np.linalg.norm(x,axis=2,keepdims=True)
k,X=E('dat_ph2',d.objectid.tolist());d=d.set_index('objectid').loc[k].reset_index();J=d.judge.values
# round-1 photos of training days: only their old, clean reading is left (picture deleted), used for the range model alone
OE=[];
for f in sorted(glob.glob('dat/emb_dino_*.npz')+glob.glob('dat/new_dino_*.npz')):z=np.load(f);OE.append(pd.DataFrame(normalize(z['e']),index=z['ids']))
OE=pd.concat(OE);OE=OE[~OE.index.duplicated()&~OE.index.isin(d.objectid)];a=pd.read_pickle('dat/split2.pkl');a=a[~a.old_closed&~a.judge&a.objectid.isin(OE.index)]
allN=pd.read_pickle('dat/split2.pkl').c.value_counts()
def wt(c):v=pd.Series(c).value_counts();return pd.Series(c).map(allN/v).values
T=~J;c0=np.r_[d.c.values[T],a.c.values];kd=np.r_[d.kind.values[T],a.kind.values];g0=np.r_[d.comp.values[T],a.comp.values];X0=np.vstack([X[T,0],OE.loc[a.objectid].values]);w0=wt(c0);cl=np.bincount(c0,w0,5)/w0.sum()
if mode=='info':print('train photos',len(c0),np.bincount(c0),'judge',J.sum(),np.bincount(d.c[J]),'judge EF3+ tornado groups',d[J&(d.c>=3)].g.nunique(),'days',d[J&(d.c>=3)].day.nunique());print(d[J].kind.value_counts().to_dict())
if mode=='curve':
    for n in(1000,2000,3000,5000,99999):
        o=[]
        for r in range(2):
            p=np.zeros((len(c0),5));rg=np.random.default_rng(r)
            for tr,te in GroupKFold(5).split(X0,groups=g0):
                u=rg.permutation(pd.unique(g0[tr]));s=pd.Series(g0[tr]).value_counts().loc[u].cumsum();tr=tr[np.isin(g0[tr],s.index[s<=n])] if n<len(tr) else tr
                p[te]=EF(C).fit(X0[tr],c0[tr],w0[tr]).predict(X0[te])
            o.append(score(p,*rng(p,.25,.06),c0,w0,cl))
        o=pd.DataFrame(o).mean();print('photos',min(n,int(.8*len(c0))),{k:round(o[k],3) for k in('two_gain','rpss_clim','right','width','strong_weak','strong_below3')},flush=True)
if mode=='judge':
    h=d[J].reset_index(drop=True);XJ=X[J];h['w']=wt(h.c.values);m=EF(C).fit(X0,c0,w0);km=make_pipeline(StandardScaler(),LogisticRegression(C=C,max_iter=300,class_weight='balanced')).fit(X0,kd)
    Z=pd.concat([d[T],a,h],ignore_index=True);tr=np.arange(len(c0));dp,db=dod_known(Z,np.vstack([X0,XJ[:,0]]),tr,len(c0)+np.arange(len(h)),1/C)
    for v,nm in((0,'clean'),(1,'changed as by phones and messengers')):
        P=m.predict(XJ[:,v]);lo,hi=rng(P,.25,.06);kp=km.predict(XJ[:,v]);comp=h.comp.values;u=np.unique(comp);ix={x:np.where(comp==x)[0] for x in u}
        def S(i):
            o=score(P[i],lo[i],hi[i],h.c.values[i],h.w.values[i],cl);o['kind']=np.mean(list(recall(h.kind.values[i],kp[i]).values()))
            if v==0:
                q=lambda z:np.average(abs(z[i]-h.dod.values[i])<=1,weights=h.w.values[i]);o['dod1']=q(dp);o['dod_gain']=q(dp)-q(db)
            return o
        G=np.random.default_rng(0);b=pd.DataFrame([S(np.concatenate([ix[x] for x in G.choice(u,len(u))])) for _ in range(400)]).quantile([.025,.975]);print('\nRANGE,',nm,len(h),'photos',len(u),'linked storm days')
        for k,z in S(np.arange(len(h))).items():print(f'  {k:14s}{z:7.3f} [{b[k].iloc[0]:.3f}, {b[k].iloc[1]:.3f}]')
        print(recall(h.kind.values,kp))
if mode in('gatecv','gate','gatetry'):
    L=json.load(open('look_final.json'));O=json.load(open('ord_final.json'))
    lk,LX=E('look',[x['id'] for x in L]);ok,OX=E('ord',[x['id'] for x in O]);lj=np.array([{x['id']:x['judge'] for x in L}[i] for i in lk]);oj=np.array([{x['id']:x['judge'] for x in O}[i] for i in ok]);lkind=np.array([{x['id']:x['k2'] for x in L}[i] for i in lk])
    flat=lambda x:x.reshape(-1,x.shape[2]);b=~d.kind.isin(['tree','pole','other']).values
    A=np.vstack([flat(X[T]),flat(OX[~oj]),flat(LX[~lj])]);nT,nO,nL=T.sum()*3,(~oj).sum()*3,(~lj).sum()*3;y=np.r_[np.ones(nT),np.zeros(nO+nL)];w=np.r_[np.full(nT,1/nT),np.full(nO,.5/nO),np.full(nL,.5/nL)]*len(y)/2
    # strong damage must not be refused: it counts more
    sc=np.repeat(d.c.values[T],3)>=3;w[:nT][sc]*=3;gr=np.r_[np.repeat(d.comp.values[T],3),-1-np.repeat(np.arange((nO+nL)//3),3)]
    mk=lambda c:make_pipeline(StandardScaler(),LogisticRegression(C=c,max_iter=400));fit=lambda c,i:mk(c).fit(A[i],y[i],logisticregression__sample_weight=w[i])
    if mode=='gatetry':
        exec(open('gatetry.py').read());sys.exit()
    best=json.load(open('gate_choice.json')) if mode=='gate' else None
    if mode=='gatecv':
        for c in(.0003,.003,.03):
            s=np.zeros(len(y))
            for tr,te in GroupKFold(4).split(A,groups=gr):s[te]=fit(c,tr).decision_function(A[te])
            st=s[:nT][sc];t=np.quantile(st,.04);print('C',c,'threshold',round(t,3),'ordinary refused',round((s[nT:nT+nO]<t).mean(),3),'lookalikes',round((s[nT+nO:]<t).mean(),3),'buildings EF1+ refused',round((s[:nT][np.repeat((b&(d.c>=1).values)[T],3)]<t).mean(),3),'all survey',round((s[:nT]<t).mean(),3),flush=True)
    else:
        m=fit(best['C'],np.arange(len(y)));t=best['t'];n=lambda x:m.decision_function(x)<t;cc=d.c.values[J]
        for v,nm in((0,'clean'),(1,'changed')):
            r=n(LX[lj][:,v]);print(nm,'| ordinary refused %.3f of %d'%(n(OX[oj][:,v]).mean(),oj.sum()),'| lookalikes %.3f of %d'%(r.mean(),lj.sum()),'| real EF3+ refused %.3f of %d'%(n(X[J][:,v])[cc>=3].mean(),(cc>=3).sum()),'| damaged buildings EF1+ %.3f'%n(X[J][:,v])[b[J]&(cc>=1)].mean(),'| all survey photos %.3f'%n(X[J][:,v]).mean());print('   ',{k:(round(r[lkind[lj]==k].mean(),2),int((lkind[lj]==k).sum())) for k in np.unique(lkind[lj])})
