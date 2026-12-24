"""v1.bin -> maps/v1/<frame>.npz (0.005 degrees)"""
import sys,os,json,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); f,b=sys.argv[1:3]; o=H+"/../maps/v1/"; os.makedirs(o,exist_ok=True)
v=np.fromfile(b,np.uint8).reshape(7000,14000); a=np.fromfile(b+".age",np.uint8).reshape(350,700).astype(np.uint16)*5
np.savez_compressed(o+f+".npz",v=v,lat0=55-.0025,lon0=-130+.0025,dlat=.005,dlon=.005,age=a); os.replace(b+".pts",o+f+".pts.json"); print(f,"%.1f MB"%(os.path.getsize(o+f+".npz")/1e6),"covered %.2f, echo %.3f"%((v!=255).mean(),((v>0)&(v<255)).mean()),flush=True)
