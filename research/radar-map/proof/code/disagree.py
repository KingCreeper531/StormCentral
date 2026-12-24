"""Where the two maps disagree, who is right? Counts at the stations. height/venv/bin/python disagree.py <stick> <set> <path>"""
import sys,os; B=os.path.normpath(os.path.dirname(os.path.abspath(__file__))+"/../.."); S,which,mp=sys.argv[1:4]; sys.argv=[sys.argv[0],S,which,"line","ours="+mp]
import io,contextlib; src=open(B+"/proof/code/own.py").read().split("ci=lambda")[0]
with contextlib.redirect_stdout(io.StringIO()) as o: exec(src)
print(o.getvalue().strip())
for n in N[:2]:
    a=b=c=d=0; per=[]
    for f,wet,V,la,lo,cl in rows:
        x,y=V["ours"]>=CUT,V[n]>=CUT; p=((x&~y&wet).sum(),(x&~y&~wet).sum(),(~x&y&wet).sum(),(~x&y&~wet).sum()); a+=p[0];b+=p[1];c+=p[2];d+=p[3]; per.append(p)
    print(f"{n}: only ours shows something: {a} times rain or snow at the station, {b} times dry | only NOAA shows something: {c} times rain or snow, {d} times dry")
print("clear sky and dry, echo shown:",{n:"%.2f%%"%(100*np.sum([(V[n][cl&~wet]>=CUT).sum() for f,wet,V,la,lo,cl in rows])/np.sum([(cl&~wet).sum() for f,wet,V,la,lo,cl in rows])) for n in N})
