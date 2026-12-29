import sys; F='WORK/cr/data'
sys.path.insert(0,'WORK/cold/research/rain-line'); sys.argv=['look.py',F,'x','WORK/cr/page3.mjs']
import look,get,count,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
look.WARN={k:get.shapes(F,k).rename(columns=dict(shape='shape_')) for k in('TO','SV','FF','SQ')}
D=pd.read_pickle(F+'/rain-line.pkl'); L=D[(D.kind=='L')&D.hot&D.W]
import json,subprocess,tempfile
for t,g in L.groupby('t'):
    d=count.attr(t)
    with tempfile.TemporaryDirectory() as q:
        json.dump(dict(now=int(t.timestamp()*1000),rows=d.assign(valid=d.valid.dt.strftime("%Y-%m-%dT%H:%M:%SZ")).to_dict("records"),places=look.P.tolist()),open(q+'/i','w'),default=str); subprocess.run(['node',look.more[0],q+'/i',q+'/o'],check=True); said=json.load(open(q+'/o'))
    k={n:count.holds(w,t,look.P,0,60) for n,w in look.WARN.items()}
    for i,o,p,s in said:
        if s and not o and not p and all(x[1] and x[2]<45 for x in s) and (k['TO'][i]|k['SV'][i]|k['FF'][i]): print(t,[n for n in k if k[n][i]],look.P[i].round(1),s)
