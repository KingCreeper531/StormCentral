import json
from shapely.geometry import shape, mapping, box
from shapely.ops import unary_union
s=json.load(open('states.json'))
print([f['id']+f['properties']['name'] for f in s['features']][-10:])
lower=[f for f in s['features'] if f['id'] not in ('02','15','60','66','69','72','78')]
def go(fs,name,buf):
    g=unary_union([shape(f['geometry']).buffer(0) for f in fs]).buffer(buf).simplify(buf/3)
    g=g.intersection(box(-179.99,-84,179.99,84))
    json.dump(mapping(g),open(name,'w')); print(name,g.geom_type,round(g.area,1),len(json.dumps(mapping(g))))
go(lower,'lower48.geojson',0.15)
go(s['features'],'us-all.geojson',0.15)
go([f for f in s['features'] if f['id']=='40'],'ok.geojson',0.05)
