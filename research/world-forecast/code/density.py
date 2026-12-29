from draw import *
t=pd.read_csv('tried.csv',keep_default_na=False); done=dict(zip(t.id,pd.to_numeric(t.rate)))
for r in('India and neighbours','Turkey, Caucasus, Iran, Iraq, Levant','East and southern Africa','Rest of South America','Brazil'):
    q=g[g.region==r].copy(); todo=[x for x in q.itertuples() if x.id not in done]
    with ThreadPoolExecutor(6) as ex:
        for x,z in zip(todo,ex.map(rate,todo)): done[x.id]=np.nan if z is None else z[0]
    q['rate']=q.id.map(done); a=q[q.rate>=.8]; b=q[q.rate>=.5]
    nn=[np.sort(dist(x.lat,x.lon,a.lat.values,a.lon.values))[1] for x in a.itertuples()]
    print(r,'listed',len(q),'good',len(a),'half',len(b),'median km to the next good one',round(np.median(nn)),a.ISO_CODE.value_counts().to_dict(),flush=True)
