# One place asked for by itself: bytes and seconds, straight from the bucket, nothing stored.
import asyncio,time,sys,json,numpy as np,logging
sys.path.insert(0,'../europe-forecast/code')  # grid.py, on the branch own-europe-forecast; logging.disable(50)
import s3fs; from omfiles import OmFileReaderAsync as R; from grid import Gauss,LL
B='openmeteo/data_run/%s/2026/12/27/0000Z/%s.om'
M={'ecmwf_ifs':(Gauss('x'),'temperature_2m dew_point_2m wind_u_component_10m wind_v_component_10m wind_gusts_10m precipitation cloud_cover snowfall_water_equivalent visibility'.split()),'ecmwf_aifs025_single':(LL('x',-90,-180,.25,.25),'temperature_2m wind_u_component_10m wind_v_component_10m precipitation cloud_cover'.split()),'dwd_icon':(LL('x',-90,-180,.125,.125),'temperature_2m wind_gusts_10m precipitation cloud_cover'.split())}
async def main():
    fs=s3fs.S3FileSystem(anon=True,asynchronous=True,config_kwargs=dict(max_pool_connections=60)); await fs.set_session(); n=[0,0]; org=fs._cat_file
    async def cat(*a,**k):
        d=await org(*a,**k); n[0]+=1; n[1]+=len(d); return d
    fs._cat_file=cat
    for turn,(la,lo) in enumerate([(28.6,77.2),(-23.5,-46.6),(9.06,7.49),(28.6,77.2)]):
        t=time.time(); n[:]=[0,0]
        if turn==0: op={}
        async def f(m,v):
            g,_=M[m]
            if (m,v) not in op:
                try: op[m,v]=await R.from_fsspec(fs,B%(m,v))
                except FileNotFoundError: return
            o=op[m,v]; j,i=g.ix(la,lo); i=i if m=='ecmwf_ifs' else i%o.shape[1]; await o.read_array((slice(j,j+1),slice(i,i+1),slice(0,o.shape[-1])))
        await asyncio.gather(*[f(m,v) for m in M for v in M[m][1]]); print((la,lo),'s',round(time.time()-t,2),'requests',n[0],'KB',n[1]//1000,'files open',len(op))
asyncio.run(main())
