import sys; sys.argv=["x"]; exec(open("rain_tune.py").read().split('print("pass2"')[0])
print("pass2","%.3f %.3f"%err(lambda d,u,a:d["N"][P2][a])); print("ours alone %.3f %.3f"%err(lambda d,u,a:d["ours"][a]),"noaa radar only %.3f %.3f"%err(lambda d,u,a:d["N"][RO][a]),"mean of both %.3f %.3f"%err(lambda d,u,a:B["mean"](d)[a]))
B["all3"]=lambda d:(d["ours"]+d["N"][RO]+d["N"][P2])/3
for b in ("ours","mean","all3"):
    for L,n,nug,a in ((40,16,.6,.25),(25,16,.6,.25),(40,16,.6,.5)): print(b,L,n,nug,a,"%.3f %.3f"%err(lambda d,u,at:krige(d,B[b](d),u,at,L,a,n,nug)),flush=True)
