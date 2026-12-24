"""Frozen rain total: python3 rain_exam.py practice|exam"""
import sys; sys.path.insert(0,"."); from rain_score import *
P1,P2,RO="MultiSensor_QPE_24H_Pass1","MultiSensor_QPE_24H_Pass2","RadarOnly_QPE_24H"; F=dict(L=40,a=.25,near=16,nug=.6); out=[]
for day,s in json.load(open(G+"days.json")):
    if s!=sys.argv[1]: continue
    d=load(day); at=np.flatnonzero(d["test"]); use=np.flatnonzero(~d["test"]); g=d["g"][at]; o=d["ours"]; N=d["N"]
    m={"ours, radar only":o[at],"NOAA radar only":N[RO][at],"NOAA + gauges, 1st":N[P1][at],"NOAA + gauges, 2nd":N[P2][at],"gauges only":gauges_only(d,use,at),"ours + gauges":krige(d,o,use,at,**F),"ours+NOAA radar + gauges":krige(d,(o+N[RO])/2,use,at,**F),"ours+NOAA both + gauges":krige(d,(o+N[RO]+N[P2])/3,use,at,**F),"NOAA 2nd + gauges":krige(d,N[P2],use,at,**F)}
    k=np.any([v>=.05 for v in m.values()],0)|(g>=.05); out.append((day,g[k],{n:v[k] for n,v in m.items()})); print(day,"places",len(d["g"]),"checked",int(k.sum()),"wet",int((g>=.01).sum()),"thrown out",d["bad"],"gaps",d["gap"],flush=True)
table(out)
