import json,urllib.request as u,urllib.parse as p,time,os,concurrent.futures as cf
st=[s['id'] for s in json.load(open('w/sel.json'))]
def g(a):
    k,b=a; f=f'w/iem/{k}.csv'
    if os.path.exists(f): return
    q=[('station',x) for x in b]+[('data',x) for x in('tmpc','sknt','gust','skyc1','skyc2','skyc3','skyc4','wxcodes')]+[('sts','2026-01-01T00:00Z'),('ets','2026-12-24T00:00Z'),('tz','Etc/UTC'),('format','onlycomma'),('latlon','no'),('missing','empty'),('trace','0.0001')]
    for t in range(5):
        try:
            d=u.urlopen("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?"+p.urlencode(q),timeout=300).read(); open(f+'.t','wb').write(d); os.rename(f+'.t',f); print(k,len(d),flush=True); time.sleep(1); return
        except Exception as e: print(k,repr(e)[:100],flush=True); time.sleep(10*(t+1))
b=[(i//6,st[i:i+6]) for i in range(0,len(st),6)]
with cf.ThreadPoolExecutor(2) as ex: list(ex.map(g,b))
print('DONE')
