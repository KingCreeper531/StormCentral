"""series of pictures around found mergers, drawn at random; no tornado is read"""
import sys,glob,pickle,numpy as np; sys.path.insert(0,'/home/user/moves/tools/tornado-moves')
import measure as M, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from matplotlib.colors import ListedColormap,BoundaryNorm
days=sys.argv[1].split(','); n=int(sys.argv[2]); out=sys.argv[3]; seed=int(sys.argv[4])
P=M.Pictures('work/pics'); c=[]
for d in days:
    z,s=pickle.load(open(f'work/try-{d}.pkl','rb')); seen=set()
    for i,x in enumerate(s):
        for m in (x['M'] if x else []):
            key=(z.storm[i],x['step']-7+1+m[0])   # one per storm and picture
            if key not in seen: seen.add(key); c.append((d,i,x,m,z))
print(len(c),'different mergers'); g=np.random.default_rng(seed); c=[c[k] for k in g.permutation(len(c))[int(sys.argv[5]):int(sys.argv[5])+n]]
cm=ListedColormap(['#fff','#bcd','#7ac','#3a3','#ee3','#f90','#e22','#a0a','#444']); bn=BoundaryNorm([0,20,30,35,40,45,50,55,60,80],9)
f,ax=plt.subplots(n,6,figsize=(15,2.55*n))
import matplotlib.pyplot as p
for a,(d,i,x,m,z) in zip(ax,c):
    q=z.iloc[i]
    for b,k in zip(a,range(m[0]-3,m[0]+3)):
        b.set_xticks([]);b.set_yticks([])
        if not 0<=k<7 or x['views'][k] is None: b.axis('off'); continue
        # place then: straight back with the table's motion
        st=x['step']-6+k; dt=P.at[st][0]-(q.k-30)
        g_,_,_=P.view(st,q.lat+q.north*dt/1000/M.KM,q.lon+q.east*dt/1000/(M.KM*np.cos(np.radians(q.lat))),x['E'],x['N'],45)
        b.imshow(g_,origin='lower',extent=(-46,46,-46,46),cmap=cm,norm=bn); b.plot(0,0,'k+',ms=9)
        b.set_title(('ONE ' if k==m[0] else '')+f"{(k-m[0])*6} min",fontsize=8)
        if k==m[0]-1: b.plot(m[2],m[3],'wo',mfc='none',ms=14,mew=2); b.plot(m[2],m[3],'ko',mfc='none',ms=16)
    a[0].set_ylabel(f"{d} s{q.storm}\n{m[1]:.0f}km2",fontsize=8); a[0].axis('on') 
plt.tight_layout(); plt.savefig(out,dpi=60)
