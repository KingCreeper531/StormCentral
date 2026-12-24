"""Can every one of NOAA's maps and forecast fields be read to the end? And if not: is it broken in the archive too?"""
import sys,gzip,os,re; sys.path.insert(0,"code"); from net import *; import numpy as np,noaa; from concurrent.futures import ProcessPoolExecutor
def one(i):
    r=[]
    for k in("base","hsr"):
        p=f"raw/{i}/{k}.gz"
        try: v=noaa.read(p); assert v.shape==(3500,7000); r.append((i,k,"ok",int((v>=5).sum())))
        except Exception as e:
            try: n=len(gzip.open(p).read())
            except Exception as x: n=repr(x)[:80]
            r.append((i,k,"BROKEN "+repr(e)[:60],os.path.getsize(p),n))
    return r
if __name__=="__main__":
    with ProcessPoolExecutor(4) as ex: R=[x for r in ex.map(one,open(sys.argv[1]).read().split()) for x in r]
    print(sum(x[2]=="ok" for x in R),"readable of",len(R)); [print(x) for x in R if x[2]!="ok" or x[3]<1000]
