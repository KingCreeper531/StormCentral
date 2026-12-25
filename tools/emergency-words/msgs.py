"""Every segment as api.weather.gov would send it (way A: headline and tags in their own fields) and with everything in the description (way B)."""
import re,json,sys,datetime as dt
import pandas as pd
NAME={"TO":"Tornado Warning","FF":"Flash Flood Warning","SV":"Severe Thunderstorm Warning"}
TAGS={"tornadoDetection":r"^TORNADO\.\.\.(.+)$","tornadoDamageThreat":r"^TORNADO DAMAGE THREAT\.\.\.(\w+)","flashFloodDetection":r"^(?:FLASH FLOOD|EXPECTED FLASH FLOOD)\.\.\.(.+)$","flashFloodDamageThreat":r"^FLASH FLOOD DAMAGE THREAT\.\.\.(\w+)"}
def split(t):
    """body, headline, instruction, tags of one segment"""
    # after the issue time line of the segment
    m=None
    for m in re.finditer(r"^\s*(?:\d{3,4} [AP]M|NOON|MIDNIGHT|\d{3,4} [AP]M \w+/\d{3,4} [AP]M \w+/) .*\b20\d\d\s*/?\s*$|^.*\b(?:19|20)\d\d\s*$",t,re.M|re.I):
        if m.start()>1200: continue
        last=m.end()
    starts=[m.end() for m in re.finditer(r"^.*\b(?:SUN|MON|TUE|WED|THU|FRI|SAT)\w* (?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\w* \d{1,2},? 20\d\d.*$",t,re.M|re.I) if m.start()<1800]
    v=[m.end() for m in re.finditer(r"^/[OTEX]\..*/\s*$",t,re.M)]
    after=[s for s in starts if not v or s>=v[0]]
    body=t[(after[0] if after else (starts[-1] if starts else (v[-1] if v else 0))):]
    tags={}
    if "&&" in body: body,tail=body.split("&&",1)
    else: tail=""
    for k,p in TAGS.items():
        x=re.search(p,t,re.M|re.I)
        if x: tags[k]=[x[1].strip().upper()]
    x=re.search(r"^\s*(?:\* )?(?:PRECAUTIONARY/PREPAREDNESS ACTIONS\.\.\.)",body,re.M|re.I); ins=""
    if x: ins=body[x.end():]; body=body[:x.start()]
    heads=[]; rest=body.lstrip("\n ")
    while True:
        x=re.match(r"\.\.\.\s?((?:(?!\n\s*\n).)*?)\.\.\.[ ]*(?=\n\s*\n|\n\.\.\.|\s*$)",rest,re.S)
        if not x or len(x[0])>900: break
        heads.append(re.sub(r"\s+"," ",x[1])); rest=rest[x.end():].lstrip("\n ")
    return body.strip("\n"),rest.strip("\n")," ".join(heads),ins.strip("\n"),tags
def message(i,r,way):
    v=r.vtec.split(";")[0].split(".") if r.vtec else None
    kinds=[x.split(".")[3] for x in r.vtec.split(";")] if r.vtec else []
    ph="TO" if "TO" in kinds else "FF" if "FF" in kinds else (kinds[0] if kinds else {"TOR":"TO","FFW":"FF","FFS":"FF"}.get(r.kind,"TO"))
    act=v[1] if v else "CON"
    body,rest,head,ins,tags=split(r.text)
    if way=="B": desc,head2=body,None
    else: desc,head2=rest,head or None
    par={**tags}
    if head2: par["NWSheadline"]=[head2]
    if v: par["VTEC"]=["/%s/"%".".join(v[:6]+["-".join(v[6:])])]
    return {"id":f"urn:{i}","properties":{"id":f"urn:{i}","event":NAME.get(ph,"Tornado Warning"),"messageType":{"NEW":"Alert","CAN":"Cancel","EXP":"Cancel","UPG":"Cancel"}.get(act,"Update"),"sent":"2026-12-25T12:00:00Z","effective":"2026-12-25T12:00:00Z","expires":"2026-12-25T13:00:00Z","ends":"2026-12-25T13:00:00Z","headline":"x","description":desc,"instruction":ins,"areaDesc":"X","parameters":par},"geometry":None}
if __name__=="__main__":
    a=pd.read_pickle(sys.argv[1]); 
    for way in "AB":
        with open(sys.argv[2]+f"-{way}.jsonl","w") as f:
            for i,r in a.iterrows(): f.write(json.dumps(message(i,r,way))+"\n")
