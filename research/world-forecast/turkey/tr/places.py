# Turkey, Cyprus and the Caucasus: all good stations; up to 40 drawn, every second one kept away. ../RULE.md and RULE.md
import sys; sys.path.insert(0,'.'); sys.path.insert(0,'../../europe-forecast/code'); from draw import *; import fetchpick; from omfiles import OmFileReader as F
q=g[g.ISO_CODE.isin(['TR','CY','GE','AM','AZ'])].copy(); q['h']=[hashlib.sha256(i.encode()).hexdigest() for i in q.id]; q=q.sort_values('h').reset_index(drop=True)
with ThreadPoolExecutor(6) as ex: z=list(ex.map(rate,[x for x in q.itertuples()]))
q['rate']=[a[0] if a else 0 for a in z]; q['tz']=[a[1] if a else '' for a in z]; G=q[q.rate>=.8].reset_index(drop=True); m=np.full(len(G),np.inf); alive=np.ones(len(G),bool); order=[]
while len(order)<40 and alive.any(): k=int(np.argmax(np.where(alive,m,-1))); alive[k]=False; order.append(k); m=np.minimum(m,dist(G.lat[k],G.lon[k],G.lat.values,G.lon.values))
ka={k for n,k in enumerate(order) if n%2==1}; P=[dict(id=x.id,name=x.NAME.strip(),country=x.ISO_CODE,lat=x.lat,lon=x.lon,el=x.el,tz=x.tz,kept_away=i in ka,drawn=i in order) for i,x in enumerate(G.itertuples())]
D=pd.DataFrame(P); C=fetchpick.cells(D)
def native(xy,hs):
    r=F(xy); c={r.get_child_by_index(i).name:r.get_child_by_index(i) for i in range(r.num_children)}; la=np.ravel(c['lat'][:]);lo=np.ravel(c['lon'][:]); H=np.ravel(F(hs)[:]); H=np.where(np.isfinite(H),H,-999); out=[]; far=0
    for p in P:
        d=(la-p['lat'])**2+((lo-p['lon'])*np.cos(np.radians(p['lat'])))**2; n=np.argpartition(d,9)[:9]; n=n[np.argsort(d[n])]; e=H[n]; k=0; far=max(far,np.sqrt(d[n[0]])*111)
        if not(e[0]>-999 and abs(e[0]-p['el'])<=100): L=[(abs(x-p['el']),k) for k,x in enumerate(e) if x>-999]; k=min(L)[1] if L else 0
        out.append((0,int(n[k]),float(e[k])))
    print(xy,'farthest nearest square km',round(float(far),1),'median height difference',np.median([abs(o[2]-p['el']) for o,p in zip(out,P) if o[2]>-999])); return out
C['dwd_icon_global_native']=native('static/icon.xy.om','static/dwd_icon_global_native.om'); C['dwd_icon_eu_native']=native('static/eu.coordinates.om','static/eu.HSURF.om')
bad=[p['name'] for i,p in enumerate(P) if C['ecmwf_ifs'][i][2]>-999 and abs(C['ecmwf_ifs'][i][2]-p['el'])>300]; print('more than 300 m off the model ground:',bad)
keep=[i for i,p in enumerate(P) if p['name'] not in bad]; json.dump(dict(P=[P[i] for i in keep],C={m:[v[i] for i in keep] for m,v in C.items()}),open('tr/places.json','w')); D=D.iloc[keep]
print('listed',len(q),'good',len(G),'drawn',len(order),'left',len(D),'kept away',D.kept_away.sum(),D.country.value_counts().to_dict(),D[D.kept_away].country.value_counts().to_dict())
