"""after 00:00Z: does ncep_nbm_conus with elevation=nan give the bare grid value, of which cell, and its height? ~40 places x 2 requests"""
import sys;sys.path.insert(0,'code')
import json,urllib.request,numpy as np,datetime as dt,eccodes as ec,re
from vfc import get
X=json.load(open('data/valley/extra.json'));ids=sorted(X);G=np.load('data/valley/xgrid.npz');dh=np.array([X[i]['elev'] for i in ids])-G['nh']
rng=np.random.default_rng(3);pick=list(rng.choice(np.where(abs(dh)>200)[0],16,False))+list(rng.choice(np.where((abs(dh)>60)&(abs(dh)<200))[0],12,False))+list(rng.choice(np.where(abs(dh)<20)[0],8,False))
def ask(extra):
    u='https://api.open-meteo.com/v1/forecast?models=ncep_nbm_conus&hourly=temperature_2m,dew_point_2m,apparent_temperature,relative_humidity_2m&timeformat=unixtime&forecast_days=2&latitude='+','.join(f"{X[ids[i]]['lat']:.4f}" for i in pick)+'&longitude='+','.join(f"{X[ids[i]]['lon']:.4f}" for i in pick)+extra
    return json.load(urllib.request.urlopen(u,timeout=60))
A,B,pick=json.load(open('data/valley/live.json'))
run=json.load(urllib.request.urlopen('https://api.open-meteo.com/data/ncep_nbm_conus/static/meta.json',timeout=30))['last_run_initialisation_time'];R=dt.datetime.fromtimestamp(run,dt.timezone.utc);print('run',R)
for i,a,b in zip(pick,A,B):
    k=ids[i];ta,tb=[np.array(x['hourly']['temperature_2m'],float) for x in(a,b)];da,db=[np.array(x['hourly']['dew_point_2m'],float) for x in(a,b)];fa,fb=[np.array(x['hourly']['apparent_temperature'],float) for x in(a,b)]
    print(k,f"station {X[k]['elev']:.0f} my grid {G['nh'][i]:.0f} | default elevation {a['elevation']} nan elevation {b['elevation']} | T moved {np.nanmean(ta-tb):+.2f} expected {(.0065*(G['nh'][i]-a['elevation'])):+.2f} (sd {np.nanstd(ta-tb):.2f}) dew {np.nanmean(da-db):+.2f} feels {np.nanmean(fa-fb):+.2f} | cell {a['latitude']:.3f},{a['longitude']:.3f} vs {b['latitude']:.3f},{b['longitude']:.3f}")
