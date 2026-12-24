import gzip, json, collections
from pmtiles.reader import MmapSource, all_tiles
import mapbox_vector_tile.Mapbox.vector_tile_pb2 as pb
from trim import val
S='../../samples/base/'
PD=('LicenseRef-Public-Domain','CC0','CC-BY-4.0','PDDL')
def cut(raw,kind,street):
    t=pb.tile(); t.ParseFromString(raw); o=pb.tile(); n=o.layers.add(); n.name='addr' if kind=='a' else 'buildings'; n.version=2; k0=len(t.layers) and t.layers[0].extent or 4096; n.extent=k0; kd={}; vd={}; drop=0
    def put(g,k,v):
        if k not in kd: kd[k]=len(kd); n.keys.append(k)
        if (k,v) not in vd: 
            vd[(k,v)]=len(n.values); q=n.values.add()
            if isinstance(v,str): q.string_value=v
            else: q.uint_value=v
        g.tags.extend([kd[k],vd[(k,v)]])
    for l in t.layers:
        ks=list(l.keys); vs=[val(v) for v in l.values]
        for f in l.features:
            p={ks[f.tags[i]]:vs[f.tags[i+1]] for i in range(0,len(f.tags),2)}
            if kind=='a':
                if not any(str(s.get('license')).startswith(PD) for s in json.loads(p.get('sources','[]'))): drop+=1; continue
                if not p.get('number'): continue
                g=n.features.add(); g.type=1; g.geometry.extend(f.geometry); put(g,'n',str(p['number']))
                if street and p.get('street'): put(g,'s',str(p['street']))
            else:
                if l.name!='building' or p.get('is_underground')=='True': continue
                g=n.features.add(); g.type=3; g.geometry.extend(f.geometry)
                if p.get('height'):
                    h=round(float(p['height']))
                    if h>=3: put(g,'h',h)
    return o.SerializeToString(),drop
for k in('moore','mayfield','tampa','greensburg'):
    for kind,f in(('a',f'ov-addr-{k}.pmtiles'),('b',f'ov-bld-{k}.pmtiles')):
        T=[]; 
        with open(S+f,'rb') as q:
            for (z,x,y),d in all_tiles(MmapSource(q)):
                if z!=14: continue
                raw=gzip.decompress(d); c,dr=cut(raw,kind,False); c2,_=cut(raw,kind,True) if kind=='a' else (c,0); T.append((len(d),len(gzip.compress(c,9)),len(gzip.compress(c2,9)),dr))
        if T: print(f'{k:10s} {"addresses" if kind=="a" else "buildings"} tiles {len(T)} theirs avg {sum(t[0] for t in T)/len(T)/1e3:.0f} kB max {max(t[0] for t in T)/1e3:.0f} | ours avg {sum(t[1] for t in T)/len(T)/1e3:.0f} kB max {max(t[1] for t in T)/1e3:.0f} = {100*sum(t[1] for t in T)/sum(t[0] for t in T):.0f}%'+(f' | with street names {100*sum(t[2] for t in T)/sum(t[0] for t in T):.0f}% | left out for license {sum(t[3] for t in T)}' if kind=='a' else ''))
