"""Which gauges lie in which outline of HighWaterFIM:  python regions.py <its folder> <out.json>"""
import sys
import rasterio,glob,json,requests,numpy as np,os
from rasterio.warp import transform_bounds
C="https://maps.water.noaa.gov/server/rest/services/fim_libs/static_stage_based_catfim/MapServer"
have={s["name"].split("FIM_")[1] for s in requests.get("https://mapservices.weather.noaa.gov/static/rest/services/NWS_FIM?f=json").json()["services"] if "FIM_" in s["name"]}
out=[]
for f in sorted(glob.glob(f"{sys.argv[1]}/*/*/*.tif")):
    with rasterio.open(f) as r:
        b=transform_bounds(r.crs,4326,*r.bounds); u=np.unique(r.read(1))
        j=requests.get(C+"/0/query",params=dict(where="mapped='yes'",geometry=",".join(map(str,b)),geometryType="esriGeometryEnvelope",inSR=4326,spatialRel="esriSpatialRelIntersects",outFields="ahps_lid,name",outSR=4326,f="json"),timeout=60).json()
        g=[(x["attributes"]["ahps_lid"],x["geometry"]["x"],x["geometry"]["y"]) for x in j["features"]]
        n=os.path.basename(f)[:-4]; print(n,r.crs.to_epsg(),r.shape,u[:4],[x[0]+("*" if x[0] in have else "") for x in g],flush=True)
        out.append(dict(file=f,name=n,gauges=g))
json.dump(out,open(sys.argv[2],"w"));print(sum(len(o["gauges"]) for o in out))
