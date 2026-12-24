import json; 
r=json.load(open("../data/l2_2025-05-17.json")); out=[]
sec=lambda k:int(k[13:15])*3600+int(k[15:17])*60+int(k[17:19])
for s,v in r.items():
    v=sorted(v); st=[sec(k) for k,z in v]
    for i,(k,z) in enumerate(v):
        end=st[i+1]-5 if i+1<len(v) else st[i]+300
        end=min(end,st[i]+660)
        if 3*3600-420<=end<=4*3600 or (st[i]<=3*3600<end): out.append((end,f"2025/05/17/{s}/{k}",z))
out.sort(); json.dump([[k,z,e] for e,k,z in out],open("../data/hour.json","w")); print(len(out),sum(z for e,k,z in out)/1e9,"GB; in the hour itself",sum(1 for e,k,z in out if e>=10800),sum(z for e,k,z in out if e>=10800)/1e9)
