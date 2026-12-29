# one day, start to end, as the job would do it, on a run already opened: load, inputs, chances for all six days; then beside what was counted
import sys,time,os; R="/tmp/claude-0/s/936160445225/scratchpad/sdw/research/severe-days"; sys.argv=[sys.argv[0],"told"]; sys.path.insert(0,R)
t=time.time()
import json,datetime as dt,numpy as np,final,repair,today,resource
from final import line; from learn import lat,lon; from score import climate
J=json.load(open(R+"/today-frozen.json")); clim=climate(final.T["any"],lat,lon,range(2000,2015)); Z=np.load("../paper/all.npz",allow_pickle=True); D=list(Z["days"])
print("ready",round(time.time()-t),"s"); on=np.load("truth.npz")["on"]
for day in (dt.date(2026,6,11),dt.date(2026,3,24)):
    f="/tmp/claude-0/s/936160445225/scratchpad/paper/y"; os.system(f"rm -rf {f}; mkdir {f}"); t=time.time(); today.part(0,1,on,[day],f); a=time.time()-t; repair.FOLDER=f; m=0
    for l in range(2,8):
        q=J["mapped"].get(str(l)); c,o,to=[],None,None
        if q: c=[repair.learn.NAMES.index(n) for n in q["names"]]; o,to=({(int(k[0]),int(k[1])):np.array(v) for k,v in q[x].items()} for x in("own","to"))
        p=line(J["correction"][str(l)],[repair.chances(l,repair.raw([day],l,clim,c,o,to))])[0]; m=max(m,float(np.abs(p-Z["P"][l-2][D.index(str(day))]).max()))
    print(day,"load",round(a),"s, all",round(time.time()-t),"s, largest difference from the counted chances",m,"memory",round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1e6,1),"GB",flush=True)
