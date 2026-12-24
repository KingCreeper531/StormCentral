import json
s=json.load(open('../../../samples/base/carto-dark-matter.json'))
LAND,WATER='#030406','#070b12'
def base(st):
    for l in st['layers']:
        if l['type']=='background': l['paint']={'background-color':LAND}
        if l['id']=='water': l['paint']['fill-color']=WATER
    return st
carto=base(json.loads(json.dumps(s))); json.dump(carto,open('carto.json','w'))
o=base(json.loads(json.dumps(s))); P='http://127.0.0.1:8791'
o['sources']={'protomaps':{'type':'vector','tiles':[P+'/ours-base/{z}/{x}/{y}.mvt'],'minzoom':0,'maxzoom':15,'attribution':'© OpenStreetMap'},'detail':{'type':'vector','tiles':[P+'/ours-detail/{z}/{x}/{y}.mvt'],'minzoom':14,'maxzoom':14,'attribution':'© Overture'}}
del o['glyphs']; o.pop('sprite',None)
R=lambda w:[{'url':f'http://127.0.0.1:8790/montserrat-latin-{w}-normal.woff2','unicode-range':['U+0000-00FF','U+2000-206F']},{'url':f'http://127.0.0.1:8790/montserrat-latin-ext-{w}-normal.woff2','unicode-range':['U+0100-02BA']}]
o['font-faces']={'Montserrat Medium':R(500),'Montserrat SemiBold':R(600)}
L=[]
for l in o['layers']:
    if l['id'] in('building','building-top'): continue
    f=(l.get('layout') or {}).get('text-font')
    if f: l['layout']['text-font']=['Montserrat SemiBold' if 'SemiBold' in f[0] else 'Montserrat Medium']
    if l['id']=='boundary_country_outline':
        L.append({'id':'bld','type':'fill','source':'detail','source-layer':'buildings','minzoom':14,'paint':{'fill-color':'#1a1f28','fill-outline-color':'#39414f','fill-opacity':['interpolate',['linear'],['zoom'],14,.35,15.5,1]}})
    if l['id']=='housenumber': continue
    L.append(l)
L.append({'id':'nums','type':'symbol','source':'detail','source-layer':'addr','minzoom':16.4,'layout':{'text-field':['get','n'],'text-font':['Montserrat Medium'],'text-size':['interpolate',['linear'],['zoom'],16,8.5,19,12],'text-padding':3},'paint':{'text-color':'#7f8a9c','text-halo-color':'#05070b','text-halo-width':1}})
o['layers']=L; json.dump(o,open('ours.json','w'))
