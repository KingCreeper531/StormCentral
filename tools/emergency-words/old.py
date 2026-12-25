import glob,re,pandas as pd
import texts as T
from people import PEOPLE
_g=glob.glob; T.glob.glob=lambda p:_g("rawold/*.txt")
T.WORD=re.compile(r"emergenc(?:y|ies)",re.I)
x=T.rows(); x["u"]=x.text.map(lambda t:re.sub(r"\s+"," ",t.upper())); x["kind"]=x.file.str.extract(r"(TOR|SVS|FFW|FFS)-MERG")[0]; x["year"]=x.file.str.extract(r"(\d{4})-\d\d-\d\d")[0].astype(int)
def odd(u): 
    return [u[max(0,m.start()-90):m.end()+110] for m in re.finditer(r"EMERGENC(?:Y|IES)",u) if re.search(r"(?:TORNADO|FLOOD(?:ING)?)\s+(?:WARNING )?$",u[:m.start()]) or not re.match(PEOPLE,u[m.start():])]
x["odd"]=x.u.map(odd); k=x[x.odd.str.len()>0]; x.to_pickle("old.pkl"); print(len(x),len(k),k.kind.value_counts().to_dict())
seen={}
for i,r in k.iterrows():
    for o in r.odd:
        key=re.sub(r"[\d]+","#",o[60:130]); 
        if key in seen: seen[key][1]+=1; continue
        seen[key]=[f"{i} {r.pil} {r.year} s{r.seg} {r.vtec[:18]} | {o}",1]
print(len(seen))
for v in seen.values():
    if not re.search(r"REAL EMERGENCY|ACTUAL EMERGENCY|STATE OF EMERGENCY|UNLESS|EMERGENCY AND PRACTICE",v[0]): print(v[1],v[0])
