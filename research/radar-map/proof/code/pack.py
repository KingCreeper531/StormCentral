"""<frame>.bin.A/.B/.C + .est -> maps/A, maps/A+est, maps/B, maps/B+est, maps/C as .npz for the stick"""
import sys,os,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); f,b=sys.argv[1:3]
a=np.fromfile(b+".age",np.uint8).reshape(350,700).astype(np.uint16)*5; h=np.fromfile(b+".h","<f4").reshape(350,700); e=np.repeat(np.repeat(np.fromfile(b+".est",np.uint8).reshape(3500,7000),2,0),2,1)>0
def save(d,v): o=H+f"/../maps/{d}/"; os.makedirs(o,exist_ok=True); np.savez_compressed(o+f+".tmp.npz",v=v,lat0=55-.0025,lon0=-130+.0025,dlat=.005,dlon=.005,age=a,h=h.astype(np.float16)); os.replace(o+f+".tmp.npz",o+f+".npz")
for k in "ABC":
    v=np.fromfile(b+"."+k,np.uint8).reshape(7000,14000); 
    if k!="A": save(k,v)
    if k!="C": w=v.copy(); w[E_:=(e&((v==0)|(v==255)|(v<76)))]=78; save(k+"+est",w)
    if k=="A": save(k,v)
print(f,"packed",flush=True)
