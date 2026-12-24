"""How much of the land and water near the border would a Canadian radar see lower than every US radar? python3 canada2.py"""
from canada import *; from PIL import Image,ImageDraw
T=json.load(open("$REPO/shorts/vendor/states-10m.json")); sx,sy=T["transform"]["scale"]; tx,ty=T["transform"]["translate"]; A=[]
for a in T["arcs"]: p=np.cumsum(np.array(a),0).astype(float); A.append(np.c_[p[:,0]*sx+tx,p[:,1]*sy+ty])
g=.05; W,H_=int(60/g),int(14/g); im=Image.new("1",(W,H_)); d=ImageDraw.Draw(im); lo0,la0=-126,54.
def ring(r): return np.concatenate([A[i] if i>=0 else A[~i][::-1] for i in r])
for q in T["objects"]["nation"]["geometries"]:
    for poly in (q["arcs"] if q["type"]=="MultiPolygon" else [q["arcs"]]): p=ring(poly[0]); d.polygon([((x-lo0)/g,(la0-y)/g) for x,y in p],fill=1)
us=np.array(im); la,lo=np.meshgrid(la0-(np.arange(H_)+.5)*g,lo0+(np.arange(W)+.5)*g,indexing="ij"); u=np.full(la.shape,99.); c=u.copy()
for s in Q: u=np.minimum(u,h(la,lo,s[2],s[3],s[4]+22,455))
for s in CA: c=np.minimum(c,h(la,lo,s[1],s[2],s[3]+20,240))
km2=(111.2*g)**2*np.cos(np.radians(la)); f=lambda m:f"{(km2*m).sum():,.0f}"
print("US land km2 north of 40:",f(us&(la>40)),"| a Canadian radar sees lower:",f(us&(c<u)),"by 0.5 km+:",f(us&(u-c>.5)),"by 1 km+:",f(us&(u-c>1)),"| US land where our lowest beam is over 3 km:",f(us&(u-.3>3)),"of it Canada brings it under 3:",f(us&(u-.3>3)&(c-.3<3)))
o=~us&(u<99); print("outside the US, within our radars' reach (north of 40): km2",f(o),"| Canadian radar lower:",f(o&(c<u)),"| ours over 3 km:",f(o&(u-.3>3)),"Canada brings it under 3:",f(o&(u-.3>3)&(c-.3<3)))
