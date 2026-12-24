import sys,json,os,itertools; sys.path.insert(0,"."); from rain_score import *
D=[load(d,h) for h in (1.5,) for d,s in json.load(open(G+"days.json")) if s=="practice" and os.path.exists(G+f"daa_{d}.npz") and os.path.exists(G+f"{d}.json")]; print(len(D),"days")
def err(f): 
    e=[]; 
    for d in D: at=np.flatnonzero(d["test"]); use=np.flatnonzero(~d["test"]); v=f(d,use,at); g=d["g"][at]; k=(g>=.05)|(v>=.05)|(d["N"]["MultiSensor_QPE_24H_Pass2"][at]>=.05); e+=[np.abs(v-g)[k]*MM]
    return np.concatenate(e).mean(),np.sqrt((np.concatenate(e)**2).mean())
P1,P2,RO="MultiSensor_QPE_24H_Pass1","MultiSensor_QPE_24H_Pass2","RadarOnly_QPE_24H"
B={"ours":lambda d:d["ours"],"noaaRO":lambda d:d["N"][RO],"mix":lambda d:np.sqrt((d["ours"]+.02)*(d["N"][RO]+.02))-.02,"mean":lambda d:(d["ours"]+d["N"][RO])/2,"p2":lambda d:d["N"][P2],"p2mean":lambda d:(d["ours"]+d["N"][P2]*2)/3}
print("pass2","%.3f %.3f"%err(lambda d,u,a:d["N"][P2][a]))
for b in ("ours","mean","p2"):
    for L,n,nug,a in ((30,16,.3,.1),(60,16,.3,.1),(120,16,.3,.1),(60,16,.6,.1),(120,16,.6,.1),(120,16,.6,.25),(60,16,.6,.25),(200,24,.6,.25)): print(b,L,n,nug,a,"%.3f %.3f"%err(lambda d,u,at:krige(d,B[b](d),u,at,L,a,n,nug)),flush=True)
