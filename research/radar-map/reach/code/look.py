"""Pictures: any maps next to each other. python3 look.py <frame> <south,north,west,east> <out.png> <name=path> ..."""
import sys,os,json,numpy as np; H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../stick-reach/code"); import stick as K
from PIL import Image,ImageDraw,ImageFont
C=np.array([[0,236,236],[1,160,246],[0,0,246],[0,255,0],[0,200,0],[0,144,0],[255,255,0],[231,192,0],[255,144,0],[255,0,0],[214,0,0],[192,0,0],[255,0,255],[153,85,201],[255,255,255]],float)
def pic(g,box,w):
    s,n,we,e=box; h=int(w*(n-s)/((e-we)*np.cos(np.radians((s+n)/2)))); la=np.linspace(n,s,h)[:,None]*np.ones((1,w)); lo=np.linspace(we,e,w)[None]*np.ones((h,1)); v=g.at(la.ravel(),lo.ravel()).reshape(h,w); d=K.dbz(v); im=np.full((h,w,3),24.); im[np.isnan(d)]=(60,52,52); k=np.nan_to_num(d,nan=-99)>=5; im[k]=C[np.clip((d[k]//5).astype(int)-1,0,14)]; return im.astype(np.uint8)
if __name__=="__main__":
    f=[x for r in("stick","stick-reach") for x in json.load(open(H+f"/../../{r}/frames.json"))["frames"] if x["id"]==sys.argv[1]][0]; box=[float(x) for x in sys.argv[2].split(",")]; P=[]
    for a in sys.argv[4:]:
        nm,p=a.split("=")
        if p[:5]=="noaa:" and not os.path.exists(H+f"/../../stick-reach/maps/noaa/{f['id']}.hsr.grib2.gz"): K.R=os.path.normpath(H+"/../../stick")
        P.append((nm,pic(K.load(p,f),box,900)))
    h=P[0][1].shape[0]; im=Image.new("RGB",(900*len(P)+10*(len(P)-1),h+46),(12,12,14)); d=ImageDraw.Draw(im); ft=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",26)
    for i,(nm,a) in enumerate(P): im.paste(Image.fromarray(a),(910*i,46)); d.text((910*i+10,8),nm,font=ft,fill=(240,240,240))
    im.save(sys.argv[3]); print(im.size)
