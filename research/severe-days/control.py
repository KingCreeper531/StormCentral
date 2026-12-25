"""Control of the first try: its forecasts held against the reports of other days must not show skill."""
import numpy as np,datetime as dt
from score import D0,bss,climate
T=dict(np.load('truth.npz'));w=np.cos(np.radians(T['lat']));C=climate(T['any'],T['lat'],T['lon'],range(2000,2013))
for l in(3,5,7):
    z=np.load(f'first_{l}.npz');p=z['B'].astype('f8');D=[dt.date.fromisoformat(x)+dt.timedelta(l-1) for x in z['days']];o=[]
    c=np.array([C[d.timetuple().tm_yday-1] for d in D])
    for shift in(0,365,-365,14,-14,1,-1):
        y=np.array([T['any'][(d-D0).days+shift] for d in D]).astype('f8');o.append('%+d d: %+.1f (%+.1f to %+.1f)'%(shift,*[100*v for v in bss(p,c,y,w,2)]))
    print('day',l,'truth shifted by',' | '.join(o))
