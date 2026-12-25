import pandas as pd,re
if __name__!="__main__": raise SystemExit
q=pd.read_parquet("segments.parquet"); q["year"]=q.file.str[9:13].astype(int); q["kind"]=q.file.str[:3]
# updates of severe thunderstorm or marine warnings only don't belong here
sv=q.vtec.str.contains(r"\.(?:SV|MA|SQ)\.")&~q.vtec.str.contains(r"\.(?:TO|FF)\.")
q=q[~sv].reset_index(drop=True); print("left",len(q),q.kind.value_counts().to_dict())
PEOPLE=r"EMERGENCY,?[\s.]+(?:MANAG\w*|MGMT|MANGE\w*|MANAE\w*|OFFICIAL\w*|SERVICES?\b|PERSONNEL|RESPON\w*|CREWS?|VEHICLES?|OPERATION\w*|DISPATCH\w*|WORKERS?|AGENC\w*|COORDINATOR\w*|PREPARED\w*|MEDICAL|KITS?|SUPPLIES|LIGHTS?|TELEPHONE|PHONE|CALLS?|ALERT SYSTEM|TEAMS?|RESCUE\w*|SHELTER\w*|DEPARTMENT\w*|COMMUNICATION\w*|SPILLWAY\w*|ACTION|DIRECTOR\w*|STAFF|EVACUAT\w*|ROUTES?|PLANS?|PROCEDURES?|NUMBER|911|BROADCAST|TRAVEL)"
def bits(t):
    t=re.sub(r"\s+"," ",t.upper()); out=[]
    for m in re.finditer("EMERGENCY",t):
        if re.match(PEOPLE,t[m.start():]): continue
        out.append(t[max(0,m.start()-60):m.end()+60])
    return out
q["odd"]=[bits(t) for t in q.text]
q.to_pickle("q.pkl")
o=q[q.odd.str.len()>0]; print("segments with another emergency",len(o),o.kind.value_counts().to_dict(),o.year.value_counts().sort_index().to_dict())
n=lambda s: re.sub(r"\d+","#",s)
k=pd.Series([re.search(r"(?:\S+\s){0,3}\S*EMERGENCY\S*(?:\s\S+){0,2}",n(b[25:-25]))[0] if re.search(r"(?:\S+\s){0,3}\S*EMERGENCY\S*(?:\s\S+){0,2}",n(b[25:-25])) else b for x in o.odd for b in x]).value_counts()
print(len(k)); k.to_csv("contexts.csv"); print(k.head(150).to_string())
