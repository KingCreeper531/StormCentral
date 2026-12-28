exec(open("an.py").read().split("def table")[0])
import sys
ice2=lambda c:bool(c["T"]["ice"] or (c["T"]["any"] and re.search("RA|DZ|UP",c["g"]) and c["temp"] is not None and c["temp"]<=0.3))
W=lambda c:c["temp"] is None or c["temp"]<=2
for ms in [x.split("+") for x in sys.argv[1:]]:
    C=[c for m in ms for c in load(m) if c["pr"] is not None and W(c)]
    for nm in("FZRA","FZDZ"):
        for lo,hi in((0,8),(8,16),(0,16),(16,25),(25,40)):
            L=[c for c in C if c["ice"] and nm in c["ice"]["f"] and lo<=c["ice"]["km"]<hi]; D=[c for c in L if c["pr"]<.1]
            print(ms,nm,f"{lo}-{hi}","dry fc: anything",rate(D,anyf),"ice",rate(D,ice2),"| all: ",rate(L,anyf),"ice",rate(L,ice2))
C=[c for c in load("aug") if c["ts"] and c["pr"] is not None and c["pr"]<.1 and c["ts"]["km"]<=16.1]
for lo,hi in((0,15),(15,30),(30,60),(60,76)): print("thunder <=16 km, age",lo,hi,rate([c for c in C if lo<=c["ts"]["age"]<hi],tsv))
print("all",rate(C,tsv))
