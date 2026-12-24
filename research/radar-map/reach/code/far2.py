"""How much of the map has no beam under 3 km, and what the estimate covers (from the .h layer of finished maps). python3 far2.py"""
import glob,os,json,numpy as np; H=os.path.dirname(os.path.abspath(__file__)); from PIL import Image,ImageDraw
T=json.load(open("$REPO/shorts/vendor/states-10m.json")); sx,sy=T["transform"]["scale"]; tx,ty=T["transform"]["translate"]; A=[]
for a in T["arcs"]: p=np.cumsum(np.array(a),0).astype(float); A.append(np.c_[p[:,0]*sx+tx,p[:,1]*sy+ty])
im=Image.new("1",(700,350)); d=ImageDraw.Draw(im)
for q in T["objects"]["nation"]["geometries"]:
    for poly in q["arcs"]: p=np.concatenate([A[i] if i>=0 else A[~i][::-1] for i in poly[0]]); d.polygon([((x+130)/.1,(55-y)/.1) for x,y in p],fill=1)
us=np.array(im); la=55-(np.arange(350)+.5)*.1; k=np.cos(np.radians(la))[:,None]*np.ones((1,700)); lo=-130+(np.arange(700)+.5)*.1; west=np.repeat((lo<-104)[None],350,0)
for p in sorted(glob.glob(H+"/../maps/safe+est/*.npz"))[:1]:
    n=os.path.basename(p)[:-4]; h=np.load(H+f"/../maps/safe/{n}.npz")["h"].astype(float); e=np.unpackbits(np.load(p)["est"])[:3500*7000].reshape(3500,7000).reshape(350,10,700,10).mean((1,3))
    f=lambda m: 100*(k*m).sum()/(k*us).sum(); print(n,"US land, height of the lowest beam above the sea: over 3 km %.1f%%, over 4 km %.1f%%, none %.1f%% | in the West over 3 km %.1f%% of it | estimate drawn on %.2f%% of US land"%(f(us&(h>3)),f(us&(h>4)),f(us&~np.isfinite(h)),100*(k*(us&west&(h>3))).sum()/(k*(us&west)).sum(),f(us*e)))
