"""Pictures for the owner from the new moments: maps side by side, state lines, stations. Based on reach/code/shot.py.
python3 shot.py <frame> <south,north,west,east> <out.png> <title> <foot line> <name=kind> ...   kind: base, hsr, or a folder of proof/maps (B+est: the estimate is hatched)"""
import sys,os,json,numpy as np; H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../stick-proof/code"); sys.path.insert(0,H+"/../../reach/code"); import stick as K
from look import C; from PIL import Image,ImageDraw,ImageFont; import datetime as dt
T=json.load(open("$REPO/shorts/vendor/states-10m.json")); sx,sy=T["transform"]["scale"]; tx,ty=T["transform"]["translate"]; ARC=[]
for a in T["arcs"]: p=np.cumsum(np.array(a),0).astype(float); ARC.append(np.c_[p[:,0]*sx+tx,p[:,1]*sy+ty])
F=lambda n,b=True: ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf"%("-Bold" if b else ""),n)
f=[x for x in K.frames("all") if x["id"]==sys.argv[1]][0]; s,n,w,e=[float(x) for x in sys.argv[2].split(",")]; W=int(os.environ.get("W","900")); M=lambda la: np.log(np.tan(np.pi/4+np.radians(la)/2)); hh=int(W*(M(n)-M(s))/np.radians(e-w)); t=K.truth(f)
y=(np.arange(hh)+.5)/hh; la=np.degrees(2*np.arctan(np.exp(M(n)-y*(M(n)-M(s))))-np.pi/2); lo=w+(np.arange(W)+.5)/W*(e-w); LA,LO=np.repeat(la,W),np.tile(lo,hh); xy=lambda a,b:((b-w)/(e-w)*W,(M(n)-M(a))/(M(n)-M(s))*hh); NM=json.loads(os.environ.get("PLACES","[]"))
P=[a.split("=") for a in sys.argv[6:]]; top=112; im=Image.new("RGB",(W*len(P)+12*(len(P)-1),top+hh+104),(12,12,14)); d=ImageDraw.Draw(im); N={}
for i,(nm,k) in enumerate(P):
    v=K.load("noaa:"+k if k in("base","hsr") else H+f"/../maps/{k}/{{frame}}.npz",f).at(LA,LO).reshape(hh,W); z=np.nan_to_num(K.dbz(v),nan=-99); a=np.full((hh,W,3),30.); q=z>=5; a[q]=C[np.clip((z[q]//5).astype(int)-1,0,14)]; E=np.zeros((hh,W),bool)
    if k=="B+est": u=K.load(H+"/../maps/B/{frame}.npz",f).at(LA,LO).reshape(hh,W); E=(v==78)&(u!=78); Y,X=np.mgrid[0:hh,0:W]; a[E]=(44,58,66); a[E&((X+Y)%8<2)]=(150,190,205)
    t0=Image.fromarray(a.astype(np.uint8)); g=ImageDraw.Draw(t0)
    for r in ARC:
        if r[:,0].max()<w or r[:,0].min()>e or r[:,1].max()<s or r[:,1].min()>n: continue
        g.line([xy(b,c) for c,b in r],fill=(150,150,155),width=1)
    c=[0,0,0]
    for a1,b1,wet,ok in [] if os.environ.get("NOSTA") else zip(t["lat"],t["lon"],t["wet"],np.ones(len(t["wet"]))):
        if not(s<a1<n and w<b1<e): continue
        x0,y0=xy(a1,b1); j0,i0=min(hh-1,int(y0)),min(W-1,int(x0)); hit=z[j0,i0]>=5 or E[j0,i0]; c[2]+=hit and not wet
        if wet: c[0]+=1; c[1]+=bool(hit); R=7; g.ellipse([x0-R,y0-R,x0+R,y0+R],fill=(255,255,255) if hit else (255,60,60),outline=(0,0,0),width=2)
    for a1,b1,tt in NM: x0,y0=xy(a1,b1); g.text((x0+8,y0-12),tt,font=F(20),fill=(255,255,255),stroke_width=3,stroke_fill=(0,0,0))
    N[k]=c; im.paste(t0,(i*(W+12),top)); d.text((i*(W+12)+12,64),nm+(f": {c[1]} of {c[0]} rainy stations seen, {c[2]} false" if c[0] else ""),font=F(22),fill=(240,240,240))
T0=dt.datetime.fromisoformat(f["time"][:-1])-dt.timedelta(hours=float(os.environ.get("OFF","5"))); d.text((12,12),sys.argv[4]+", "+T0.strftime("%b %-d, %Y, %-I:%M %p ")+os.environ.get("TZN","Eastern"),font=F(34),fill=(255,255,255))
d.text((12,top+hh+16),("" if os.environ.get("NOSTA") else "White dot: rain or snow at the station, and the map shows it. Red dot: rain or snow there, but the map is empty. ")+("Hatched: only an estimate, no radar beam is low enough." if any(k=="B+est" for _,k in P) else ""),font=F(23,False),fill=(215,215,215)); d.text((12,top+hh+54),sys.argv[5],font=F(23,False),fill=(215,215,215)); im.save(sys.argv[3]); print(im.size,N)
