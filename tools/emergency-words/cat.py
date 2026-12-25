"""Segments with the tag CATASTROPHIC but no hazard emergency words; and near-by emergencies for the missed ones."""
import glob,re,pandas as pd
import texts as T
T.WORD=re.compile("CATASTROPHIC")
_g=glob.glob; T.glob.glob=lambda p:_g("rawcat/*.txt")
x=T.rows(); x=x[x.vtec.str.contains(r"\.(?:TO|FF)\.")]; x["u"]=x.text.map(lambda t:re.sub(r"\s+"," ",t.upper()))
c=x[x.u.str.contains(r"DAMAGE THREAT\.\.\.CATASTROPHIC")]
w=c.u.str.contains(r"(?:TORNA[DG]O|FLOOD)(?: WARNING)? EMERGENC")
print("with the tag",len(c),"; without the words",(~w).sum())
for i,r in c[~w].iterrows(): print(r.pil,r.file[-14:-6],r.vtec[:32],"|",r.u[r.u.find("WARNING FOR")-10:][:60],"|",re.findall(r"(?:HAZARD|IMPACT)\.\.\..{0,80}",r.u)[:2])
