import json,concurrent.futures as cf,urllib.request as u,time
CC="IS NO SE FI DK EE LV LT PL CZ SK HU AT CH DE NL BE LU FR GB IE ES PT IT MT GR BG RO HR SI BA RS ME MK AL MD UA CY TR".split()
def g(c):
    for k in range(4):
        try: return c,json.load(u.urlopen(f"https://mesonet.agron.iastate.edu/api/1/network/{c}__ASOS.json",timeout=40))['data']
        except Exception as e: time.sleep(2); err=e
    return c,repr(err)
out=[]
with cf.ThreadPoolExecutor(3) as ex:
    for c,d in ex.map(g,CC):
        if isinstance(d,str): print(c,d); continue
        on=[s for s in d if s.get('online')]
        print(c,len(d),len(on),end='; ')
        out+=[dict(id=s['id'],cc=c,name=s['name'],lat=s['latitude'],lon=s['longitude'],elev=s['elevation'],online=s['online']) for s in d]
json.dump(out,open('w/iem_stations.json','w')); print(len(out)); print(out[0], d[0])
