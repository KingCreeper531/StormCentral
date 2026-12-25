"""the same with cell_selection=nearest: is it the study's own cell?"""
import sys;sys.path.insert(0,'code')
import json,urllib.request,numpy as np,time
X=json.load(open('data/valley/extra.json'));ids=sorted(X);G=np.load('data/valley/xgrid.npz');A,B,pick=json.load(open('data/valley/live.json'))
print({k:G[k].shape for k in G.files})
u='https://api.open-meteo.com/v1/forecast?models=ncep_nbm_conus&hourly=temperature_2m,dew_point_2m&timeformat=unixtime&forecast_days=2&cell_selection=nearest&latitude='+','.join(f"{X[ids[i]]['lat']:.4f}" for i in pick)+'&longitude='+','.join(f"{X[ids[i]]['lon']:.4f}" for i in pick)+'&elevation='+','.join(['nan']*len(pick))
for k in range(4):
    try:C=json.load(urllib.request.urlopen(u,timeout=20));break
    except Exception as e:print(e);time.sleep(5)
json.dump(C,open('data/valley/live2.json','w'))
km=lambda x,la,lo:np.hypot((x['latitude']-la)*111.2,(x['longitude']-lo)*111.2*np.cos(np.radians(la)))
n=[0,0,0]
for i,a,b,c in zip(pick,A,B,C):
    s=X[ids[i]];g=G['nh'][i];ok=[abs(x['elevation']-g)<2 for x in(b,c)];n[0]+=ok[0];n[1]+=ok[1]
    d=np.array(c['hourly']['temperature_2m'],float)-np.array(b['hourly']['temperature_2m'],float)
    print(ids[i],'mine %.0f nan %.0f nearest %.0f | km default %.2f nan %.2f nearest %.2f | T nearest-nan %+.2f | bare check %+.3f'%(g,b['elevation'],c['elevation'],km(a,s['lat'],s['lon']),km(b,s['lat'],s['lon']),km(c,s['lat'],s['lon']),np.nanmean(d),np.nanmean(np.array(a['hourly']['temperature_2m'],float)-np.array(b['hourly']['temperature_2m'],float))-.0065*(b['elevation']-a['elevation']) if a['latitude']==b['latitude'] and a['longitude']==b['longitude'] else np.nan))
print('same height as the study: nan',n[0],'nearest',n[1],'of',len(pick))
