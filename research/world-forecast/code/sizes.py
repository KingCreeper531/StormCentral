import re,requests,json,sys
import re,requests,collections,json,sys
B="https://openmeteo.s3.amazonaws.com/"
def ls(p,delim='/'):
    out=[];pre=[];tok=None
    while True:
        r=requests.get(B,params={'list-type':2,'prefix':p,**({'delimiter':delim} if delim else {}),**({'continuation-token':tok} if tok else {})},timeout=60).text
        pre+=re.findall(r'<CommonPrefixes><Prefix>([^<]*)',r)
        out+=[(k,int(s),t) for k,t,s in re.findall(r'<Key>([^<]*)</Key><LastModified>([^<]*)</LastModified>.*?<Size>(\d+)',r)]
        m=re.search(r'<NextContinuationToken>([^<]*)',r)
        if not m: return pre,out
        tok=m.group(1)
NEED=re.compile(r'^(temperature_2m|temperature_2m_(max|min)|dew_point_2m|relative_humidity_2m|wind_[uv]_component_10m|wind_speed_10m|wind_direction_10m|wind_gusts_10m|precipitation|rain|showers|snowfall_water_equivalent|snowfall|cloud_cover|visibility|weather_code|uv_index|uv_index_clear_sky|pressure_msl|cape|precipitation_type|freezing_rain|freezing_rain_probability|wind_[uv]_component_100m)\.om$')
M="ecmwf_ifs ecmwf_ifs025 ecmwf_aifs025_single ncep_gfs013 ncep_gfs025 ncep_aigfs025 dwd_icon dwd_icon_global_native dwd_aicon_global_native cmc_gem_gdps_15km meteofrance_arpege_world025 ukmo_global_deterministic_10km jma_gsm cma_grapes_global".split()
R={}
for m in M:
    y=ls(f"data_run/{m}/2026/")[0]; mo=ls(y[-1])[0]; mo=sorted(mo); day=mo[-2] if len(mo)>1 else mo[-1]
    runs=ls(day)[0]; z=[r for r in runs if '0000Z' in r]; res={}
    for r in runs:
        _,f=ls(r,None); om=[(k.split('/')[-1],s) for k,s,t in f if k.endswith('.om')]; need=[(k,s) for k,s in om if NEED.match(k)]
        meta=None
        for k,s,t in f:
            if k.endswith('.json'):
                try: meta=requests.get(B+k,timeout=30).json()
                except: pass
        vt=(meta or {}).get('valid_times') or []
        h=lambda a:int(__import__('datetime').datetime.fromisoformat(a.replace('Z','+00:00')).timestamp()//3600)
        st=[h(v) for v in vt]; d=sorted({b-a for a,b in zip(st,st[1:])})
        res[r.rstrip('/').split('/')[-1]]={'needMB':round(sum(s for _,s in need)/1e6),'fields':[k[:-3] for k,_ in need],'done':max(t for *_,t in f)[8:16],'steps':len(st),'hours':(st[-1]-st[0]) if st else None,'every':d}
    R[m]={'day':day,'runs':res}
    a=res.get('0000Z') or list(res.values())[0]; print(m,day[-6:-1],{k:(v['needMB'],v['hours'],v['steps'],v['every'],v['done']) for k,v in res.items()},'\n   ',','.join(a['fields']),flush=True)
json.dump(R,open('inv.json','w'))
