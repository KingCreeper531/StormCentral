import pandas as pd,numpy as np,sys
from catalogue import dist
L=pd.concat([pd.read_csv(f'../d/live-{c}.txt',sep='|') for c in('BDF','HDF')]);L.columns=[c.strip().strip('#').strip() for c in L.columns]
L=L.drop_duplicates('Station');t=pd.read_csv('../d/torn.csv');t=t[(t.yr<=2012)&(t.slat!=0)]
d=np.array([dist(L.Latitude.values,L.Longitude.values,a,o).min() for a,o in zip(t.slat,t.slon)])
print('live microphones',len(L),L.Network.value_counts().to_dict())
for r in(10,25,50): print(r,'km: a year',round((d<=r).sum()/3),'EF2+',round(((d<=r)&(t.mag>=2)).sum()/3,1),'of all',round(100*(d<=r).mean(),1),'%')
