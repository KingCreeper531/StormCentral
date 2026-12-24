"""All files of the country for a busy stretch, with the second each was there. -> replay/files + replay/index.json"""
import sys,json,os; sys.path.insert(0,"code"); from net import *; from concurrent.futures import ThreadPoolExecutor
A,B=dt.datetime(2025,6,18,21,15),dt.datetime(2025,6,18,23,25); R=[r[0][1:] for r in json.load(open("data/radars.json"))]; HID=set(json.load(open("data/hid.json"))); os.makedirs("replay/files",exist_ok=True)
J=[(c,p,h) for c in R for p in("N0B","N0H","N0C","EET","N1B","N1H")+(("NAB","NBB","N2B","N3B") if c in HID else ()) for h in(21,22,23)]
def l(a): c,p,h=a; return [(k,m.replace(tzinfo=dt.timezone.utc).timestamp()*1000,z) for k,m,z in ls(L3,f"{c}_{p}_2025_06_18_{h:02d}") if A<=ktime(k)<=B]
with ThreadPoolExecutor(30) as ex:
    F=[x for r in ex.map(l,J) for x in r]; print(len(F),"files, GB",sum(x[2] for x in F)/1e9,flush=True)
    def g(x):
        f="replay/files/"+x[0]
        if not os.path.exists(f): b=get(L3+"/"+x[0]); open(f,"wb").write(b)
    list(ex.map(g,F))
json.dump(sorted(F),open("replay/index.json","w")); print("done")
