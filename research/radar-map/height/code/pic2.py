"""Strongest echo and storm tops, NOAA's and ours, May 17, 2025, 03:50 UTC, from the playback of the whole country."""
import sys,gzip; sys.path.insert(0,"."); import numpy as np,mrms; from s3 import *; from pic import font,LINES,paint; from PIL import Image,ImageDraw
T=dt.datetime(2025,5,17,3,50); N,W,H,D=40.,-91.,5.,10.; box=(N,W,H,D); w=1180; h=int(w*H/(D*np.cos(np.radians(N-H/2)))); g=36
def ours(n): f=np.frombuffer(gzip.open(f"../data/map_a_13800_{n}.gz").read(),np.uint8).reshape(3500,7000).astype(np.float32); return f[int((55-N)*100):int((55-N+H)*100),int((W+130)*100):int((W+130+D)*100)]
def noaa(p): v,a,o,st=mrms.read(get(MR+"/"+mrms.newest(p,T)[0])); return mrms.cut(v,a,o,st,box)
c=ours("comp"); c=np.where(c>0,c/2-33,-99); t=ours("top")/10/.3048
E=[(5,(40,70,95)),(20,(60,140,190)),(30,(70,180,110)),(40,(235,210,80)),(50,(235,130,50)),(60,(215,55,60)),(65,(240,200,240))]; TT=[(5,(40,58,80)),(15,(52,96,140)),(25,(70,150,190)),(35,(100,195,150)),(45,(240,215,90)),(50,(240,140,60)),(55,(220,60,70)),(60,(245,225,245))]
rows=[("Strongest echo at any height",[noaa("MergedReflectivityQCComposite_00.50"),c],E,"dBZ"),("Storm tops",[noaa("LVL3_HREET_00.50"),t],TT,"thousand feet")]
S=Image.new("RGB",(2*w+3*g,130+2*(h+170)+20),(11,15,20)); d=ImageDraw.Draw(S); d.text((g,24),"Kentucky and the states around it, May 17, 2025, 03:50 UTC (11:50 PM Eastern, May 16)",font=font(42,"SemiBold"),fill=(240,244,248)); d.text((g,82),"NOAA's maps against ours, joined from every beam of every radar, 1 km",font=font(28),fill=(165,178,192)); y=130
for nm,fs,sc,u in rows:
    for i,(f,who) in enumerate(zip(fs,("NOAA (MRMS)","Ours, first version"))):
        im=Image.fromarray(paint(f,sc)).resize((w,h),Image.NEAREST); q=ImageDraw.Draw(im)
        for l in LINES:
            if any(W<=p[0]<=W+D and N-H<=p[1]<=N for p in l): q.line([((p[0]-W)/D*w,(N-p[1])/H*h) for p in l],fill=(84,96,110),width=1)
        x=g+i*(w+g); d.text((x,y),f"{nm}: {who}",font=font(32,"SemiBold"),fill=(240,244,248)); S.paste(im,(x,y+50))
    x=g; yy=y+50+h+20
    for v,col in sc: d.rounded_rectangle([x,yy,x+44,yy+30],6,fill=col); d.text((x+56,yy-1),str(v),font=font(25),fill=(205,214,224)); x+=56+int(d.textlength(str(v),font=font(25)))+34
    d.text((x,yy-1),u+" and more",font=font(25),fill=(165,178,192)); y+=h+170
S.save("../pictures/kentucky_250517.png"); print(S.size)
