import json,urllib.request as u,time,sys,os,numpy as np
sys.path.insert(0,'scr')
from grid import grid,hs
import ext
st=json.load(open('w/sel.json'))
def go(m,a,size=15):
    g=grid(m); H=hs(m)[:,:]; base=ext.cells(m); out=[None]*len(st); same=0
    todo=[i for i,c in enumerate(base) if c]
    f=f'w/static/idx_{m}.json'
    while todo:
        b=todo[:size]; ok=False
        for t in range(6):
            try:
                r=json.load(u.urlopen("https://api.open-meteo.com/v1/forecast?latitude="+','.join(str(st[i]['lat']) for i in b)+"&longitude="+','.join(str(st[i]['lon']) for i in b)+f"&hourly=temperature_2m&models={a}&forecast_days=1",timeout=20)); ok=True; break
            except Exception as e:
                x=e.read()[:120] if hasattr(e,'read') else repr(e)[:80]
                if b'No data' in (x if isinstance(x,bytes) else b''): break
                time.sleep(3+5*t)
        if ok:
            r=[r] if isinstance(r,dict) else r
            for i,q in zip(b,r):
                c=g.ix(q['latitude'],q['longitude']); h=float(H[c]); out[i]=[c[0],c[1],h if h==h else -999.]; same+=out[i][:2]==base[i][:2]
            todo=todo[len(b):]; size=15
        elif len(b)>1: size=max(1,len(b)//4)
        else: out[b[0]]=base[b[0]]; todo=todo[1:]; print('kept own',m,st[b[0]]['id'],x,flush=True)
        time.sleep(1.2)
    json.dump(out,open(f,'w')); print(m,'same as own rule',same,'of',sum(c is not None for c in out),flush=True)
go(*sys.argv[1:3])
