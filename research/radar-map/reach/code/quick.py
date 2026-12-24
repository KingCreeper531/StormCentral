import os; os.environ["OMP_NUM_THREADS"]="1"; os.environ["OPENBLAS_NUM_THREADS"]="1"
import pickle; from lab2 import *
class Obj: pass
class Q(Lab):
    def __init__(s,name):
        d=pickle.load(open(H+f"/../data/{name}.pkl","rb")); s.__dict__.update({k:d[k] for k in("M","cols","y","fi","st","case","cut","w","v1")}); s.FR=[]
        for i,f in enumerate(d["f"]): x=Obj(); x.f=f; x.id=d["ids"][i]; x.ns=d["ns"][i]; x.n=d["n"][i]; x.la=d["la"][i]; x.lo=d["lo"][i]; x.noaa=d["noaa"][i]; s.FR.append(x)
        s.S=Score(s.FR)
