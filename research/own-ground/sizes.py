import io,json,math,random,sys,numpy as np,subprocess,os,hashlib
from PIL import Image
from shapely.geometry import shape,box,Point
from shapely.ops import unary_union
from shapely.prepared import prep
from concurrent.futures import ThreadPoolExecutor
random.seed(7)
F=json.load(open('states.json'))['features'];name=lambda f:f['properties']['name']
R={'lower48':[f for f in F if name(f) not in('Alaska','Hawaii','Puerto Rico','Guam','American Samoa','Commonwealth of the Northern Mariana Islands','United States Virgin Islands')],'alaska':[f for f in F if name(f)=='Alaska'],'hawaii':[f for f in F if name(f)=='Hawaii'],'puertorico':[f for f in F if name(f)=='Puerto Rico']}
G={k:unary_union([shape(f['geometry']).buffer(0) for f in v]) for k,v in R.items()}
def ty(lat,z): r=math.radians(lat);return (1-math.asinh(math.tan(r))/math.pi)/2*2**z
def lat(y,z): return math.degrees(math.atan(math.sinh(math.pi*(1-2*y/2**z))))
def tb(z,x,y): n=2**z;return box(x/n*360-180,lat(y+1,z),(x+1)/n*360-180,lat(y,z))
def count(g,z):
    # tiles that touch the land: exact at zoom <= 10, above that by area (each step x4, edges fall away)
    minx,miny,maxx,maxy=g.bounds;n=2**z;P=prep(g);c=[]
    for x in range(int((minx+180)/360*n),int((maxx+180)/360*n)+1):
        for y in range(int(ty(maxy,z)),int(ty(miny,z))+1):
            if P.intersects(tb(z,x,y)): c.append((x,y))
    return c
def get(k):
    f='cache/'+hashlib.md5(('T'+k).encode()).hexdigest()
    if not os.path.exists(f): subprocess.run(['curl','-sf','--retry','3','-m','40','-o',f,f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{k}.png'])
    try: return open(f,'rb').read()
    except OSError: return None
def px(b): a=np.asarray(Image.open(io.BytesIO(b)).convert('RGB')).astype(np.int64);return a[...,0]*65536+a[...,1]*256+a[...,2]
def img(v): return Image.fromarray(np.dstack([v>>16,(v>>8)&255,v&255]).astype(np.uint8))
def webp(v): o=io.BytesIO();img(v).save(o,'WEBP',lossless=True,quality=60,method=4,exact=True);return len(o.getvalue())
def png(v): o=io.BytesIO();img(v).save(o,'PNG',optimize=True);return len(o.getvalue())
def rnd(v,m): s=int(256*m);return (v+s//2)//s*s
def up(p,ox,oy):
    q=p[oy*128:oy*128+128,ox*128:ox*128+128].astype(float)
    a=Image.fromarray(q.astype(np.float32));return np.asarray(a.resize((256,256),Image.BILINEAR))
def one(a):
    z,x,y=a;b=get(f'{z}/{x}/{y}');
    if not b: return None
    v=px(b);v=np.maximum(v,32768*256-90*256)
    o={'png':len(b),'webp':webp(v)}
    for m in (0.125,0.25,0.5,1,2): o[f'webp{m}']=webp(rnd(v,m))
    o['png0.5']=png(rnd(v,0.5))
    pb=get(f'{z-1}/{x//2}/{y//2}')
    if pb:
        e=np.abs(up(px(pb),x%2,y%2)-v)/256;o['p99']=float(np.percentile(e,99));o['max']=float(e.max())
    return o
if __name__=='__main__':
    out={}
    for k,g in [(k,G[k]) for k in sys.argv[1:2]]:
        c10=count(g,10);c={10:c10}
        for z in (5,6,7,8,9): c[z]=count(g,z)
        N={z:len(v) for z,v in c.items()}
        P=prep(g);inland=sum(P.contains(tb(10,*t)) for t in c10)
        edge=len(c10)-inland
        for z in (11,12,13,14): d=z-10;N[z]=inland*4**d+int(edge*4**d*0.55)
        out[k]={'N':N}
        for z in (8,9,10,11,12,13,14):
            n={'lower48':60,'alaska':30,'hawaii':16,'puertorico':12}[k]
            pick=random.sample(c[z],min(n,len(c[z]))) if z<=10 else []
            while z>10 and len(pick)<n:
                x,y=random.choice(c10);q=2**(z-10);t=(x*q+random.randrange(q),y*q+random.randrange(q))
                if P.intersects(tb(z,*t)): pick.append(t)
            with ThreadPoolExecutor(8) as ex: r=[i for i in ex.map(one,[(z,*t) for t in pick]) if i]
            keys=[q for q in r[0] if q not in('p99','max')];m={q:round(sum(i[q] for i in r)/len(r)/1024,1) for q in keys}
            for lim in (0.5,1,2,3): m[f'need>{lim}m']=round(sum(i.get('p99',9)>lim for i in r)/len(r),2)
            for lim in (1,2,3): w=[i['webp0.5'] for i in r if i.get('p99',9)>lim];m[f'kb0.5>{lim}']=round(sum(w)/max(1,len(w))/1024,1)
            out[k][z]=m;print(k,z,N[z],m,flush=True)
    json.dump(out,open('sizes-'+sys.argv[1]+'.json','w'))
