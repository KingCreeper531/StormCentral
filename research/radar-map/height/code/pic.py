"""Two maps side by side with the storm reports on them, at double size. python3 pic.py hail <case> <our name> <title place> | tor <case> <our name> <place>"""
import sys,json,os; sys.path.insert(0,"."); import numpy as np
from PIL import Image,ImageDraw,ImageFont
F="/usr/share/fonts/opentype/inter/Inter-"; 
def font(s,w="Medium"): return ImageFont.truetype(F+w+".otf",s)
LINES=json.load(open("$REPO/public/vendor/us-county-lines.json"))["geometry"]["coordinates"]
HAIL=[(10,(52,86,120)),(19,(64,150,200)),(25,(80,190,120)),(32,(240,215,80)),(44,(245,150,50)),(51,(230,70,60)),(70,(200,60,170)),(90,(245,240,250))]
ROT=[(.12,(48,78,110)),(.2,(64,140,190)),(.3,(90,190,130)),(.42,(240,215,80)),(.55,(245,140,50)),(.7,(225,60,60)),(.85,(250,235,250))]
def paint(v,scale,back=(18,24,32)):
    o=np.zeros((*v.shape,3),np.uint8); o[:]=back
    for t,c in scale: o[v>=t]=c
    return o
def panel(f,box,pad,scale,reps,label,sub,W,mark):
    n,w,h,wd=box; st=(h+2*pad)/f.shape[0]; k=int(round(pad/st)); f=f[k:f.shape[0]-k,k:f.shape[1]-k]; H=int(W*h/(wd*np.cos(np.radians(n-h/2)))); im=Image.fromarray(paint(f,scale)).resize((W,H),Image.NEAREST); d=ImageDraw.Draw(im); X=lambda lo:(lo-w)/wd*W; Y=lambda la:(n-la)/h*H
    for l in LINES:
        if any(w<=p[0]<=w+wd and n-h<=p[1]<=n for p in l): d.line([(X(p[0]),Y(p[1])) for p in l],fill=(96,108,122),width=2)
    for r in reps:
        x,y=X(r[2]),Y(r[1]); q=9 if len(r)<4 or not isinstance(r[3],(int,float)) else 7+4*r[3]; d.ellipse([x-q,y-q,x+q,y+q],outline=(255,255,255),width=4); d.ellipse([x-q-2,y-q-2,x+q+2,y+q+2],outline=(0,0,0),width=2)
    return im
def sheet(ims,labels,title,sub,scale,names,unit,out):
    W=ims[0].width; H=ims[0].height; g=36; S=Image.new("RGB",(2*W+3*g,H+330),(11,15,20)); d=ImageDraw.Draw(S); d.text((g,26),title,font=font(46,"SemiBold"),fill=(240,244,248)); d.text((g,90),sub,font=font(28),fill=(165,178,192))
    for i,(im,l) in enumerate(zip(ims,labels)): x=g+i*(W+g); d.text((x,146),l[0],font=font(36,"SemiBold"),fill=(240,244,248)); d.text((x,190),l[1],font=font(25),fill=(165,178,192)); S.paste(im,(x,236))
    x=g; y=236+H+26
    for (t,c),nm in zip(scale,names): d.rounded_rectangle([x,y,x+44,y+30],6,fill=c); d.text((x+56,y-1),nm,font=font(25),fill=(205,214,224)); x+=56+int(d.textlength(nm,font=font(25)))+34
    d.text((x+6,y-1),unit,font=font(25),fill=(165,178,192)); S.save(out); print(out,S.size)
if __name__=="__main__":
    kind,cid,name,place=sys.argv[1:5]; W=1180
    if kind=="hail":
        from hail_score import C,field,reps; c=next(c for c in C if c["id"]==cid); A,B=field(c,"noaa"),field(c,name)*float(sys.argv[5] if len(sys.argv)>5 else 1); r=reps(c,.75); t=c["hour"].replace("T"," ")[:16]
        ims=[panel(x,c["box"],.1,HAIL,r,"","",W,None) for x in(A,B)]; sheet(ims,[("NOAA (MRMS MESH)","largest hail in the hour, 1 km"),("Ours, from every beam",sys.argv[6] if len(sys.argv)>6 else "largest hail in the hour, 1 km")],f"Hail size, {place}",f"Hour from {t} UTC. Circles: hail reports from people on the ground, bigger circle = bigger hail ({len(r)} reports).",HAIL,["under 3/4 in","3/4","1","1 1/4","1 3/4","2","2 3/4","3 1/2 and more"],"",f"../pictures/hail_{cid}.png")
    else:
        from tor_score import C,field; c=next(c for c in C if c["id"]==cid); A,B=field(c,"noaa"),field(c,name); q=[np.sort(x.ravel())[::-1] for x in(A,B)]; T=[[(float(s[int(p*len(s))]),col) for p,(z,col) in zip((.06,.03,.015,.0075,.0035,.0015,.0005),ROT)] for s in q]; t=c["hour"].replace("T"," ")[:16]
        ims=[panel(x,c["box"],.1,s,[y[:3] for y in c["tor"]],"","",W,None) for x,s in zip((A,B),T)]; sheet(ims,[("NOAA (MRMS rotation track)","strongest low rotation in the hour"),("Ours, from the low wind scans","strongest low rotation in the hour")],f"Rotation tracks, {place}",f"Hour from {t} UTC. Circles: tornado reports ({len(c['tor'])}). Same share of the map in each color on both.",ROT,["strongest 6%","3%","1.5%","0.75%","0.35%","0.15%","0.05% of the map"],"",f"../pictures/rotation_{cid}.png")
