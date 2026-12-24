"""Where moving works and where it can't: a scan moved ahead 10 minutes beside what the radar really saw then. python3 pic2.py out.png  (or: find <event> <site>)"""
import sys,datetime as dt; from fl import *; from PIL import Image,ImageDraw,ImageFont
N=800; half=90.
def grids(cx,cy): a=(np.arange(N)+.5)/N*2*half-half; X,Y=np.meshgrid(a+cx,-a+cy); return X,Y
C=[(5,(64,120,140)),(10,(70,150,170)),(15,(60,120,200)),(20,(40,190,70)),(25,(30,160,50)),(30,(20,125,35)),(35,(250,235,60)),(40,(235,180,40)),(45,(250,130,30)),(50,(225,40,35)),(55,(180,20,25)),(60,(225,60,210)),(65,(150,90,220))]
def paint(v):
    im=np.zeros((N,N,3),np.uint8)+np.array([18,22,30],np.uint8)
    for d,c in C: im[v>=d]=c
    return im
def pair(e,site,k,mins=10,cx=0,cy=0):
    q=e.of(site); s=q[k]; t=min(q,key=lambda t:abs(t["t"]-s["t"]-60*mins)); X,Y=grids(cx,cy); g=lambda z,M,d:np.nan_to_num(np.maximum(db(at_xy(z,*back(M,X,Y,d))),-99),nan=-99); return s,t,g(s,motion(s,"field"),t["t"]-s["t"]),g(t,None,0)
if sys.argv[1]=="find":
    e=Ev(H+"/ev/"+sys.argv[2]+".npz"); q=e.of(sys.argv[3])
    for k,s in enumerate(q):
        if not s["motion"].get("old") or s["t"]+600>q[-1]["t"]+60: continue
        s,t,A,B=pair(e,sys.argv[3],k); f=lambda z:int((z>=40).sum()*(2*half/N)**2); print(k,dt.datetime.fromtimestamp(s["t"],dt.timezone.utc).strftime("%H:%M:%S"),"%.1f min"%((t["t"]-s["t"])/60),"40+ km2 moved",f(A),"really",f(B),"both",int(((A>=40)&(B>=40)).sum()*(2*half/N)**2))
    sys.exit()
F=lambda s,b=False:ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans"+("-Bold" if b else "")+".ttf",s); top=130; cap=130; W=2*N+60; HH=top+2*(N+cap)+90; im=Image.new("RGB",(W,HH),(245,246,248)); d=ImageDraw.Draw(im); INK=(20,24,32); SUB=(70,76,90)
d.text((20,18),"Moving a scan ahead about 10 minutes: where it works, and where it can't",font=F(36,True),fill=INK); d.text((20,68),"Our map's scans, one radar each. White line: where 40 dBZ and more really was then (smoothed).",font=F(25),fill=SUB)
CASES=json.load(open(H+"/pic2.json"))
for r,(ev,site,k,place,tzh,tzn,cx,cy,good) in enumerate(CASES):
    e=Ev(H+"/ev/"+ev+".npz"); s,t,A,B=pair(e,site,k,10,cx,cy); L=lambda x:(lambda q:f"{q:%b} {q.day}, {q.year}, "+f"{q:%I:%M %p}".lstrip("0")+" "+tzn)(dt.datetime.fromtimestamp(x+tzh*3600,dt.timezone.utc)); S=B.copy()
    for _ in range(3): S=(S+np.roll(S,1,0)+np.roll(S,-1,0)+np.roll(S,1,1)+np.roll(S,-1,1))/5
    m=S>=40; ed=m&~(np.roll(m,1,0)&np.roll(m,-1,0)&np.roll(m,1,1)&np.roll(m,-1,1)); fat=ed.copy()
    for a in(-1,0,1):
        for b in(-1,0,1): fat|=np.roll(np.roll(ed,a,0),b,1)
    y=top+r*(N+cap); d.text((20,y),f"{place}, {L(t['t'])} (radar K{site})",font=F(30,True),fill=INK); mins=(t["t"]-s["t"])/60; f=lambda z:(z>=40).sum()*(2*half/N)**2; p=paint(A); p[fat]=(255,255,255)
    d.text((20,y+42),f"Estimate: the scan {mins:.0f} min before, moved along",font=F(26),fill=SUB); d.text((40+N,y+42),"What the radar really saw at that time",font=F(26),fill=SUB); im.paste(Image.fromarray(p),(20,y+80)); im.paste(Image.fromarray(paint(B)),(40+N,y+80)); print(place,mins,"40+ km2 estimated %.0f, really %.0f, in both %.0f"%(f(A),f(B),((A>=40)&(B>=40)).sum()*(2*half/N)**2))
x=20; y=HH-58
for dd,c in C: d.rectangle((x,y,x+62,y+22),fill=c); d.text((x+4,y+25),str(dd),font=F(20),fill=(40,46,60)); x+=62
d.text((x+16,y-2),f"dBZ     each square is {2*half:.0f} km wide",font=F(23),fill=(40,46,60)); im.save(sys.argv[1]); print(im.size)
