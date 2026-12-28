exec(open("an.py").read().split("def table")[0])
for ms in (["feb","feb5"],["dec"]):
    L=[c for m in ms for c in load(m) if c["pl"] and not c["ice"] and (c["temp"] is None or c["temp"]<=2) and c["pr"] is not None]; print(ms,"anything",rate(L,anyf),"FZ or PL",rate(L,ice)); D=[c for c in L if c["pr"]<.1]; print("  dry",rate(D,anyf),rate(D,ice))
