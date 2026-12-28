import subprocess,csv,io,json,collections,concurrent.futures as cf
W=[(y,m) for y in range(2006,2023) for m in (1,4,7,10)]
def g(w):
  y,m=w;y2,m2=(y,m+3) if m<10 else (y+1,1)
  u=f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py?accept=csv&sts={y}-{m:02}-01T00:00Z&ets={y2}-{m2:02}-01T00:00Z&limitps=yes&phenomena=FL&significance=W"
  for _ in range(3):
    r=subprocess.run(['curl','-s','-m','280','--fail',u],capture_output=True,text=True)
    if r.stdout.startswith('wfo,'):return list(csv.DictReader(io.StringIO(r.stdout)))
  return None
with cf.ThreadPoolExecutor(3) as ex:R=list(ex.map(g,W))
print('failed',[w for w,r in zip(W,R) if r is None]);P={}
for r in R:
  for x in r or []:P.setdefault((x['wfo'],x['vtec_year'],x['eventid'],x['hvtec_nwsli']),{k:x[k] for k in('wfo','vtec_year','eventid','hvtec_nwsli','hvtec_cause','hvtec_severity','utc_issue','utc_prodissue','utc_expire','product_id')})
A=list(P.values());json.dump(A,open('fl.json','w'));print(len(A),collections.Counter(x['hvtec_cause'] for x in A));J=[x for x in A if x['hvtec_cause']=='IJ'];print(len(J),len({x['hvtec_nwsli'] for x in J}),collections.Counter(x['vtec_year'] for x in J))
