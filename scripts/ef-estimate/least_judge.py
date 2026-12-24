import sys;MODE=sys.argv[1];src=open('atleast.py').read().split("if mode=='cv':")[0];exec(src);alt=open('alt.py').read();exec(alt[alt.index('def table'):alt.index('TS=np')])
S2=pd.read_pickle('dat/split2.pkl');S2=S2[~S2.old_closed];full=S2[~S2.judge].reset_index(drop=True);jf=S2[S2.judge].reset_index(drop=True);K=['damage_txt','dod'];one=lambda F:np.ones(len(F))
mx=full.groupby('damage_txt').dod.max()
def misread(F,share,seed):r=np.random.default_rng(seed);s=np.where(r.random(len(F))<share,r.choice([-1,1],len(F)),0);return np.clip(F.dod.values+s,1,F.damage_txt.map(mx).fillna(1).values)
def fast(q,F,deg):m=q[q.n>=15][['p1','p2','p3']];r=m.reindex(pd.MultiIndex.from_arrays([F.damage_txt.values,deg])).fillna(0).values;return np.minimum.accumulate(r,1)
if MODE=='freeze':
    T0=np.zeros((len(full),3))
    for tr,te in GroupKFold(5).split(full,groups=full.comp):T0[te]=fast(table(full.iloc[tr],K),full.iloc[te],full.dod.values[te])
    tt=pick(T0,full.c.values,one(full),.97);P=np.load('al_2.npy');c=DT.c.values;w=np.asarray(wt(c));tp=pick(P.reshape(-1,3),np.repeat(c,3),np.repeat(w,3),.97)
    json.dump(dict(table=tt,photo=tp),open('least_limits.json','w'));print('limits',tt,tp);show=lambda n,o:print(n,{k:(round(float(x),3) if 'n ' not in k else x) for k,x in o.items()})
    show('table, training days, all points',stat(T0,full.c.values,one(full),tt)[0])
    for s in(.3,.6):
        Tm=np.zeros_like(T0);dg=misread(full,s,1)
        for tr,te in GroupKFold(5).split(full,groups=full.comp):Tm[te]=fast(table(full.iloc[tr],K),full.iloc[te],dg[te])
        show(f'  misread by a step {s}',stat(Tm,full.c.values,one(full),tt)[0])
    for v,l in(([0],'clean'),([1,2],'changed')):show('photo '+l,stat(P[:,v].reshape(-1,3),np.repeat(c,len(v)),np.repeat(w,len(v)),tp)[0])
    lt=full[(full.kind=='house')&(full.dod<=3)];print('light house damage (degree 1-3) told EF2+ by the table',(fast(table(full,K),lt,lt.dod.values)[:,1]>=tt[1]).mean(),len(lt))
    q=table(full,K);q=q[q.n>=15];q['least']=[max([0]+[k for k in(1,2,3) if r[k-1]>=tt[k-1]]) for r in q[['p1','p2','p3']].values];print(q[q.index.get_level_values(0).str.contains('Residences|Single Wide|Farm|Hardwood')].round(2).to_string())
if MODE=='judge':
    L=json.load(open('least_limits.json'));q=table(full,K);mj=jf
    def boot(P,c,w,g,th):
        o,say=stat(P,c,w,th);u=np.unique(g);ix={x:np.where(g==x)[0] for x in u};G=np.random.default_rng(0);b=[]
        for _ in range(300):i=np.concatenate([ix[x] for x in G.choice(u,len(u))]);b.append(stat(P[i],c[i],w[i],th)[0])
        b=pd.DataFrame(b).quantile([.025,.975]);return ' | '.join((f'{k} {v}' if k[:2]=='n ' else f'{k} {v:.3f} [{b[k].iloc[0]:.3f}, {b[k].iloc[1]:.3f}]') for k,v in o.items()),say
    def mis(kind,s):
        r=np.random.default_rng(7);z=np.zeros(len(jf))
        if kind=='either':z=np.where(r.random(len(jf))<s,r.choice([-1,1],len(jf)),0)
        if kind=='bad':z=(r.random(len(jf))<s)*1
        if kind=='bad2':z=(r.random(len(jf))<s)*2
        return np.clip(jf.dod.values+z,1,jf.damage_txt.map(mx).fillna(1).values)
    c=jf.c.values;print('TABLE',len(jf),'points',jf.comp.nunique(),'groups of storm days, EF3+',(c>=3).sum(),'points of',jf[c>=3].g.nunique(),'tornadoes');li=((jf.kind=='house')&(jf.dod<=3)).values
    for guard,kind,s in((1,'',0),(1,'either',.3),(1,'either',.6),(1,'bad',.5),(1,'bad2',.5),(0,'',0),(0,'either',.3)):
        dg=mis(kind,s);P=fast(q,jf,dg);P=np.minimum(P,fast(q,jf,dg-1)) if guard else P;t,say=boot(P,c,one(jf),jf.comp.values,L['table']);print('\n','guard' if guard else 'plain',kind or 'exact',s,'\n ',t,'| light houses told EF2+',int((say[li]>=2).sum()),'of',int(li.sum()),flush=True)
    h=d[J].reset_index(drop=True);A=np.vstack([rows(DT,XT,1),np.hstack([OA,hot(a.kind.values)])]);y=np.r_[np.repeat(DT.c.values,3),a.c.values];m=M4(.0007).fit(A,y,np.asarray(wt(y)));P=m.predict(rows(h,X[J],1)).reshape(len(h),3,3);w=np.asarray(wt(h.c.values));print('\nPHOTO + the person says what was hit',len(h))
    for v,l in(([0],'clean'),([1,2],'changed')):
        n=len(v);t,say=boot(P[:,v].reshape(-1,3),np.repeat(h.c.values,n),np.repeat(w,n),np.repeat(h.comp.values,n),L['photo']);z=np.repeat(((h.kind=='house')&(h.c==0)).values,n);print('\n',l,'\n ',t,'| EF0 houses told EF2+',int((say[z]>=2).sum()),'of',int(z.sum()))
