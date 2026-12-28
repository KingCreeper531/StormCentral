from an import R,ci
q=[r for r in R if r["th"]<20 and not r["al"]]
for lo,hi,t in((50,60,40.4),(50,60,40.3),(60,99,49.7),(60,99,51.8),(60,99,49.2)):
    print(lo,"over",t,"mph",*[s+" "+ci([r for r in q if r["s"]==s and lo<=r["f"]<hi],lambda r:r["o"]>=t-.6) for s in"AB"])
