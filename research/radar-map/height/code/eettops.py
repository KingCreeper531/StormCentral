"""The tops the radars work out themselves (EET, Level III) at the airport radar moments: for each 4 km square the value of every radar in reach. -> ../data/tops_eet.npz"""
import sys,json,math; sys.path.insert(0,"."); from s3 import *; import l3p,numpy as np
from concurrent.futures import ThreadPoolExecutor
Z=dict(np.load("../data/tops_noaa.npz")); L=json.load(open("../data/list_tops.json")); RS={r[0]:r for r in json.load(open("../../stick/radars.json"))}; KA=4/3*6371.
def cells(at):                       # middles of 5 x 5 points in each 4 km square; the product's grid is flat around the radar
    k=np.arange(116); y=(58-k-.5)*4; x=(k-57.5)*4; o=np.array([-1.6,-.8,0,.8,1.6]); Y=(y[:,None]+o).ravel(); X=(x[:,None]+o).ravel(); la=at[0]+Y[:,None]/111.2; LA=np.repeat(la,X.size,1); LO=at[1]+X[None,:]/(111.2*np.cos(np.radians(LA))); return LA,LO
def polar(la0,lo0,LA,LO):
    p1=math.radians(la0); p2=np.radians(LA); dl=np.radians(LO-lo0); a=np.sin((p2-p1)/2)**2+math.cos(p1)*np.cos(p2)*np.sin(dl/2)**2; return 12742*np.arcsin(np.sqrt(a)),(np.degrees(np.arctan2(np.sin(dl)*np.cos(p2),math.cos(p1)*np.sin(p2)-math.sin(p1)*np.cos(p2)*np.cos(dl)))+360)%360
def block(v): return v.reshape(116,5,116,5).max((1,3))
if __name__=="__main__":
    out={}
    def one(i):
        T=dt.datetime.strptime(L[i]["meta"]["time"],"%Y-%m-%dT%H:%M:%SZ"); LA,LO=cells(Z[i+"|at"]); r=[]
        for s in L[i]["meta"]["radars"]:
            if s not in RS: continue
            c=[(abs((dt.datetime.strptime(k[-19:],"%Y_%m_%d_%H_%M_%S")-T).total_seconds()),k) for h in {T-dt.timedelta(minutes=8),T+dt.timedelta(minutes=8)} for k,m,z in ls(L3,f"{s[1:]}_EET_{h:%Y_%m_%d_%H}")]
            if not c or min(c)[0]>420: continue
            try: d=l3p.read(get(L3+"/"+min(c)[1]))
            except ValueError: continue
            D,A=polar(d["lat"],d["lon"],LA,LO); g=D.astype(int); v=np.where(g<d["D"].shape[1],d["D"][A.astype(int)%360,np.clip(g,0,d["D"].shape[1]-1)],0); k=np.where((v&127)>1,(v&127)-2.,0)*.3048; r.append((s,block(k),D[2::5,2::5]))
        return i,r
    with ThreadPoolExecutor(5) as ex:
        for i,r in ex.map(one,[i for i,x in L.items() if x["meta"]]):
            if r: out[i+"|v"]=np.array([x[1] for x in r],np.float32); out[i+"|d"]=np.array([x[2] for x in r],np.float32)
            print(i,[x[0] for x in r],flush=True)
    np.savez_compressed("../data/tops_eet.npz",**out)
