import re,sys,json
from count import *
# candidate: named in the text or headline, unless that very mention says over, possible, or another's
def make(kind,extra=True):
    haz="TORNA[DG]O" if kind=="TO" else "(?:FLASH |(?<!FLASH ))FLOOD"
    before=r"(?<!\bNEED A )(?<!\bFOLLOWED BY A )(?<!\bUPGRADE TO A )(?<!\bPOTENTIAL FOR A )(?<!\bREPLACES THE )(?<!\bNO LONGER IN THE )"
    after=r"(?! (?:MAY|WILL) BE (?:ISSUED|NECESSARY))(?!(?:(?! WARNING|\.).){0,150} (?:CANCELL?ED|NO LONGER IN EFFECT|HAS ENDED)\b)"
    also=r"|\bTHIS IS AN EMERGENCY\b|\bEMERGENCY FLOODING CONDITIONS\b|\bPUBLIC EMERGENCY\b" if kind=="FF" and extra else ""
    return re.compile(before+haz+r"(?: WARNING)? EMERGENC(?:Y|IES)\b"+after+also)
RX={k:make(k) for k in("TO","FF")}
def test(p,ph):
    t=lambda s:re.sub(r"\s+"," ",(s or "").upper())
    P=p["parameters"]
    if P.get("tornadoDamageThreat" if ph=="TO" else "flashFloodDamageThreat",[""])[0]=="CATASTROPHIC": return True
    return bool(RX[ph].search(t(p["description"])) or RX[ph].search(t(P.get("NWSheadline",[""])[0])))
if __name__=="__main__":
    live=~a.ended&~a.testmsg; half=int(sys.argv[1])
    for w in "AB":
        M={int(json.loads(l)["id"][4:]):json.loads(l)["properties"] for l in open(f"m-{w}.jsonl")}
        r=pd.Series({i:test(M[i],a.ph[i]) for i in a.index[live]}); any_=pd.Series({i:test(M[i],"TO") or test(M[i],"FF") for i in a.index[live]})
        s=a[live&(a.half==half)] if half<2 else a[live]
        miss=s[(s.truth=="now")&~r[s.index]]; false=s[(s.truth!="now")&any_[s.index]]
        print(w,"half",half,"real",(s.truth=="now").sum(),"missed",len(miss),"falsely named",len(false))
        for n,z in (("MISSED",miss),("FALSE",false)):
            for i,x in z.iterrows():
                u=re.sub(r"\s+"," ",x.text.upper()); m=re.search(r"(?:TORNA[DG]O|FLOOD)(?: WARNING)?\W+EMERGENC\w+|EMERGENCY FLOODING|AN EMERGENCY|PUBLIC EMERGENCY",u)
                print("  ",n,i,x.pil,x.year,x.truth,"doubt" if x.doubt else "",u[max(0,m.start()-70):m.end()+70] if m else "")
