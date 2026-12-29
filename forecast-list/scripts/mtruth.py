"""GHCN-daily Sep 27 to Dec 27, 2026 at airports and synoptic stations: data/models/truth.json {id: {lat, lon, elev, region, d: {date: {TMAX,TMIN,PRCP,AWND}}}}"""
import subprocess,urllib.request,json,collections
B='https://noaa-ghcn-pds.s3.amazonaws.com/'
st={}
for l in urllib.request.urlopen(B+'ghcnd-stations.txt',timeout=120).read().decode().splitlines():
    st[l[:11]]=(float(l[12:20]),float(l[21:30]),float(l[31:37]),l[38:40].strip(),l[41:71].strip())
p=subprocess.Popen(f"curl -s --retry 5 {B}csv.gz/by_year/2026.csv.gz | gunzip | awk -F, '$2>=20260926 && ($3==\"TMAX\"||$3==\"TMIN\"||$3==\"PRCP\"||$3==\"AWND\")'",shell=True,stdout=subprocess.PIPE,text=True)
o=collections.defaultdict(lambda:collections.defaultdict(dict))
for l in p.stdout:
    c=l.split(',')
    if c[5].strip() or (c[0][:2]=='US' and c[0][2]!='W') : continue
    o[c[0]][c[1]][c[2]]=int(c[3])/10
def region(i):
    la,lo,_,s,_=st[i]; c=i[:2]
    if c=='US' and 24<la<49.5: return 'US West' if lo<-105 else 'US Central' if lo<-90 else 'US East'
    return {'CA':'Canada','UK':'UK','FR':'France','GM':'Germany','SP':'Spain','IT':'Italy','PL':'Poland','SW':'Sweden','NO':'Norway','JA':'Japan','KS':'Korea','AS':'Australia','MX':'Mexico','NL':'Netherlands','EI':'Ireland','AU':'Austria','EZ':'Czechia','SZ':'Switzerland'}.get(c)
out={}
for i,d in o.items():
    r=region(i) if i in st else None
    n=sum('TMAX' in v and 'TMIN' in v for v in d.values())
    if r and n>=70: out[i]=dict(lat=st[i][0],lon=st[i][1],elev=st[i][2],name=st[i][4],region=r,d=d)
json.dump(out,open('data/models/truth.json','w'))
print(len(out),collections.Counter(v['region'] for v in out.values()));
import statistics
for r in sorted({v['region'] for v in out.values()}):
    q=[v for v in out.values() if v['region']==r]; print(r,'last day',max(max(v['d']) for v in q),'rain',round(sum('PRCP' in x for v in q for x in v['d'].values())/sum(len(v['d']) for v in q),2),'wind',round(sum('AWND' in x for v in q for x in v['d'].values())/sum(len(v['d']) for v in q),2))
