import requests,re,urllib.parse as U,pandas as pd,datetime
B="https://www.ncei.noaa.gov/oa/global-historical-climatology-network"
s=requests.Session(); tok=None; R=[]
while 1:
    u=B+"?list-type=2&prefix=hourly/access/by-year/2026/parquet/&max-keys=1000"+(("&continuation-token="+U.quote(tok,safe='')) if tok else '')
    t=s.get(u,timeout=60).text
    R+=[(k.split('/')[-1][6:17],m[:10],int(z)) for k,m,z in re.findall(r'<Key>([^<]+)</Key><LastModified>([^<]+)</LastModified>.*?<Size>(\d+)</Size>',t)]
    m=re.search(r'<NextContinuationToken>([^<]+)<',t)
    if not m: break
    tok=m[1]
d=pd.DataFrame(R,columns=['id','mod','size']); g=pd.read_csv('ghcnh.csv',dtype=str,keep_default_na=False)
d=d.merge(g,left_on='id',right_on='GHCN_ID',how='left'); d.to_csv('g2026.csv',index=False)
print(len(d),d['size'].sum()/1e9,'GB'); print(d['mod'].value_counts().head(5)); d['air']=d.ICAO!=''
print(d['size'].describe()); print('countries',d.ISO_CODE.nunique())
big=d[d['size']>60000]; print('big',len(big)); print(big.ISO_CODE.value_counts().head(70).to_dict())
