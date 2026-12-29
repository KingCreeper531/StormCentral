"""fetch.py SOURCE  - per case one small npz [var,step,station]; restartable; streams byte ranges only."""
import sys;sys.path.insert(0,'code')
import asyncio,aiohttp,ssl,os,json,re,numpy as np,datetime as dt,eccodes as ec,time
from dates import cases,runs
SRC=sys.argv[1]; PART,NP=(int(sys.argv[2]),int(sys.argv[3])) if len(sys.argv)>3 else (0,1); LIM=int(sys.argv[4]) if len(sys.argv)>4 else 999
G=np.load('data/grid.npz'); os.makedirs(f'data/{SRC}',exist_ok=True)
CTX=ssl.create_default_context(cafile='/root/.ccr/ca-bundle.crt')
Hs='https://noaa-hrrr-bdp-pds.s3.amazonaws.com/';Gs='https://noaa-gfs-bdp-pds.s3.amazonaws.com/';Ns='https://noaa-nbm-grib2-pds.s3.amazonaws.com/';Es='https://storage.googleapis.com/ecmwf-open-data/'
def plan(r):
    """-> steps, vars, list of (url, step, {var:regex}, gridkey)"""
    D=r.strftime('%Y%m%d');h=r.hour;J=[]
    if SRC=='hrrr':
        st=list(range(1,49));V=['t','p']
        for f in st: J.append((f'{Hs}hrrr.{D}/conus/hrrr.t{h:02d}z.wrfsfcf{f:02d}.grib2',f,{'t':':TMP:2 m above','p':f':APCP:surface:{f-1}-{f} hour acc'},'hrrr'))
    elif SRC=='fresh':
        st=list(range(1,17));V=['t','u','v']
        for f in st: J.append((f'{Hs}hrrr.{D}/conus/hrrr.t{h:02d}z.wrfsfcf{f:02d}.grib2',f,{'t':':TMP:2 m above','u':':UGRD:10 m above','v':':VGRD:10 m above'},'hrrr'))
    elif SRC=='gfs':
        st=list(range(3,202,3));V=['t','p']
        for f in st:
            b=f'{Gs}gfs.{D}/{h:02d}/atmos/gfs.t{h:02d}z.'
            acc=f':APCP:surface:0-{f//24} day acc' if f%24==0 else f':APCP:surface:0-{f} hour acc'
            J.append((b+f'pgrb2.0p25.f{f:03d}',f,{'p':acc},'gfs'))
            J.append((b+f'sfluxgrbf{f:03d}.grib2',f,{'t':':TMP:2 m above'},'sflux'))
    elif SRC=='nbm':
        st=[f for f in range(2,204) if (h+f)%3==0];V=['t']
        for f in st: J.append((f'{Ns}blend.{D}/{h:02d}/core/blend.t{h:02d}z.core.f{f:03d}.co.grib2',f,{'t':rf':TMP:2 m above ground:{f} hour fcst:\s*$'},'nbm'))
    elif SRC=='nbmp':
        st=list(range(1,37))+[f for f in range(37,216) if (h+f)%6==0];V=['p1','p6','q6']
        for f in st:
            P={}
            if f<=36: P['p1']=rf':APCP:surface:{f-1}-{f} hour acc fcst:prob >0.254'
            if (h+f)%6==0 and f>=6: P.update(p6=rf':APCP:surface:{f-6}-{f} hour acc fcst:prob >0.254',q6=rf':APCP:surface:{f-6}-{f} hour acc fcst:\s*$')
            J.append((f'{Ns}blend.{D}/{h:02d}/core/blend.t{h:02d}z.core.f{f:03d}.co.grib2',f,P,'nbm'))
    elif SRC=='nbma':
        st=[f for f in range(6,216) if (h+f)%6==0];V=['q6']
        for f in st: J.append((f'{Ns}blend.{D}/{h:02d}/core/blend.t{h:02d}z.core.f{f:03d}.co.grib2',f,{'q6':rf':APCP:surface:{f-6}-{f} hour acc fcst:\s*$'},'nbm'))
    elif SRC=='nbmq':
        st=list(range(2,26));V=['q1','s1','i1']
        for f in st: J.append((f'{Ns}blend.{D}/{h:02d}/core/blend.t{h:02d}z.core.f{f:03d}.co.grib2',f,{'q1':rf':APCP:surface:{f-1}-{f} hour acc fcst:\s*$','s1':rf':ASNOW:surface:{f-1}-{f} hour acc fcst:\s*$','i1':rf':FICEAC:surface:{f-1}-{f} hour acc fcst:\s*$'},'nbm'))
    elif SRC=='ec':
        st=list(range(3,145,3))+list(range(150,211,6));V=['t','u','v','g','p','w','x','n']
        for f in st: J.append((f'{Es}{D}/{h:02d}z/ifs/0p25/oper/{D}{h:02d}0000-{f}h-oper-fc.grib2',f,{'t':'2t','u':'10u','v':'10v','g':'10fg','p':'tp','w':'sf','x':'mx2t3|mx2t6','n':'mn2t3|mn2t6'},'ec'))
    return st,V,J
async def get(s,u,hd={}):
    for k in range(7):
        try:
            async with s.get(u,headers=hd) as r:
                if r.status in(200,206): return await r.read()
                if r.status in (403,404): return None
        except (aiohttp.ClientError,asyncio.TimeoutError,OSError): pass
        await asyncio.sleep(min(20,1.5**k))
    return None
def dec(b,i):
    h=ec.codes_new_from_message(b)
    try:
        v=ec.codes_get_array(h,'values') if not ec.codes_get(h,'bitmapPresent') else None
        if v is None:
            ec.codes_set(h,'missingValue',9999.); v=ec.codes_get_array(h,'values')
            v=np.where(v==9999.,np.nan,v)
        if ec.codes_get(h,'gridType')=='lambert' and ec.codes_get(h,'alternativeRowScanning'):
            n=ec.codes_get(h,'Nx'); y,x=np.divmod(i,n); i=y*n+np.where(y%2==1,n-1-x,x)
        return v[i].astype('f4')
    finally: ec.codes_release(h)
async def job(s,sem,job,out,st,V):
    u,f,pats,g=job
    async with sem:
        if SRC=='ec':
            t=await get(s,u.replace('.grib2','.index'))
            if not t: return 1
            L=[json.loads(l) for l in t.decode().splitlines()]; R=[(v,j['_offset'],j['_offset']+j['_length']-1) for v,p in pats.items() for j in L if j['param'] in p.split('|') and j['levtype']=='sfc']
        else:
            t=await get(s,u+'.idx')
            if not t: return 1
            L=t.decode().splitlines(); o=[int(l.split(':')[1]) for l in L]
            R=[]
            for v,p in pats.items():
                for k,l in enumerate(L):
                    if re.search(p,l):
                        e=[x for x in o[k:k+4] if x>o[k]]; R.append((v,o[k],e[0]-1 if e else '')); break
        bad=0
        # HRRR u and v can share one message pair; each message is fetched on its own
        for (v,a,b),d in zip(R,await asyncio.gather(*[get(s,u,{'Range':f'bytes={a}-{b}'}) for v,a,b in R])):
            if d: out[V.index(v),st.index(f)]=dec(d,G[g+'_i'])
            else: bad+=1
        return bad
async def main():
    seen=set();todo=[]
    for d,h,s in cases():
        r=runs(d,h)[{'nbma':'nbm','nbmp':'nbm','nbmq':'nbm','fresh':'nbm'}.get(SRC,SRC)]
        if r in seen: continue
        seen.add(r); todo.append(r)
    todo=[r for i,r in enumerate(todo) if (NP<0 or i%NP==PART) and not os.path.exists(f'data/{SRC}/{r:%Y%m%d%H}.npz')][:LIM]
    if NP<0:todo=todo[::-1]
    async with aiohttp.ClientSession(trust_env=True,connector=aiohttp.TCPConnector(limit=24,ssl=CTX),timeout=aiohttp.ClientTimeout(total=120)) as s:
        for r in todo:
            if os.path.exists(f'data/{SRC}/{r:%Y%m%d%H}.npz'): continue
            t0=time.time();st,V,J=plan(r);out=np.full((len(V),len(st),len(G['nbm_i'])),np.nan,'f4');sem=asyncio.Semaphore(6)
            bad=sum(await asyncio.gather(*[job(s,sem,j,out,st,V) for j in J]))
            np.savez_compressed(f'data/{SRC}/{r:%Y%m%d%H}.tmp.npz',v=out,steps=st,vars=V); os.rename(f'data/{SRC}/{r:%Y%m%d%H}.tmp.npz',f'data/{SRC}/{r:%Y%m%d%H}.npz')
            print(SRC,r,'missing msgs',bad,'nan%',np.round(np.isnan(out).mean((1,2))*100,1),f'{time.time()-t0:.0f}s',flush=True)
asyncio.run(main())
