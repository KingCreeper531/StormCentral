"""canada-mix/RULES.md: counted once. usage: canada.py"""
import json,os,datetime as dt,numpy as np
from scipy.interpolate import PchipInterpolator
T=json.load(open('data/models/truth.json')); F=lambda c:c*1.8+32; LEADS=[1,2,3,5,7]
ST={1:((.776,.223,1.706),(1.02,0,-2.567)),2:((.844,.156,1.715),(1.021,0,-2.694)),3:((.871,.125,2.103),(1.02,0,-2.729)),5:((.863,.129,2.365),(1.03,0,-3.441)),7:((.918,.072,2.677),(1.033,0,-3.721))}
rng=np.random.default_rng(3)
def smooth(h,a,H):
    out=np.full((a.shape[0],len(H)),np.nan)
    for i in range(a.shape[0]):
        g=np.isfinite(a[i])
        if g.sum()>3: out[i]=np.where((H>=h[g][0])&(H<=h[g][-1]),PchipInterpolator(h[g],a[i][g],extrapolate=False)(H),np.nan)
    return out
def spread(hp,p,H):
    pr=np.full((p.shape[0],len(H)),np.nan); s=0
    for k,e in enumerate(hp):
        s=hp[k-1] if k else max(0,e-(hp[1]-hp[0])); lo,hi=max(s+1,0),min(e,len(H)-1)
        if hi>=lo: pr[:,lo:hi+1]=(p[:,k]/(e-s))[:,None]
    return pr
def join(*a):
    o=a[0].copy()
    for b in a[1:]: o=np.where(np.isfinite(o),o,b)
    return o
def days(t,pr,off):
    """hours from 00 UTC of the run's date; local standard days. -> place x lead x (high, low, rain)"""
    A=np.full((t.shape[0],5,3),np.nan)
    for i in range(t.shape[0]):
        for l,L in enumerate(LEADS):
            a=24*(L-1)-off[i]; b=a+24
            if b>=t.shape[1]: continue
            x=t[i,a:b+1]; r=pr[i,a+1:b+1]
            if np.isfinite(x).all(): A[i,l,:2]=F(x.max()),F(x.min())
            if np.isfinite(r).sum()>=22: A[i,l,2]=np.nansum(r)
    return A
def mix(N,B):
    A=np.full_like(N,np.nan)
    for l,L in enumerate(LEADS):
        h,w=ST[L]; x=h[0]*N[...,l,0]+h[1]*B[...,l,0]; A[...,l,0]=x+h[2]*(np.clip(x/38,0,1) if L<=3 else 1); A[...,l,1]=w[0]*N[...,l,1]+w[2]; A[...,l,2]=N[...,l,2]
    return A
def truth(ids,D):
    O=np.full((len(D),len(ids),5,3),np.nan)
    for j,d in enumerate(D):
        for i,s in enumerate(ids):
            for l,L in enumerate(LEADS):
                x=T2[s].get(f"{d+dt.timedelta(L-1):%Y%m%d}",{}); O[j,i,l]=[F(x['TMAX']) if 'TMAX' in x else np.nan,F(x['TMIN']) if 'TMIN' in x else np.nan,x.get('PRCP',np.nan)]
    return O
H=np.arange(0,230)
def testA():
    Z=np.load('data/models/cb/pick.npz'); ids=[str(i) for i in Z['ids']]; el=Z['el']; off=np.round(Z['lo']/15).astype(int); D=[dt.date(2026,9,28)+dt.timedelta(3*i) for i in range(29)]
    P={k:np.full((len(D),len(ids),5,3),np.nan) for k in('best','blend','ec')}
    for j,d in enumerate(D):
        q={}
        for m in('ncep_nbm_conus','ncep_rrfs_conus','ncep_rrfs_north_america','ncep_gfs013','ecmwf_ifs'):
            z=np.load(f'data/models/cb/f/{m}_{d}.npz')
            if 'none' in z.files: q[m]=None; continue
            h=z['h'].astype(int); p=z['p']; sh=(Z[m+'_h']-np.where(np.isfinite(el),el,Z[m+'_h']))*.0065
            hp=h if p.shape[1]==len(h) else h[1:] if p.shape[1]==len(h)-1 else np.r_[1:37,42:265:6]
            assert p.shape[1]==len(hp),(m,d); t=smooth(h,z['t'],H)
            q[m]=(t+(0 if m=='ncep_nbm_conus' else sh[:,None]),spread(hp,p,H),sh)
        if any(v is None for v in q.values()): print('missing',d,[k for k,v in q.items() if v is None]); continue
        b=['ncep_rrfs_conus','ncep_rrfs_north_america','ncep_gfs013']; P['best'][j]=days(join(*[q[m][0] for m in b]),join(*[q[m][1] for m in b]),off)
        P['ec'][j]=days(q['ecmwf_ifs'][0],q['ecmwf_ifs'][1],off); N=days(q['ncep_nbm_conus'][0],q['ncep_nbm_conus'][1],off)
        P['blend'][j]=height(N,q['ncep_nbm_conus'][2])
    return ids,Z['lo'],D,P
def height(N,sh):
    """highs moved to the place's height, lows not, as lib/us-mix toHeight"""
    N=N.copy(); N[:,:,0]+=sh[:,None]*1.8; return N
def testB():
    G=np.load('cb2/data/grid.npz'); S=json.load(open('cb2/data/stations.json')); ids=sorted(S); lo=np.array([S[i]['lon'] for i in ids]); el=np.array([S[i]['elev'] for i in ids]); off=np.round(lo/15).astype(int)
    dist={}
    for f in('ca','cb'):
        Z=np.load(f'data/models/{f}/pick.npz')
        for k,i in enumerate(Z['ids']): dist[str(i)]=(Z['ncep_nbm_conus_d'][k],Z['ncep_rrfs_conus_d'][k])
    inN=np.array([dist[i][0]<40 for i in ids]); inH=np.array([dist[i][1]<40 for i in ids])
    D=[dt.date(2026,3,2)+dt.timedelta(5*i) for i in range(37)]; P={k:np.full((len(D),len(ids),5,3),np.nan) for k in('best','blend')}
    for j,d in enumerate(D):
        x=dt.datetime(d.year,d.month,d.day); g=lambda s,r:np.load(f'cb2/data/{s}/{r:%Y%m%d%H}.npz')
        n,a,h,s=g('nbm',x+dt.timedelta(hours=1)),g('nbma',x+dt.timedelta(hours=1)),g('hrrr',x),g('gfs',x-dt.timedelta(hours=6))
        n_t=np.where(inN[:,None],smooth(n['steps']+1,n['v'][0].T-273.15,H),np.nan); n_p=np.where(inN[:,None],spread(a['steps']+1,a['v'][0].T,H),np.nan)
        lap=lambda k:((G[k+'_h']-np.where(el>-900,el,G[k+'_h']))*.0065)[:,None]
        h_t=np.where(inH[:,None],smooth(h['steps'],h['v'][0].T-273.15,H)+lap('hrrr'),np.nan); h_p=np.where(inH[:,None],spread(h['steps'],h['v'][1].T,H),np.nan)
        hs=s['steps']-6; s_t=smooth(hs,s['v'][0].T-273.15,H)+lap('sflux'); c=s['v'][1].T; c=np.diff(np.c_[np.zeros(len(ids)),c],axis=1).clip(0); s_p=spread(hs,c,H)
        P['best'][j]=days(join(h_t,s_t),join(h_p,s_p),off); P['blend'][j]=height(days(n_t,n_p,off),lap('nbm')[:,0])
    return ids,lo,D,P
def gain(o,new,old,v,m=None):
    """old's miss minus new's, days drawn"""
    f=(lambda a:((a>=.254)!=(o[...,v]>=.254))*100.) if v==2 else (lambda a:np.abs(a-o[...,v]))
    ok=np.isfinite(o[...,v])&np.isfinite(new[...,v])&np.isfinite(old[...,v])&np.isfinite(old[...,0])&np.isfinite(new[...,0]); ok=ok if m is None else ok&m
    a=np.where(ok,f(old[...,v]),0); b=np.where(ok,f(new[...,v]),0); ax=tuple(range(1,ok.ndim)); d=(a-b).sum(ax); k=ok.sum(ax); g=k>0; d,k=d[g],k[g]; i=rng.integers(0,len(d),(2000,len(d))); x=d[i].sum(1)/k[i].sum(1)
    return a.sum()/ok.sum(),b.sum()/ok.sum(),d.sum()/k.sum(),*np.percentile(x,[5,95]),int(ok.sum()),len(d)
say=lambda g:f"{g[0]:.2f} -> {g[1]:.2f}, nearer by {g[2]:+.2f} ({g[3]:+.2f} to {g[4]:+.2f}), {g[5]} cases on {g[6]} days"
if __name__=='__main__':
    T2=json.load(open('data/models/truth_ca.json')); allok=True
    def rule(n,ok):
        global allok; allok&=bool(ok); print(f"   rule {n}: {'holds' if ok else 'FAILS'}")
    for name,test in(('A',testA),('B',testB)):
        ids,lo,D,P=test(); O=truth(ids,D); M=mix(P['blend'],P['best']); B=P['best']
        none=[i for k,i in enumerate(ids) if not np.isfinite(P['blend'][:,k,:,0]).any()]; print(f"\nTEST {name}: {len(D)} days, {len(ids)} places, without the Blend: {[T[i]['name'] for i in none]}")
        h=gain(O,M,B,0); l=gain(O,M,B,1); r=gain(O,M,B,2)
        print(' highs',say(h)); rule(1,h[3]>0 and h[2]>=.1); print(' lows',say(l)); rule(2,l[3]>-.1); print(' rain, % of days wrong',say(r)); rule(4,r[2]>=-1)
        bad=[]
        for k,L in enumerate(LEADS):
            for v,n in((0,'high'),(1,'low'),(2,'rain')):
                g=gain(O[:,:,k],M[:,:,k],B[:,:,k],v); print(f'   day {L} {n}: {say(g)}'); 
                if v<2 and g[4]<0 and g[2]<=-.1: bad.append((L,n))
        rule(3,not bad)
        for n,m in(('East',lo>-90),('West',lo<=-90)):
            m=np.broadcast_to(m[None,:,None],O.shape[:3]); a=gain(O,M,B,0,m); b=gain(O,M,B,1,m); print(f' {n}: highs {say(a)}\n   lows {say(b)}'); rule(5,a[2]>0 and not(b[4]<0 and b[2]<=-.1))
        parts=[('high under 32 F',O[...,0]<32)] if name=='A' else [(n,np.broadcast_to(np.array([[(d+dt.timedelta(L-1)).month in mm for L in LEADS] for d in D])[:,None,:],O.shape[:3])) for n,mm in(('spring',(3,4,5)),('summer',(6,7,8,9)))]
        for n,m in parts:
            a=gain(O,M,B,0,m); b=gain(O,M,B,1,m); print(f' {n}: highs {say(a)}\n   lows {say(b)}'); rule(6,not any(g[4]<0 and g[2]<=-.1 for g in(a,b)))
        if name=='A':
            E=M.copy(); E[...,:2]=(M[...,:2]+P['ec'][...,:2])/2
            print(' shown only, half mix half ECMWF 9 km, against the mix: highs',say(gain(O,E,M,0)),'\n   lows',say(gain(O,E,M,1)))
    print('\nPASSES' if allok else '\nDOES NOT PASS')
