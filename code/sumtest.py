"""The summer test, by RULES-SUMMER.md: says for each condition whether it holds. Opened once. python3 code/sumtest.py <set.json> <maps folder>"""
import sys,json,re,subprocess; sys.path.insert(0,"code"); import numpy as np
from score import moment,report,Score
S,D=sys.argv[1:3]; F=json.load(open(S))["frames"]; R=[moment(f["id"],D,["v2"]) for f in F]; case=[f["case"] for f in F]; sc,res=report(R,case,["v2"]); ok=[]
def say(t,b): ok.append(b); print(("HOLDS  " if b else "FAILS  ")+t)
print("\n(a) and (b)"); rg=lambda x:"%+.1f (%+.1f to %+.1f)"%(x[0],*np.percentile(x[1:],[2.5,97.5]))
for cut in(5,15):
    C=np.arange(cut,61,.5); T={n:sc.tab(n,C) for n in("NOAA base","NOAA lowest","v2")}
    for r in("NOAA base","NOAA lowest"):
        q=np.minimum(T["v2"][1][:,0],T[r][1][:,0]); f=lambda m:np.array([np.interp(q[k],T[m][1][k,::-1],T[m][0][k,::-1]) for k in range(len(q))]); e=f("v2")-f(r); say("(a) %d dBZ, rain seen at equally many dry places, ours minus %s: %s"%(cut,r,rg(e)),np.percentile(e[1:],2.5)>0)
    d=res[cut]["v2"]-res[cut]["NOAA base"]; say("(b) %d dBZ, old score, ours minus NOAA base: %s, limit -%d"%(cut,rg(d),1 if cut==5 else 2),d[0]>=-(1 if cut==5 else 2))
run=lambda *a:subprocess.run([sys.executable,*a],capture_output=True,text=True,check=True).stdout
j=run("code/farmjudge.py",D,"v2",S); print("\n"+j); say("no patch of 45+ that NOAA's maps have nothing like",int(re.search(r"anything like it: (\d+)",j)[1])==0); say("cores kept, 98% or more",float(re.search(r"cores kept: ([\d.]+)%",j)[1])>=98)
h=run("code/holes.py",D); print("\n"+h); say("warnings: at most 3 dB weaker, or the storm within 6 km",int(re.search(r"with 6 km around in (\d+)",h)[1])==0)
print("\nRESULT:","our map is used in summer" if all(ok) else "May to September falls back to NOAA's map")
