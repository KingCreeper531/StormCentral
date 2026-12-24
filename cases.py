# Cuts the saved scans of Canada's composite into rainy moments around 16 places.
from grid import *; from PIL import Image; import glob
Image.MAX_IMAGE_PIXELS=None
raw=re.search(r'"(0\.1:.*?)"',open('/home/user/StormCentral/src/lib/radar/canada-colors.ts').read())[1]
v=np.array([float(x.split(':')[0]) for x in raw.split()]); c=np.array([[int(x.split(':')[1][i:i+2],16) for i in (0,2,4)] for x in raw.split()],float)
db=10*np.log10(200*v**1.6); fd=np.concatenate([np.linspace(db[i],db[i+1],8,False) for i in range(len(db)-1)]); fc=np.concatenate([np.linspace(c[i],c[i+1],8,False) for i in range(len(db)-1)])
ts=sorted(dt.datetime.strptime(os.path.basename(f)[:12],'%Y%m%d%H%M') for f in glob.glob('data/eccc/2*.png')); print(ts[0],ts[-1],len(ts))
C={}
def scan(t):
  if t not in C:
    a=np.array(Image.open(f'data/eccc/{t:%Y%m%d%H%M}.png').convert('RGBA')); o=np.full(a.shape[:2],-999,'f4'); on=a[...,3]>0; k=a[on][:,:3].astype(int); code=k[:,0]<<16|k[:,1]<<8|k[:,2]
    u,inv=np.unique(code,return_inverse=True); uu=np.stack([u>>16,(u>>8)&255,u&255],1); o[on]=fd[((uu[:,None]-fc[None])**2).sum(-1).argmin(1)][inv]; C[t]=o
  return C[t]
cities=[('Vancouver',49.2,-123.1),('PrinceGeorge',53.9,-122.7),('Edmonton',53.5,-113.5),('FortMcMurray',56.7,-111.4),('Calgary',51,-114),('Winnipeg',49.9,-97.1),('ThunderBay',48.4,-89.2),('Timmins',48.5,-81.3),('Toronto',43.65,-79.4),('Ottawa',45.4,-75.7),('Quebec',46.8,-71.2),('Halifax',44.6,-63.6),('StJohns',47.5,-52.7),('Gander',48.9,-56),('Sept-Iles',50.2,-66.4),('Saskatoon',52.1,-106.7)]
os.makedirs('data/cases/canada',exist_ok=True); D=[]
m=dt.timedelta(minutes=1); starts=[ts[0]+18*m+k*30*m for k in range(40) if ts[0]+18*m+k*30*m+60*m<=ts[-1]]
def near6(t): return min(ts,key=lambda x:abs(x-t))
for t in starts:
  for n,la,lo in cities:
    g=grid(la,lo,SIZE['desktop']); gp=grid(la,lo,SIZE['phone'])
    def on(q,g):
      a=scan(q); xs=((g['west']+(np.arange(g['width'])+.5)*(g['east']-g['west'])/g['width']+15750000)/1500).astype(int); ys=((9e6-g['north']+(np.arange(g['height'])+.5)*(g['north']-g['south'])/g['height'])/1500).astype(int)
      o=np.full((len(ys),len(xs)),-999,'f4'); ox=(xs>=0)&(xs<a.shape[1]); oy=(ys>=0)&(ys<a.shape[0]); o[np.ix_(oy,ox)]=a[np.ix_(ys[oy],xs[ox])]; return o
    T=near6(t); old=near6(t-18*m); d0=on(T,g); wet=float((d0>=20).mean()); id=f'canada-{n}-{T:%Y%m%d%H%M}'; p=f'data/cases/canada/{id}'
    r=dict(id=id,t=str(T),wet=wet,gap=(T-old).total_seconds()/60,g=g,gp=gp,leads={})
    d0.tofile(p+'.0'); on(old,g).tofile(p+'.-15'); on(T,gp).tofile(p+'.p0'); on(old,gp).tofile(p+'.p-15')
    if wet>=.005:
      for q in (15,30,45,60): on(near6(T+q*m+m*0.1),g).tofile(f'{p}.{q}'); r['leads'][q]=(near6(T+q*m+m*.1)-T).total_seconds()/60
    D.append(r)
json.dump(D,open('data/cases/canada.json','w')); print(len(D),sum(bool(r['leads']) for r in D),sorted(set(r['id'].split('-')[1] for r in D if r['leads'])), D[-1]['gap'], [r['leads'] for r in D if r['leads']][:1])
