import pandas as pd,re
q=pd.read_pickle("q.pkl")
def up(t): return re.sub(r"\s+"," ",t.upper())
HAZ=re.compile(r"(?:TORNA[DG]O|FLOOD(?:ING)?)(?: WARNING)?[\s.-]*EMERGENC(?:Y|IES)|(?<!STATE OF )(?<!CIVIL )EMERGENCY,? (?:FLASH )?FLOODING|AN EMERGENCY[!.]|AN EMERGENCY FOR|EMERGENCY AREA|EMERGENCY SITUATION|EMERGENCY CONDITIONS|EMERGENCY THREAT|EMERGENCY LEVEL|PUBLIC EMERGENCY")
q["up"]=q.text.map(up)
q["cat"]=q.up.str.contains(r"DAMAGE THREAT\.\.\.CATASTROPHIC")
q["test"]=q.vtec.str.contains(r"^T\.|;T\.")|q.up.str.contains(r"THIS IS (?:ONLY )?A TEST|TEST (?:MESSAGE|TORNADO|STATEWIDE)|TORNADO DRILL|\bDRILL\b")
q["act"]=q.vtec.str.findall(r"\.(NEW|CON|EXA|EXT|EXB|UPG|CAN|EXP|COR|ROU)\.").str.join("+")
c=q[q.up.str.contains(HAZ)|q.cat].copy()
print(len(c),c.act.value_counts().to_dict(),"cat",c.cat.sum(),"test",c.test.sum())
PDS=re.compile(r"(?:TAKE )?IMMEDIATE TORNADO PRECAUTIONS[.!] THIS IS AN EMERGENCY SITUATION")
c["left"]=c.up.str.replace(PDS,"",regex=True)
onlypds=~c.left.str.contains(HAZ)&~c.cat
END=r"\b(?:NO LONGER|CANCEL\w*|EXPIR\w*|ENDED|END|LIFTED|DOWNGRAD\w*|REPLAC\w*|IS OVER|ALLOWED TO|HAS MOVED|DIMINISH\w*|WEAKENED|PREVIOUS\w*|PRIOR|MAY|WILL|WOULD|LIKELY|POTENTIAL|POSSIBLE|REQUEST\w*|IF|FOLLOWED|NEARBY|WHERE|UNDER|ELSEWHERE|EVENT|SHOULD|COULD|NOT|WAS|WERE|HOWEVER|ALTHOUGH|THOUGH|NOTE|ALSO|AREA|AREAS|FURTHER|OUTSIDE|SITUATION)\b"
def sents(t):
    t=re.sub(r"\bST\.","ST",t); out=[]
    for m in re.finditer(HAZ,t):
        a=max(t.rfind(x,0,m.start()) for x in (". ","...","! ","* ","&& "))+1; a=max(a,m.start()-160,0)
        e=min([x for x in (t.find(". ",m.end()),t.find("...",m.end()),t.find("! ",m.end())) if x>0]+[m.end()+160])
        out.append(t[a:e].strip(" .*!"))
    return list(dict.fromkeys(out))
c["sents"]=c.left.map(sents)
START=re.compile(r"^(?:THIS IS (?:NOW )?)?(?:AN? )?(?:TORNADO|FLASH FLOOD) EMERGENCY\b")
c["good"]=c.sents.map(lambda v:[x for x in v if START.search(x) and not re.search(END,re.sub(r"THIS IS A PARTICULARLY.*","",x))])
c["bad"]=c.sents.map(lambda v:[x for x in v if re.search(END,x) and not re.match(r"^(?:THIS IS (?:NOW )?)?(?:AN? )?(?:TORNADO|FLASH FLOOD) EMERGENCY FOR",x)])
c["easy"]=(c.good.str.len()>0)&(c.bad.str.len()==0)&~c.test&~c.act.str.contains("CAN|EXP|UPG")&(c.vtec!="")
c["onlypds"]=onlypds
c["tagonly"]=c.cat&~c.easy&(c.sents.str.len()==0)&~c.test&~c.act.str.contains("CAN|EXP|UPG")
r=~c.easy&~c.onlypds&~c.tagonly
print("easy",c.easy.sum(),"standing sentence only",onlypds.sum(),"tag only",c.tagonly.sum(),"to read",r.sum())
c.to_pickle("c.pkl")
