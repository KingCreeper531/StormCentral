"""Only to explain misses, never to learn from: the scans at the places of tornadoes before touchdown. After missed.py: blind.py jobs, scan.py run w/blind.json w/blind …, blind.py read"""
import sys
import numpy as np, json, glob, base64, scan, train as T
from concurrent.futures import ThreadPoolExecutor
R=json.load(open('w/missed_rows.json')); by={}
for r in R:
    if r['near']<=100: by.setdefault(r['day'],[]).append(r)
ID={}
def places(folder,day,scores,way,low):
    t=T.Table(folder,day,['_up','_lat','_lon','_east','_north']); out=[]
    for r in by[day]:
        up=np.arange(r['t0']-1800,r['t0']+1,60.); e=n=0.
        if len(t.c['_up']):
            f=scan.km(t.c['_lat'],t.c['_lon'],r['lat'],r['lon'])+np.where(abs(t.c['_up']-r['t0']+900)<=2700,0,1e6); j=np.argsort(f)[:20]; j=j[f[j]<200]
            if len(j): e,n=float(np.nanmedian(t.c['_east'][j])),float(np.nanmedian(t.c['_north'][j]))
        d=(up-r['t0'])/1000
        out.append((int(r['id']),{'up':up,'lat':r['lat']+n*d/111.195,'lon':r['lon']+e*d/(111.195*np.cos(np.radians(r['lat']))),'east':np.full(len(up),e),'north':np.full(len(up),n),'long':np.full(len(up),10.)},up))
    return out
if sys.argv[1]=='jobs':
    scan.looks=places
    with ThreadPoolExecutor(8) as ex: got=list(ex.map(scan.day_jobs,[('w/ch4',d,'','',0) for d in by]))
    js=[j for g,_ in got for j in g]; json.dump(js,open('w/blind.json','w')); print(len(js),'volumes',sum(len(j['cells']) for j in js),'looks')
else:
    AZ=(np.arange(8)+.5)*7.5-30; RG=(np.arange(15)+.5)*4-30
    def val(tm,nm,r,az0,az,far):
        # within 7 km of the place, as netjoin.py reads it
        da,dr=(az-az0+180)%360-180,far-r
        off=np.hypot(dr-RG[None,:],np.radians(da-AZ[:,None])*np.maximum(r+RG,1)[None,:]); c=off<=max(7,off.min()+.1)
        a,b=(np.where(c,np.nan_to_num(tm[i],nan=-1),-1).max() for i in (1,4)); return min(a,b),np.where(c,nm,-99).max()
    rows=[json.loads(l) for f in glob.glob('w/blind/*.jsonl') for l in open(f)]
    P={d:{q[0]:q[1] for q in places('w/ch4',d,'','',0)} for d in by}; V={}
    for x in rows:
        if not x.get('looks'): continue
        s=x['key'].split('/')[3][1:]; ready=max(x['up'],x['end']+15)+40
        for id_,w in P[x['day']].items():
            if not w['up'][0]<=x['start'] or ready>w['up'][-1]: continue
            y,xx,_=scan.known(w,x['start']-scan.SCAN_S); az,far=scan.bearing(*scan.RADARS[s],y,xx)
            for tq,lq in zip(x['turn'],x['looks']):
                dz=abs((az-tq[1]+180)%360-180)
                if dz<=28 and abs(far-tq[2]/1000)<=28:
                    v=val(np.frombuffer(base64.b64decode(tq[3]),'<f2').reshape(7,8,15),np.frombuffer(base64.b64decode(lq[7]),'<f2').reshape(8,15),tq[2]/1000,tq[1],az,far)
                    o=V.get(id_,(-1,-99,0)); V[id_]=(max(o[0],v[0]),max(o[1],v[1]),o[2]+1)
    for share,L in {5:(21.7,-.12),10:(18.5,-1.08),20:(15.5,-2.29)}.items():
        print(f'\nlevels only {share} of 100 half hours without a tornado reach')
        for name,f in (('no storm in our tables, within 100 km',lambda r:r['g'][0]=='1'),('not looked at',lambda r:r['g'][0]=='3'),('looked at (check)',lambda r:r['g']=='looked')):
            for ff in (0,1):
                x=[r for r in R if r['near']<=100 and f(r) and r['f']==bool(ff)]; v=[V.get(int(r['id'])) for r in x]; ok=[q for q in v if q]
                print(f"  {name}, {'found' if ff else 'missed'} {len(x)}: with a scan {len(ok)}, something to see {sum(q[0]>=L[0] or q[1]>=L[1] for q in ok)} (network {sum(q[1]>=L[1] for q in ok)}, rotation {sum(q[0]>=L[0] for q in ok)})")
    print('\nall together, reading at the tornado\'s own place')
    for share,L in {5:(21.7,-.12),10:(18.5,-1.08),20:(15.5,-2.29)}.items():
        for name,f in (('missed',lambda r:not r['f']),('missed EF2+',lambda r:not r['f'] and r['ef']>=2),('missed EF0/1/unknown',lambda r:not r['f'] and r['ef']<2),('found',lambda r:r['f'])):
            x=[r for r in R if f(r)]; far=sum(r['near']>100 for r in x); v=[V.get(int(r['id'])) for r in x if r['near']<=100]; s=sum(bool(q) and (q[0]>=L[0] or q[1]>=L[1]) for q in v); no=sum(q is None for q in v); n=len(x)
            days=sorted({r['day'] for r in R}); b={d:i for i,d in enumerate(days)}; w=scan.T.judge.S.draws(len(days)).T
            tot=np.bincount([b[r['day']] for r in x],minlength=len(days)); c=lambda g: np.bincount([b[r['day']] for r in x if g(r)],minlength=len(days))
            see=lambda r: r['near']<=100 and (q:=V.get(int(r['id']))) is not None and (q[0]>=L[0] or q[1]>=L[1])
            rg=lambda g:[round(float(z)) for z in np.percentile(100*(c(g)@w)/np.maximum(tot@w,1),[5,95])]
            print(f"  {share}: {name} {n}: farther than 100 km {far} ({100*far/n:.0f} {rg(lambda r:r['near']>100)}), nothing to see {n-far-s-no} ({100*(n-far-s-no)/n:.0f} {rg(lambda r:r['near']<=100 and not see(r))}), something to see {s} ({100*s/n:.0f} {rg(see)}), no scan {no}")
