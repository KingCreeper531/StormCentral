import urllib3,re,time,datetime as dt,os,certifi,urllib.parse
P=os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy"); CA=os.environ.get("SSL_CERT_FILE") or "/root/.ccr/ca-bundle.crt"
K=dict(maxsize=24,num_pools=20,cert_reqs="CERT_REQUIRED",ca_certs=CA,timeout=urllib3.Timeout(connect=15,read=60),retries=False)
H=urllib3.ProxyManager(P,**K) if P else urllib3.PoolManager(**K)
S3=".s3.amazonaws.com"; L3="https://unidata-nexrad-level3"+S3; MR="https://noaa-mrms-pds"+S3; HR="https://noaa-hrrr-bdp-pds"+S3
def get(u,h={}):
    for k in range(5):
        try:
            r=H.request("GET",u,headers=h)
            if r.status in(200,206): return r.data
            if r.status==404: return None
            e=RuntimeError(f"{r.status} {u[:120]}")
        except urllib3.exceptions.HTTPError as x: e=x
        time.sleep(1+2*k)
    raise e
def ls(b,prefix,after=None):
    q={"list-type":"2","max-keys":"1000","prefix":prefix}
    if after:q["start-after"]=after
    x=get(b+"/?"+urllib.parse.urlencode(q)).decode()
    return [(k,dt.datetime.strptime(m[:19],"%Y-%m-%dT%H:%M:%S"),int(s)) for k,m,s in re.findall(r"<Key>([^<]+)</Key><LastModified>([^<]+)</LastModified>.*?<Size>(\d+)</Size>",x)]
def ktime(k): return dt.datetime.strptime("_".join(k.split("_")[-6:]),"%Y_%m_%d_%H_%M_%S")
def keep(p,b,least=1):
    """writes a file only when all of it is there"""
    if b is None or len(b)<least: raise RuntimeError("nothing for "+p)
    open(p+".part","wb").write(b); os.replace(p+".part",p)
