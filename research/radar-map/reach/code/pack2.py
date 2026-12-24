"""m.bin -> ../maps/<frame>.npz (0.005 degrees), for the stick"""
import sys,os,json,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); f,b,d=sys.argv[1:4]; o=H+f"/../maps/{d}/"; os.makedirs(o,exist_ok=True)
v=np.fromfile(b,np.uint8).reshape(7000,14000); a=np.fromfile(b+".age",np.uint8).reshape(350,700).astype(np.uint16)*5; h=np.fromfile(b+".h","<f4").reshape(350,700)
np.savez_compressed(o+f+".npz",v=v,lat0=55-.0025,lon0=-130+.0025,dlat=.005,dlon=.005,age=a,h=h.astype(np.float16)); os.replace(b+".pts",o+f+".pts.json"); os.remove(b); os.remove(b+".age"); os.remove(b+".h"); print(f,"%.1f MB"%(os.path.getsize(o+f+".npz")/1e6),"covered %.2f, echo %.3f"%((v!=255).mean(),((v>0)&(v<255)).mean()),flush=True)
