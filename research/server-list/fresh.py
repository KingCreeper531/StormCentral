import json,time,threading,random
src=open('run.py').read().split("stop=False")[0].replace("P=json.load(open('places.json'));","");exec(src)
PL=[p for p in json.load(open('places.json')) if p['k'] in('town','county border','island')];seen={};rows=[];t0=time.time();prev=None
while time.time()-t0<720:
    a={};p=random.choice(PL)
    def x():a['l']=(get(Q,30),time.time())
    def y():a['p']=(get(Q+f"&point={p['lat']:.3f},{p['lon']:.3f}"),time.time())
    T=[threading.Thread(target=x),threading.Thread(target=y)];[t.start() for t in T];[t.join() for t in T]
    (lc,l,ls),lt=a['l'];(pc,d,ps),pt=a['p'];new=[]
    if l:
        ids={f['properties']['id']:f['properties'] for f in l['features']}
        if prev is not None:
            for i in set(ids)-prev:
                s=time.mktime(time.strptime(ids[i]['sent'][:19],'%Y-%m-%dT%H:%M:%S'))-0;off=ids[i]['sent'][19:];sg=1 if off[0]=='+' else -1;s-=sg*(int(off[1:3])*3600+int(off[4:6])*60) if off!='Z' else 0;new.append((ids[i]['event'],round(lt-s)))
        prev=set(ids)
    rows.append((round(time.time()-t0),lc,round(ls,2),l and l.get('updated'),pc,round(ps,2),d and d.get('updated'),new));json.dump(rows,open('fresh.json','w'));time.sleep(max(0,5-(time.time()-t0)%5))
