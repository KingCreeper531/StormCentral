"""The chain of checkdays.py on 2021 to 2025, cut into the same three parts of the year: python3 checkdays-parts.py <data folder>"""
import glob,os,sys,numpy as np,pandas as pd
D=pd.Timedelta(days=1)
T=pd.concat([pd.read_csv(f,names=['day','what','ahead','fc','sd'],na_values=['None'],parse_dates=['day']).assign(station=os.path.basename(f)[:3]) for f in glob.glob(''+sys.argv[1]+'/*-????-forecast.csv')],ignore_index=True).dropna(subset=['fc']).drop_duplicates()
T['run']=T.day-(T.ahead-1)*D; b=T[T.ahead==7].set_index(['station','what','day']).fc
for n,p,q in(('May6-Jun17','05-06','06-17'),('Jun18-Jul28','06-18','07-28'),('Jul29-Nov','07-29','11-24')):
  for w in('hi','lo'):
    for h in(8,9,10):
      o=[]
      for y in range(2021,2026):
        x=T[(T.what==w)&(T.ahead==h)&T.run.between(f'{y}-{p}',f'{y}-{q}')]
        r=np.array([np.abs(b.reindex(pd.MultiIndex.from_arrays([x.station,x.what,x.day+k*D])).to_numpy()-x.fc.to_numpy()) for k in(-1,0,1)]); m=r[:,np.isfinite(r).all(0)].mean(1); o.append(f'{m[0]-m[1]:+.2f}/{m[2]-m[1]:+.2f}')
      print(n,w,h,'day before minus right / day after minus right:',o)
