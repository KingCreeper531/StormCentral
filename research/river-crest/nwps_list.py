"""The weather service's river gauges, square by square, one question at a time: into nwps_list.json in the folder it's run from."""
import json,time,urllib.request,os
out={} 
for y in range(24,50,3):
  for x in range(-125,-66,4):
    u=f'https://api.water.noaa.gov/nwps/v1/gauges?bbox.xmin={x}&bbox.ymin={y}&bbox.xmax={x+4}&bbox.ymax={y+3}&srid=EPSG_4326'
    for k in range(4):
        try: d=json.load(urllib.request.urlopen(u,timeout=100)); break
        except Exception as e: print(x,y,e,flush=True); d=None; time.sleep(10)
    if d is None: print('LOST',x,y,flush=True); continue
    for g in d.get('gauges',[]): out[g['lid']]=[g['name'],g['latitude'],g['longitude'],(g.get('rfc')or{}).get('abbreviation'),g['status']['observed']['floodCategory'],g['status'].get('forecast',{}).get('floodCategory')]
    time.sleep(1)
  print(y,len(out),flush=True); json.dump(out,open('nwps_list.json','w'))
print('DONE')
