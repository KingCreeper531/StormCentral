exec(open("an.py").read().split("def table")[0])
import glob
can={l.split(",")[0] for f in glob.glob("m/*-feb.csv")+glob.glob("m/*-dec.csv") for l in open(f) if "FZDZ" in l.split(",")[2]}
print("places that ever reported FZDZ",len(can))
W=lambda c:c["temp"] is None or c["temp"]<=2
for m in("feb","dec","both"):
    C=load(m) if m!="both" else load("feb")+load("dec"); C=[c for c in C if W(c) and c["pr"] is not None]
    for nm,sel in(("FZRA",lambda x:"FZRA" in x["f"]),("FZDZ",lambda x:"FZDZ" in x["f"])):
        for fn,fc in(("dry fc",lambda c:c["pr"]<.1),("all fc",lambda c:True)):
            L=[c for c in C if c["ice"] and sel(c["ice"]) and fc(c)]; Q=[c for c in L if c["p"] in can]
            print(m,nm,fn,"| any place: anything",rate(L,anyf),"ice",rate(L,ice),"| places that can tell FZDZ: anything",rate(Q,anyf),"ice",rate(Q,ice))
        L=[c for c in C if c["ice"] and sel(c["ice"]) and c["pr"]<.1 and c["p"] in can]
        for lo,hi in((0,16),(16,40)): print("    ",lo,hi,"km dry fc, can tell:",rate([c for c in L if lo<=c["ice"]["km"]<hi],anyf),rate([c for c in L if lo<=c["ice"]["km"]<hi],ice))
