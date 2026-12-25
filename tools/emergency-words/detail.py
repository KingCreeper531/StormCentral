from count import *
live=~a.ended&~a.testmsg; now=live&(a.truth=="now"); R=load("A"); B=load("B")
pg,ni=R["page and web push"],R["Android night alarm"]
print(pd.DataFrame({"real":a[now].groupby("year").size(),"page missed":a[now&~pg[0]].groupby("year").size(),"night missed":a[now&~ni[0]].groupby("year").size(),"page false":a[live&~now&pg[1]].groupby("year").size()}).fillna(0).astype(int).T.to_string())
g=pd.DataFrame({"real":a[now].groupby("office").size(),"page":a[now&~pg[0]].groupby("office").size(),"night":a[now&~ni[0]].groupby("office").size()}).fillna(0).astype(int).sort_values("night",ascending=False); print(g.head(25).T.to_string()); print("offices with a real one",len(g),"night missed at",(g.night>0).sum(),"page",(g.page>0).sum())
from msgs import split
rec=now&(a.year>=2020)&(~pg[0]|~ni[0])
print("\nSINCE 2020 missed by page or night:",rec.sum())
import re
for i,r in a[rec].iterrows():
    b,rest,h,ins,t=split(r.text); u=re.sub(r"\s+"," ",r.text); m=re.search(r"(?:TORNADO|FLOOD)(?: WARNING)?\W+EMERGENC\w+|EMERGENCY FLOODING|AN EMERGENCY",u,re.I) or re.search("PUBLIC EMERGENCY|EMERGENCY",u,re.I)
    print(i,r.pil,r.year,r.vtec[:24],"P" if not pg[0][i] else "-","N" if not ni[0][i] else "-","own" if m and m[0].upper() in re.sub(r"\s+"," ",rest).upper() else "HEADLINE ONLY",t.get("flashFloodDamageThreat",t.get("tornadoDamageThreat")),"|",u[max(0,m.start()-60):m.end()+80] if m else "")
