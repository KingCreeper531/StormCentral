import sys; sys.argv=["x"]
from count import *
from msgs import split
live=~a.ended&~a.testmsg; now=live&(a.truth=="now"); A,B=load("A"),load("B")
pg,ni=A["page and web push"][0],A["Android night alarm"][0]; pB,nB=B["page and web push"][0],B["Android night alarm"][0]
out=["# Every emergency the app missed before the change","",
"One line for each update that was an emergency and wasn't called one: by the page and the push (P), by Android's night alarm (N), or both. "
"Capital letters: also when the headline is read as part of the text; small ones: only because the headline comes in a field of its own, as api.weather.gov sends it. Doubtful ones have a question mark. Since 2007, by office and year.",""]
W=re.compile(r"(?:TORNA[DG]O|FLOOD)(?: WARNING)?\W+EMERGENC(?:Y|IES)|EMERGENCY FLOODING|THIS IS AN EMERGENCY|PUBLIC EMERGENCY",re.I)
n=0
for (o,y),g in a[now&(~pg|~ni)].groupby(["office","year"]):
    out.append(f"**{o} {y}**")
    for i,r in g.iterrows():
        u=re.sub(r"\s+"," ",r.text); h=split(r.text)[2]; m=W.search(u); c=("" if pg[i] else ("p" if pB[i] else "P"))+("" if ni[i] else ("n" if nB[i] else "N"))
        q=u[max(0,m.start()-25):m.end()+75] if m else u[:100]
        out.append(f"- {r.ddhhmm} {r.pil}, {'.'.join(r.vtec.split(';')[0].split('.')[1:6]) or 'no number'}: {c}{'?' if r.doubt else ''} \"{q.strip()}\""); n+=1
    out.append("")
open("missed.md","w").write("\n".join(out)); print(n)
bad=a[now&~ni]; print("night: missed updates",len(bad),"in",bad.event.nunique(),"warnings; page",(now&~pg).sum(),"in",a[now&~pg].event.nunique())
print("night missed even with headline in text",(now&~nB).sum())
import collections
r=[]
for i,x in bad.iterrows():
    u=re.sub(r"\s+"," ",x.text.upper()); m=W.search(u); t=u[m.start()-30:m.end()+40] if m else ""
    r.append("continues" if re.search("EMERGENCY CONTINUES",t) else "remains/is/in effect" if re.search("EMERGENC\w+ (REMAIN|IS|IN EFFECT|STILL)",t) else "flood emergency without flash" if re.search(r"(?<!FLASH )FLOOD EMERG",t) else "a ... emergency for" if re.search(r"\bA (TORNADO|FLASH FLOOD) EMERGENCY",t) else "tornado/flood emergency for in a headline" if re.search("EMERGENCY FOR",t) else "other")
print(collections.Counter(r))
g=a[now&~ni&(a.year>=2020)]; print("since 2020:",len(g),"updates,",g.event.nunique(),"warnings", sorted(g.event.unique()))
# was the same office's emergency called in another warning at about that time?
