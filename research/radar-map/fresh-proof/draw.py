"""New airport hours for the check of 'moved to now': same rule as events.py, days at least 2 away from every day it used (tuning or test). Drawn before anything is looked at."""
import json,random,datetime as dt
R=json.load(open("../fresh/pick.json")); old=json.load(open("../fresh/events.json")); D={dt.date.fromisoformat(e["day"]) for e in old}; random.seed(20261224); A=[];B=[]
for t,d,x in R:
    if min(abs((dt.date.fromisoformat(d)-u).days) for u in D)<2: continue
    for h,(n,z) in x.items():
        if n>=40 and z>=90000: A.append((t,d,int(h)))
        elif n<=12 and z>=105000 and d[5:7] in("11","12","03","10"): B.append((t,d,int(h)))
print(len(A),len(B),"candidates on",len({a[1] for a in A+B}),"days")
def draw(L,n,out):
    random.shuffle(L)
    for t,d,h in L:
        if sum(o[0]==t for o in out)>=2 or sum(o[1]==d for o in out)>=2: continue
        out.append((t,d,h)); n-=1
        if n<=0: break
    return out
E=draw(A,14,[]); F=draw(B,6,[]); o=[dict(id=f"{t}-{d[2:].replace('-','')}-{h:02d}",tdwr=t,day=d,hour=h,mode=m,set="test") for L,m in((E,"storms"),(F,"wide")) for t,d,h in L]
json.dump(o,open("events.json","w"),indent=0); print(*[x["id"]+" "+x["mode"] for x in o],sep="; ")
