"""<frame>.bin -> ../maps/safe/<frame>.npz (ours) and ../maps/safe+est/<frame>.npz (with the estimate, 6 dBZ), 0.005 degrees, for the stick"""
import sys,os,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); f,b=sys.argv[1:3]
v=np.fromfile(b,np.uint8).reshape(7000,14000); a=np.fromfile(b+".age",np.uint8).reshape(350,700).astype(np.uint16)*5; h=np.fromfile(b+".h","<f4").reshape(350,700); e=np.fromfile(b+".est",np.uint8).reshape(3500,7000)
def save(d,v,**k): o=H+f"/../maps/{d}/"; os.makedirs(o,exist_ok=True); np.savez_compressed(o+f+".tmp.npz",v=v,lat0=55-.0025,lon0=-130+.0025,dlat=.005,dlon=.005,age=a,**k); os.replace(o+f+".tmp.npz",o+f+".npz"); return os.path.getsize(o+f+".npz")/1e6
m=save("safe",v,h=h.astype(np.float16)); E=np.repeat(np.repeat(e,2,0),2,1)>0; w=v.copy(); w[E&((v==0)|(v==255)|(v<76))]=78; m2=save("safe+est",w,est=np.packbits(e)); os.replace(b+".pts",H+f"/../maps/safe/{f}.pts.json"); print(f,"%.1f + %.1f MB"%(m,m2),"covered %.2f, echo %.3f, estimate on %.3f"%((v!=255).mean(),((v>0)&(v<255)).mean(),E.mean()),flush=True)
