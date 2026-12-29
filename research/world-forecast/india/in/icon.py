import json,numpy as np; from omfiles import OmFileReader as F
r=F('static/icon.xy.om'); c={r.get_child_by_index(i).name:r.get_child_by_index(i) for i in range(r.num_children)}; print({k:v.shape for k,v in c.items()})
la=np.ravel(c['lat'][:]);lo=np.ravel(c['lon'][:]); H=np.ravel(F('static/dwd_icon_global_native.om')[:]); H=np.where(np.isfinite(H),H,-999)
d=json.load(open('in/places.json')); out=[]
for p in d['P']:
    q=(la-p['lat'])**2+((lo-p['lon'])*np.cos(np.radians(p['lat'])))**2; n=np.argpartition(q,9)[:9]; n=n[np.argsort(q[n])]; e=H[n]
    if e[0]>-999 and abs(e[0]-p['el'])<=100: k=0
    else: L=[(abs(x-p['el']),k) for k,x in enumerate(e) if x>-999]; k=min(L)[1] if L else 0
    out.append((0,int(n[k]),float(e[k])))
d['C']['dwd_icon_global_native']=out; json.dump(d,open('in/places.json','w')); print(max(abs(o[2]-p['el']) for o,p in zip(out,d['P']) if o[2]>-999))
