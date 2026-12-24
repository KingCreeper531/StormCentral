import sys,json; sys.path.insert(0,"code"); from score import *
F=json.load(open("data/exam.json"))["frames"]
for nm,q in(("May to September",lambda m:5<=m<=9),("October to April",lambda m:not 5<=m<=9)):
    G=[f for f in F if q(int(f["id"][2:4]))]; print("\n#####",nm); report([moment(f["id"],"maps/E",["v2"]) for f in G],[f["case"] for f in G],["v2"],(5,15),True,lambda s:print(s) if not any(k in s for k in("km","after ours","storms, ")) or "within" in s else None)
