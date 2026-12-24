"""Pictures for the owner: maps next to each other with state lines, stations that had rain, and what is only an estimate hatched.
python3 shot.py <frame> <south,north,west,east> <out.png> <title> <name=path> ...   (path 'safe+est' = ours with the estimate)"""
import sys,os,json,numpy as np; H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../stick-reach/code"); import stick as K
from look import C; from PIL import Image,ImageDraw,ImageFont; import datetime as dt
T=json.load(open("$REPO/shorts/vendor/states-10m.json")); sx,sy=T["transform"]["scale"]; tx,ty=T["transform"]["translate"]; ARC=[]
for a in T["arcs"]: p=np.cumsum(np.array(a),0).astype(float); ARC.append(np.c_[p[:,0]*sx+tx,p[:,1]*sy+ty])
F=lambda n,b=True: ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf"%("-Bold" if b else ""),n)
f=[x for r in("stick","stick-reach") for x in json.load(open(H+f"/../../{r}/frames.json"))["frames"] if x["id"]==sys.argv[1]][0]; s,n,w,e=[float(x) for x in sys.argv[2].split(",")]; W=int(os.environ.get("W","900")); M=lambda la: np.log(np.tan(np.pi/4+np.radians(la)/2)); hh=int(W*(M(n)-M(s))/np.radians(e-w))
K.R=os.path.normpath(H+("/../../stick" if os.path.exists(H+f"/../../stick/maps/noaa/{f['id']}.hsr.grib2.gz") else "/../../stick-reach")); t=K.truth(f)
y=(np.arange(hh)+.5)/hh; la=np.degrees(2*np.arctan(np.exp(M(n)-y*(M(n)-M(s))))-np.pi/2); lo=w+(np.arange(W)+.5)/W*(e-w); LA,LO=np.repeat(la,W),np.tile(lo,hh); xy=lambda a,b:((b-w)/(e-w)*W,(M(n)-M(a))/(M(n)-M(s))*hh)
P=[a.split("=") for a in sys.argv[5:]]; top=112; im=Image.new("RGB",(W*len(P)+12*(len(P)-1),top+hh+66),(12,12,14)); d=ImageDraw.Draw(im)
for i,(nm,p) in enumerate(P):
    q=H+f"/../maps/{p}/{{frame}}.npz" if p in("safe","safe+est","raw") else p; v=K.load(q,f).at(LA,LO).reshape(hh,W); z=np.nan_to_num(K.dbz(v),nan=-99); a=np.full((hh,W,3),30.); k=z>=5; a[k]=C[np.clip((z[k]//5).astype(int)-1,0,14)]
    if p=="safe+est":
        N=np.load(q.format(frame=f["id"])); est=np.unpackbits(N["est"])[:3500*7000].reshape(3500,7000); own=np.nan_to_num(K.dbz(K.load(H+"/../maps/safe/{frame}.npz",f).at(LA,LO)),nan=-99).reshape(hh,W); E=(est[np.clip(((55-LA)/.01).astype(int),0,3499),np.clip(((LO+130)/.01).astype(int),0,6999)].reshape(hh,W)>0)&(own<5)
        Y,X=np.mgrid[0:hh,0:W]; a[E]=(44,58,66); a[E&((X+Y)%8<2)]=(150,190,205)
    t0=Image.fromarray(a.astype(np.uint8)); g=ImageDraw.Draw(t0)
    for r in ARC:
        if r[:,0].max()<w or r[:,0].min()>e or r[:,1].max()<s or r[:,1].min()>n: continue
        g.line([xy(b,c) for c,b in r],fill=(150,150,155),width=1)
    for a1,b1,wet in zip(t["lat"],t["lon"],t["wet"]):
        if wet and s<a1<n and w<b1<e: x0,y0=xy(a1,b1); hit=K.dbz(np.array([v[min(hh-1,int(y0)),min(W-1,int(x0))]]))[0]>=5 or (p=="safe+est" and E[min(hh-1,int(y0)),min(W-1,int(x0))]); R=6; g.ellipse([x0-R,y0-R,x0+R,y0+R],fill=(255,255,255) if hit else (255,60,60),outline=(0,0,0),width=2)
    im.paste(t0,(i*(W+12),top)); d.text((i*(W+12)+12,64),nm,font=F(28),fill=(240,240,240))
T0=dt.datetime.fromisoformat(f["time"][:-1])-dt.timedelta(hours=float(os.environ.get("OFF","5"))); d.text((12,12),sys.argv[4]+", "+T0.strftime("%b %-d, %Y, %-I:%M %p ")+os.environ.get("TZN","Eastern"),font=F(34),fill=(255,255,255))
leg="Every weather station in this picture was dry." if os.environ.get("DRY") else "White dot: a station with rain or snow, and the map shows it. Red dot: rain or snow there, but the map is empty."+(" Hatched: only an estimate, no radar beam is low enough." if any(p=="safe+est" for _,p in P) else ""); d.text((12,top+hh+18),leg,font=F(24,False),fill=(215,215,215)); im.save(sys.argv[3]); print(im.size)
