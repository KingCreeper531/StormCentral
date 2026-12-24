# airport reports -> hourly arrays (270 stations x hours of 2026)
import pandas as pd,numpy as np,json,glob
from concurrent.futures import ProcessPoolExecutor as P
st=json.load(open('w/sel.json')); ids=[s['id'] for s in st]; T0=pd.Timestamp('2026-01-01'); NH=358*24
def one(f):
    d=pd.read_csv(f,low_memory=False); d['t']=pd.to_datetime(d.valid); out={}
    for k,g in d.groupby('station'):
        h=((g.t-T0).dt.total_seconds()/3600).values; near=np.round(h).astype(int); ok=(near>=0)&(near<NH)
        A={}
        # value nearest the full hour (within 35 min)
        for c in('tmpc','sknt'):
            v=g[c].values.astype(float); a=np.full(NH,np.nan); q=ok&np.isfinite(v)&(np.abs(h-near)<=.585)
            o=np.argsort(-np.abs(h-near)[q],kind='stable'); a[near[q][o]]=v[q][o]; A[c]=a
        # gust: highest gust or wind reported in the hour before the full hour
        up=np.ceil(h-1e-6).astype(int); gv=g.gust.values.astype(float); s=g.sknt.values.astype(float); m=np.fmax(gv,s); a=np.full(NH,-1.); q=(up>=0)&(up<NH)&np.isfinite(m); np.maximum.at(a,up[q],m[q]); a[a<0]=np.nan; A['gust']=a
        a=np.full(NH,0.); q=(up>=0)&(up<NH)&np.isfinite(gv); np.maximum.at(a,up[q],gv[q]); A['gustrep']=a
        cov={'NSC':0,'CLR':0,'NCD':0,'SKC':0,'CAVOK':0,'FEW':.1875,'SCT':.4375,'BKN':.75,'OVC':1,'VV ':1,'VV':1}
        c=np.nanmax(np.stack([g[f'skyc{i}'].map(cov).astype(float).fillna(-1).values for i in(1,2,3,4)]),0); c[c<0]=np.nan
        a=np.full(NH,np.nan); q=ok&np.isfinite(c); a[near[q]]=c[q]; A['cloud']=a
        wx=g.wxcodes.fillna('').astype(str).values; w=np.zeros(NH); 
        r=np.array([('RA' in x or 'DZ' in x or 'SN' in x or 'SG' in x or 'GR' in x or 'GS' in x or 'PL' in x or 'UP' in x) and 'VC' not in x for x in wx]); sn=np.array(['SN' in x or 'SG' in x for x in wx])
        a=np.zeros(NH); q=(up>=0)&(up<NH); np.maximum.at(a,up[q],r[q]*1.); A['wet']=np.where(np.isfinite(A['tmpc']),a,np.nan); b=np.zeros(NH); np.maximum.at(b,up[q],sn[q]*1.); A['snowwx']=np.where(np.isfinite(A['tmpc']),b,np.nan)
        out[k]=A
    return out
if __name__=='__main__':
    O={}
    with P(4) as ex:
        for o in ex.map(one,sorted(glob.glob('w/iem/*.csv'))): O.update(o)
    D={c:np.full((len(ids),NH),np.nan,np.float32) for c in('tmpc','sknt','gust','gustrep','cloud','wet','snowwx')}
    for i,k in enumerate(ids):
        for c in D:
            if k in O: D[c][i]=O[k][c]
    t=D['tmpc']; t[(t<-55)|(t>50)]=np.nan
    for c in('sknt','gust','gustrep'): D[c]*=0.514444
    # spikes: >12 C away from both neighbours
    a=np.abs(t[:,1:-1]-t[:,:-2]);b=np.abs(t[:,1:-1]-t[:,2:]); x=(a>12)&(b>12); print('spikes',x.sum()); t[:,1:-1][x]=np.nan
    np.savez_compressed('w/obs.npz',ids=ids,**D); f=np.isfinite(t[:,24*30:]).mean(1); print('complete>.9',(f>.9).sum(),'>.7',(f>.7).sum(),[ids[i] for i in np.where(f<.5)[0]])
