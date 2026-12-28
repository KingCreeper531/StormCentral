import json,time,threading,random
src=open('run.py').read().split("stop=False")[0].replace("P=json.load(open('places.json'));","");exec(src)
R=[r for r in json.load(open('res.json'))['res'] if any(e.endswith('Warning') for e in r['ev'].values())];random.seed(5);random.shuffle(R);print('places under a warning',len(R))
warm='https://app.stormcentralwx.com/api/alerts?lat=42.68&lon=-74.48';get(warm);A=[];B=[];C=[]
for r in R[:45]:
    a={}
    def x():a['n']=get(Q+f"&point={r['lat']:.3f},{r['lon']:.3f}",14)
    def y():a['m']=get(warm,14)
    def z():a['o']=get(f"https://app.stormcentralwx.com/api/alerts?lat={r['lat']}&lon={r['lon']}",14)
    T=[threading.Thread(target=f) for f in(x,y,z)];[t.start() for t in T];[t.join() for t in T];f=lambda v:v[2] if v[0]==200 else 99
    A.append(f(a['n']));B.append(f(a['m']));C.append(f(a['o']));time.sleep(.3)
for n,s in(('weather service',A),('our server from memory',B),('our server today, new place',C)):
    s=sorted(s);k=max(1,len(s)//20);print(n,'median %.2f'%s[len(s)//2],'slowest 5%% %s'%[round(v,2) for v in s[-k-1:]])
