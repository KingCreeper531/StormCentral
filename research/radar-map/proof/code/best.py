"""Places in the new moments where ours is most ahead / behind of the better NOAA map, by stations (box 4 x 6 degrees)."""
import sys,os; B=os.path.normpath(os.path.dirname(os.path.abspath(__file__))+"/../.."); sys.argv=[sys.argv[0],"stick-proof","practice","line","ours="+B+"/proof/maps/B+est/{frame}.npz"]
import io,contextlib; src=open(B+"/proof/code/own.py").read().split("ci=lambda")[0]
with contextlib.redirect_stdout(io.StringIO()): exec(src)
o=[]
for f,wet,V,la,lo,cl in rows:
    for a in np.arange(25,46,1.):
        for b in np.arange(-125,-70,1.5):
            m=(la>=a)&(la<a+4)&(lo>=b)&(lo<b+6)
            if (m&wet).sum()<8: continue
            r={n:int(((V[n][m]>=5)==wet[m]).sum()) for n in N}; w={n:int((V[n][m&wet]>=5).sum()) for n in N}; o.append((r["ours"]-max(r["NOAA base"],r["NOAA hsr"]),f["id"],a,b,int((m&wet).sum()),int((m&~wet).sum()),w,r))
o.sort(key=lambda x:-x[0]); [print(x) for x in o[:14]]; print("..."); [print(x) for x in o[-10:]]
