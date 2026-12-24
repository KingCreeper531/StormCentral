import sys,time; S=sys.argv[1]
sys.path[:0]=[f'{S}/ai2/tools/tornado-look/v2',f'{S}/ai2/tools/tornado-look']
import json,scan,radar,numpy as np
from multiprocessing import Pool
from concurrent.futures import ThreadPoolExecutor
js=json.load(open(f'{S}/t/jobs.json'))
def w(i):
    dec=radar.Decoder(f'{S}/dec/decode.cjs'); n=ok=0; cpu=0; why={}
    with ThreadPoolExecutor(6) as ex:
        for j,(buf,k,v) in zip(js[i::4],ex.map(lambda j:radar.fetch(j['key'],j['kdp'],j['vel']),js[i::4])):
            t=time.time()
            try: info,data,end=scan.decode(dec,j['key'],buf,k,[(c[1],c[2]) for c in j['cells']],v)
            except Exception as e: info,data={'why':repr(e)[:80]},None
            cpu+=time.time()-t; n+=1; ok+=data is not None
            if data is None: why[info.get('why')]=why.get(info.get('why'),0)+1
            elif i==0 and ok<=8: np.save(f'{S}/t/ex{ok}.npy',data)
    dec.close(); return n,ok,round(cpu),why
t=time.time()
with Pool(4) as p: print(p.map(w,range(4)))
print(len(js),'scans in',round(time.time()-t),'s')
