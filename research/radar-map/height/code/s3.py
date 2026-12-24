import re,urllib.request,urllib.parse,time,datetime as dt
L3="https://unidata-nexrad-level3.s3.amazonaws.com"; L2="https://unidata-nexrad-level2.s3.amazonaws.com"; CH="https://unidata-nexrad-level2-chunks.s3.amazonaws.com"; MR="https://noaa-mrms-pds.s3.amazonaws.com"; HR="https://noaa-hrrr-bdp-pds.s3.amazonaws.com"
def get(u,t=60,h={}):
    for k in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers=h),timeout=t) as r: return r.read()
        except Exception as e:
            if k==3 or getattr(e,'code',0) in(403,404): raise
            time.sleep(1+2*k)
def ls(b,prefix,after=None,delim=None,all=False):
    out=[]; tok=None
    while True:
        q={"list-type":"2","max-keys":"1000","prefix":prefix}
        if after:q["start-after"]=after
        if delim:q["delimiter"]=delim
        if tok:q["continuation-token"]=tok
        x=get(b+"/?"+urllib.parse.urlencode(q)).decode()
        if delim: out+=re.findall(r"<Prefix>([^<]+)</Prefix>",x)[1:]
        else: out+=[(k,dt.datetime.strptime(m[:19],"%Y-%m-%dT%H:%M:%S"),int(s)) for k,m,s in re.findall(r"<Key>([^<]+)</Key><LastModified>([^<]+)</LastModified>.*?<Size>(\d+)</Size>",x)]
        g=re.search(r"<NextContinuationToken>([^<]+)<",x)
        if not all or not g: return out
        tok=g.group(1)
