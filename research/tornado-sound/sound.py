# asks for the recordings (four connections, the archive allows five; a pause after each) and keeps only numbers. python3 sound.py open|count
import sys,time,json,os,numpy as np,pandas as pd,warnings
from concurrent.futures import ThreadPoolExecutor
from scipy.signal import spectrogram
from wav import get
warnings.filterwarnings('ignore')
which=sys.argv[1];OUT=f'F-{which}.jsonl'
S=pd.read_pickle('S.pkl');Q=pd.read_pickle('Q.pkl');Q=Q[Q.open==(which=='open')]
BANDS=dict(w=(.04,.12),a=(.5,5),b=(5,15))
PARTS=dict(r=(-90,-35),h=(-32,-2),p1=(-32,-22),p2=(-22,-12),p3=(-12,-2))
def feat(x,t0,dist):
    n=len(x);x.merge(fill_value=None);tr=x[0];fs=tr.stats.sampling_rate
    c=tr.data;mask=np.ma.getmaskarray(c);d=np.ma.filled(c.astype(float),0);d-=d[~mask].mean()
    peak=float(abs(np.ma.filled(c.astype(float),0)).max())
    np_=1024;F,tt,P=spectrogram(d,fs,nperseg=np_,noverlap=0,detrend='linear')
    k=len(tt);bad=mask[:k*np_].reshape(k,np_).any(1)
    m0=(tr.stats.starttime.timestamp-t0.timestamp())/60+tt/60
    o=dict(segs=n,peak=peak,fs=fs)
    B={z:10*np.log10(P[(F>=l)&(F<h)].sum(0)*F[1]+1e-12) for z,(l,h) in BANDS.items()}
    for sh,tau in(('',0.),('s',dist/.34/60)):              # '' = by when the sound arrived, 's' = by when it set out
        for p,(l,h) in PARTS.items():
            s=(m0-tau>=l)&(m0-tau<h);g=s&~bad;o[sh+p+'_n']=float(g.sum()/((h-l)*60/(np_/40)))
            if g.sum()<5: continue
            for z in B: o[f'{sh}{p}_{z}']=round(float(np.median(B[z][g])),2);o[f'{sh}{p}_{z}q']=round(float(np.percentile(B[z][g],25)),2)
    return o
def one(i):
    r=Q.loc[i];s=S.loc[r.mic]
    x=get(s.Network,s.Station,s.Location,'BDF',r.t-pd.Timedelta('90min'),r.t+pd.Timedelta('4min'));time.sleep(.3)
    if x is None or isinstance(x,str): return dict(i=int(i),err=str(x))
    try:
        for tr in x: tr.data=tr.data/float(s.Scale)
        return dict(i=int(i),scale=float(s.Scale),**feat(x,r.t,r.dist))
    except Exception as e: return dict(i=int(i),err=repr(e)[:80])
if __name__=='__main__':
    done={json.loads(l)['i'] for l in open(OUT)} if os.path.exists(OUT) else set()
    todo=[i for i in Q.index if i not in done]
    with open(OUT,'a') as f,ThreadPoolExecutor(4) as p:
        for k,o in enumerate(p.map(one,todo)):
            f.write(json.dumps(o)+'\n');f.flush()
    print('done',len(todo))
