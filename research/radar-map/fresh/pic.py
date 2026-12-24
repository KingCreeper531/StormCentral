"""Four maps of one second: the airport radar (the judge), NOAA's map a person could have, ours as scanned, ours moved to that second. python3 pic.py <event> <pick index> <out.png> <place name> <tz hours> <tz name>"""
import sys,datetime as dt; from fl import *; from PIL import Image,ImageDraw,ImageFont
ev,pi,out,place,tzh,tzn=sys.argv[1],int(sys.argv[2]),sys.argv[3],sys.argv[4],int(sys.argv[5]),sys.argv[6]; half=float(sys.argv[7]) if len(sys.argv)>7 else 50.
e=Ev(H+"/ev/"+ev+".npz"); i=e.m["pick"][pi]; z=e.tz[i]; te=z["t"]+8; la,lo=e.m["lat"],e.m["lon"]; N=800; a=(np.arange(N)+.5)/N*2*half-half; X,Y=np.meshgrid(a,-a); ll=lambda x,y:(la+y/111.2,lo+x/111.2/np.cos(np.radians(la+y/111.2)))
cur=[]
for s in e.sites:
    q=[x for x in e.of(s) if x["put"]<=te and te-x["t"]<720]
    if q: cur.append(q[-1])
P=[polar(s,*ll(X,Y)) for s in cur]; own=np.argmin([height(s,k) for s,(k,_) in zip(cur,P)],0)
def ours(way):
    o=np.zeros(X.shape)
    for j,s in enumerate(cur): k,az=P[j]; x,y=back(motion(s,way),k*np.sin(np.radians(az)),k*np.cos(np.radians(az)),te-s["t"]-8); o=np.where(own==j,db(at_xy(s,x,y)),o)
    return np.nan_to_num(o,nan=-99)
n=e.noaa[z["noaa"]["base"]]; A_,O_=ll(X,Y); noaa=np.nan_to_num(db(n["v"][np.round((n["lat0"]-A_)/n["d"]).astype(int),np.round((O_-n["lon0"])/n["d"]).astype(int)]),nan=-99); T=np.nan_to_num(db(gates(z,np.hypot(X,Y),np.degrees(np.arctan2(X,Y))%360)),nan=-99)
C=[(5,(64,120,140)),(10,(70,150,170)),(15,(60,120,200)),(20,(40,190,70)),(25,(30,160,50)),(30,(20,125,35)),(35,(250,235,60)),(40,(235,180,40)),(45,(250,130,30)),(50,(225,40,35)),(55,(180,20,25)),(60,(225,60,210)),(65,(150,90,220))]
def paint(v):
    im=np.zeros((N,N,3),np.uint8)+np.array([18,22,30],np.uint8)
    for d,c in C: im[v>=d]=c
    return im
lv=40; S=T.copy(); 
for _ in range(2): S=(S+np.roll(S,1,0)+np.roll(S,-1,0)+np.roll(S,1,1)+np.roll(S,-1,1))/5
for _ in range(12): S=(S+np.roll(S,2,0)+np.roll(S,-2,0)+np.roll(S,2,1)+np.roll(S,-2,1))/5
m=S>=lv; ed=m&~(np.roll(m,1,0)&np.roll(m,-1,0)&np.roll(m,1,1)&np.roll(m,-1,1)); fat=ed.copy(); fatter=ed.copy()
for r in(1,): 
    for dy in range(-1,2):
        for dx in range(-1,2): fat|=np.roll(np.roll(ed,dy,0),dx,1)
for dy in range(-3,4):
    for dx in range(-3,4): fatter|=np.roll(np.roll(ed,dy,0),dx,1)
F=lambda s,b=False:ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans"+("-Bold" if b else "")+".ttf",s); loc=lambda t:dt.datetime.fromtimestamp(t+tzh*3600,dt.timezone.utc)
top=120; cap=92; W=2*N+60; HH=top+2*(N+cap)+100; im=Image.new("RGB",(W,HH),(245,246,248)); d=ImageDraw.Draw(im); t=loc(te)
d.text((20,20),f"{place}, {t:%b} {t.day}, {t.year}, {t:%I:%M:%S %p} {tzn}".replace(" 0"," "),font=F(38,True),fill=(20,24,32)); d.text((20,70),"What each map could show at that second. Thin line: 40 dBZ and more as the airport radar really saw it.",font=F(25),fill=(70,76,90))
age=[(te-s["t"])/60 for j,s in enumerate(cur) if (own==j).mean()>.05]; ag=f"{min(age):.1f} min" if len(age)==1 else f"{min(age):.1f} to {max(age):.1f} min"
for k,(v,h,s) in enumerate([(T,"The judge: airport radar "+e.m["ev"]["tdwr"],"Its own scan of that second. Our map doesn't use it."),(noaa,"NOAA's map (MRMS base reflectivity)","Newest file there at that second"),(ours("stay"),"Our map, as scanned",f"Scans {ag} old ("+", ".join("K"+s["site"] for j,s in enumerate(cur) if (own==j).mean()>.05)+")"),(ours("field"),"Our map, moved to that second","Same scans, moved along with the storms: an estimate")]):
    x=20+(k%2)*(N+20); y=top+(k//2)*(N+cap); p=paint(v)
    if k: p[fatter]=(18,22,30); p[fat]=(255,255,255)
    im.paste(Image.fromarray(p),(x,y+70)); d.text((x,y+2),h,font=F(30,True),fill=(20,24,32)); d.text((x,y+38),s,font=F(23),fill=(70,76,90))
x=20; y=HH-60
for dd,c in C: d.rectangle((x,y,x+62,y+22),fill=c); d.text((x+4,y+25),str(dd),font=F(20),fill=(40,46,60)); x+=62
d.text((x+16,y-2),f"dBZ     each square is {2*half:.0f} km wide",font=F(23),fill=(40,46,60)); im.save(out); print(out,im.size)
