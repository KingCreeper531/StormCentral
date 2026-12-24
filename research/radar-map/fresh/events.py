import json,random,datetime as dt
R=json.load(open("pick.json")); random.seed(7); A=[];B=[]
for t,d,x in R:
    for h,(n,z) in x.items():
        if n>=40 and z>=90000: A.append((t,d,int(h)))
        elif n<=12 and z>=105000: B.append((t,d,int(h)))
print(len(A),len(B)); 
def draw(L,n,out,ms=2,md=2):
    random.shuffle(L)
    for t,d,h in L:
        if sum(o[0]==t for o in out)>=ms or sum(o[1]==d for o in out)>=md: continue
        out.append((t,d,h)); n-=1
        if n<=0: break
    return out
E=draw(A,32,[],2,2); F=draw([b for b in B if b[1][5:7] in("11","12","03","10")],16,[],2,2)
days=sorted({e[1] for e in E+F}); part={d:("tune" if i%2==0 else "test") for i,d in enumerate(days)}
o=[dict(id=f"{t}-{d[2:].replace('-','')}-{h:02d}",tdwr=t,day=d,hour=h,mode=m,set=part[d]) for L,m in((E,"storms"),(F,"wide")) for t,d,h in L]
json.dump(o,open("events.json","w"),indent=0); print(len(o),sum(x["set"]=="tune" for x in o)); print(*[x["id"]+" "+x["mode"]+" "+x["set"] for x in o],sep="; ")
