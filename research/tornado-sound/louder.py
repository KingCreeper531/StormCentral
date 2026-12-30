# told beside, deciding nothing: do the louder storms differ on radar? All matched storms of the count, cases and controls
import sys;sys.argv=['x','count','b_p3_change','--wide']
import count as K,pandas as pd,numpy as np,requests,io,time,os
from concurrent.futures import ThreadPoolExecutor
from catalogue import dist
A=K.A;P=K.pairs(A,wide=1.5);ids=sorted(set(P.i)|set(P.j));m='b_p3_change'
s=requests.Session()
def one(i):
    r=A.loc[i];f=lambda t:t.strftime('%Y%m%d%H%M');u=f"https://www.ncei.noaa.gov/swdiws/csv/nx3structure/{f(r.t-pd.Timedelta('12min'))}:{f(r.t)}?bbox={r.lon-.2:.3f},{r.lat-.15:.3f},{r.lon+.2:.3f},{r.lat+.15:.3f}"
    for k in range(3):
        try: q=s.get(u,timeout=60)
        except requests.RequestException: time.sleep(4);continue
        if q.ok and q.text.startswith('ZTIME'):
            d=pd.read_csv(io.StringIO(q.text.split('\nsummary')[0]));d=d[pd.to_numeric(d.MAX_REFLECT,errors='coerce').notna()];time.sleep(.2)
            return (d.MAX_REFLECT.astype(float).max(),d.VIL.astype(float).max()) if len(d) else (np.nan,np.nan)
        time.sleep(2)
    return (np.nan,np.nan)
with ThreadPoolExecutor(3) as p: R=list(p.map(one,ids))
E=pd.DataFrame(R,index=ids,columns=['echo dBZ','VIL']).join(A.loc[ids,[m,'n100','dist','rv','h_w','d3','case']]);E.to_pickle('E.pkl')
E['half']=np.where(E[m]>E[m].median(),'louder','quieter')
print('storms',len(E),'with echo',int(E['echo dBZ'].notna().sum()));print(E.groupby('half')[['echo dBZ','VIL','n100','dist','d3','rv','h_w','case']].agg({**{k:'median' for k in('echo dBZ','VIL','n100','dist','d3','rv','h_w')},'case':'mean'}).round(2).to_string())
print('rank correlation with loudness',E[['echo dBZ','VIL','n100','dist','rv','h_w']].corrwith(E[m],method='spearman').round(2).to_dict())
