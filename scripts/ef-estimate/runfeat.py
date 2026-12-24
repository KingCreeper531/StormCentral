import sys;sys.path.insert(0,__import__('os').environ['EF_DIR']+'/work')
import feat,json,os,pandas as pd
from multiprocessing import Pool
W=feat.S;which=sys.argv[1]=='fit'
P=pd.read_json(W+'events.json');ids=[int(i) for i in P[P.fit==which].id if os.path.exists(f'{W}patches/{i}.bin.gz')]
def f(i):
    try:return feat.sweeps(i)
    except Exception as e:print(i,repr(e));return []
if __name__=='__main__':
    with Pool(int(sys.argv[2])) as p:r=[y for x in p.imap_unordered(f,ids,8) for y in x]
    pd.DataFrame(r).to_pickle(f'{W}sweeps_{sys.argv[1]}.pkl');print(len(ids),'tornadoes',len(r),'sweeps')
