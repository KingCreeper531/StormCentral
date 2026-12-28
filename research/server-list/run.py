import json,time,threading,urllib.request,queue,gzip,sys
P=json.load(open('places.json'));H={'User-Agent':'live-check','Accept-Encoding':'gzip','Accept':'application/geo+json'}
Q='https://api.weather.gov/alerts/active?status=actual&message_type=alert,update'
def get(u,t=20):
    s=time.time()
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=t);b=r.read();b=gzip.decompress(b) if r.headers.get('Content-Encoding')=='gzip' else b
        return 200,json.loads(b),time.time()-s
    except urllib.error.HTTPError as e: return e.code,None,time.time()-s
    except Exception as e: return 0,None,time.time()-s
stop=False;lists={};log=[]
def poll():
    while not stop:
        c,d,s=get(Q,30)
        log.append((time.time(),c,round(s,2),d and d.get('updated')))
        if d and d.get('updated') not in lists: lists[d['updated']]=d; json.dump(d,open('list-%s.json'%d['updated'].replace(':',''),'w'))
        time.sleep(6)
threading.Thread(target=poll,daemon=True).start();time.sleep(4)
q=queue.Queue();[q.put(i) for i in range(len(P))];res=[None]*len(P)
def work():
    while True:
        try:i=q.get_nowait()
        except queue.Empty:return
        p=P[i];at=f"{p['lat']:.3f},{p['lon']:.3f}"
        for k in range(3):
            zc,z,zs=get(f"https://api.weather.gov/points/{float(p['lat']):g},{float(p['lon']):g}")
            if zc in(200,404,400):break
            time.sleep(2)
        for k in range(3):
            c,d,s=get(Q+'&point='+at)
            if c in(200,400):break
            time.sleep(2)
        z=(z or {}).get('properties') or {}
        res[i]=dict(p,zc=zc,zones=[z.get(k) for k in('forecastZone','county','fireWeatherZone')],type=z.get('type'),code=c,sec=round(s,2),at=time.time(),updated=d and d.get('updated'),ids=d and [f['properties']['id'] for f in d['features']],ev={f['properties']['id']:f['properties']['event'] for f in d['features']} if d else {})
        time.sleep(.15)
T=[threading.Thread(target=work) for _ in range(6)];[t.start() for t in T];[t.join() for t in T]
time.sleep(8);stop=True;json.dump(dict(res=res,log=log),open('res.json','w'));print('done',len(res),'lists',len(lists))
