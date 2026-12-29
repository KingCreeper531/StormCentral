import csv,gzip,urllib.request as U,random,json,io,re
b=U.urlopen('https://aviationweather.gov/data/cache/metars.cache.csv.gz',timeout=60).read(); L=gzip.decompress(b).decode('utf8','ignore').splitlines()
h=next(i for i,l in enumerate(L) if l.startswith('raw_text')); R=[r for r in csv.reader(L[h+1:]) if len(r)>10]; H=L[h].split(','); ie=H.index('elevation_m')
s={}
for r in R:
    if re.fullmatch(r'K[A-Z]{3}',r[1]) and re.search(r'\bAO2A?\b',r[0]) and 'PWINO' not in r[0]:
        la,lo=float(r[3]),float(r[4])
        if 24<la<49.5 and -125<lo<-66: s[r[1]]=(la,lo,float(r[ie] or 'nan'))
g=[[],[],[]]
for k,v in sorted(s.items()): g[0 if v[1]>-100 else 1 if v[1]>-120 else 2].append(k)
random.seed(32); P=[x for q in g for x in sorted(random.sample(q,min(80,len(q))))]
json.dump({k:s[k] for k in P},open('st.json','w')); print(len(s),[len(q) for q in g],len(P))
