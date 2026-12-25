from an import R,ci
for nm,th in(("no thunder forecast",lambda r:r["th"]<20),("thunder 20 % and more",lambda r:r["th"]>=20)):
    print("==",nm)
    for s in"AB":
        q=[r for r in R if r["s"]==s and th(r) and r["b"]>=40]
        for r in q: r["m"]=max(.802*r["n"]+.462*r["b"]-2.506,.7*r["n"]+.3*r["b"])
        mae=lambda k:sum(abs(r[k]-r["o"]) for r in q)/len(q); bias=lambda k:sum(r[k]-r["o"] for r in q)/len(q)
        print(s,len(q),"days",len({r['d'] for r in q}),f"off by: shown {mae('f'):.1f} (mean {bias('f'):+.1f}), mix without the 40 rule {mae('m'):.1f} ({bias('m'):+.1f}), Blend {mae('n'):.1f} ({bias('n'):+.1f})")
        for t in(50,58):
            o=sum(r["o"]>=t-.6 for r in q); print("   ",t,"mph measured",o,*[f"| {n}: said {sum(r[k]>=t for r in q)}, right {sum(r[k]>=t and r['o']>=t-.6 for r in q)}" for n,k in(("shown","f"),("without","m"))])
for s in"AB":
    q=[r for r in R if r["s"]==s and r["th"]<20 and not r["al"]]
    for r in q: r["m"]=max(.802*r["n"]+.462*r["b"]-2.506,.7*r["n"]+.3*r["b"])
    for lo,hi in((45,50),(50,55),(50,99)): x=[r for r in q if lo<=r["m"]<hi]; print(s,"without the rule",lo,hi,len(x),"days",len({r['d'] for r in x}),*[f">={t} {ci(x,lambda r:r['o']>=t-.6)}" for t in(40,45,50)])
