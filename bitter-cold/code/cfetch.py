import sys;sys.path.insert(0,'code')
import tfetch,os,concurrent.futures as cf
from cdays import NOW,PAST
if __name__=='__main__':
    with cf.ProcessPoolExecutor(4) as ex:
        for x in ex.map(tfetch.one,NOW+PAST):
            if x:print(*x,flush=True)
