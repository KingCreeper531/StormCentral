"""rain words. words.py fit|test"""
import sys;sys.path.insert(0,'code')
from build import *
from ev import boot
import pandas as pd,re
MODE=sys.argv[1];WANT={'fit':('learn','choose'),'test':('prove','new')}[MODE]
if not os.path.exists('data/words/snow.npy'):
    NH=TR['p'].shape[1];W=np.full((NS,NH),-1,'i1')  # strongest snow of the hour: 0 none 1 -SN 2 SN 3 +SN ; 9 freezing
    Z=W.copy()
    for i,s in enumerate(ids):
        r=pd.read_csv(f'data/obs/{s}.csv',dtype={'wxcodes':str},usecols=['valid','wxcodes']);e=pd.to_datetime(r['valid']).values.astype('datetime64[s]').astype('i8')-TT0;H=(e+3599)//3600
        lv=np.zeros(len(r),'i1');fz=lv.copy()
        for j,c in enumerate(r['wxcodes'].fillna('')):
            for k in c.split():
                if 'SN' in k and 'BLSN' not in k and 'DRSN' not in k:lv[j]=max(lv[j],3 if k[0]=='+' else 1 if k[0]=='-' else 2)
                if 'FZRA' in k or 'FZDZ' in k or 'PL' in k:fz[j]=1
        ok=(H>=0)&(H<NH);np.maximum.at(W[i],H[ok],lv[ok]);np.maximum.at(Z[i],H[ok],fz[ok])
    np.save('data/words/snow.npy',W);np.save('data/words/ice.npy',Z)
SN=np.load('data/words/snow.npy');IC=np.load('data/words/ice.npy')
R0=[]
for ci in range(len(C)):
    d,h,sp=C[ci]
    if sp not in WANT:continue
    R=runs(d,h);n=R['nbm'];fq=f'data/nbmq/{n:%Y%m%d%H}.npz';fp=f'data/nbmp/{n:%Y%m%d%H}.npz';fh=f"data/hrrr/{R['hrrr']:%Y%m%d%H}.npz";fn=f'data/nbm/{n:%Y%m%d%H}.npz'
    if not all(map(os.path.exists,(fq,fp,fh,fn))):print('no',n);continue
    Q=np.load(fq);P=np.load(fp);A=np.load(fh);sq=list(Q['steps']);sp_=list(P['steps']);sh=list(A['steps'])
    for l in sq:
        v=n+dt.timedelta(hours=int(l));o=(ep(v)-TT0)//3600
        if o+1>=TR['p'].shape[1]:continue
        hl=int((v-R['hrrr']).total_seconds()//3600);k=np.arange(NS);TP=TR['p']
        R0.append(np.c_[np.full(NS,ci),k,np.full(NS,l),Q['v'][0][sq.index(l)],Q['v'][1][sq.index(l)]*100,Q['v'][2][sq.index(l)],P['v'][0][sp_.index(l)],A['v'][4][sh.index(hl)] if hl in sh else np.full(NS,np.nan),TP[:,o],np.nanmax(np.c_[TP[:,o-1],TP[:,o],TP[:,o+1]],1),SN[:,o],IC[:,o],np.full(NS,v.month),np.full(NS,v.hour)])
X=np.vstack(R0).astype('f8');np.save(f'data/words/{MODE}.npy',X);print(X.shape,'runs',len(set(X[:,0])))
