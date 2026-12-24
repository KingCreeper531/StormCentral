import fsspec,pyarrow.parquet as pq,re,json,os
from concurrent.futures import ThreadPoolExecutor
K={'winter tree':r'\b(bare|leafless) trees?\b|\btrees? (in|during) (the )?winter|snow[- ]covered trees?|winter woodland','mobile home':r'mobile homes?\b|trailer park|trailer home|manufactured hom','hail':r'\bhail (damage|storm|on|cover|after)|hailstones?\b|after (a |the )?hail',
'demolition':r'demolition of (the|a|an|old|former|house)|being demolished|under demolition|partly demolished|partially demolished|demolition (work|site|in progress)|Abriss|Abbruch|d[eé]molition d','fire':r'(burnt|burned)[- ](out|down)|after the (house )?fire|gutted by|destroyed by (a |the )?fire|fire damage|remains of the .{0,30}(fire|burn)|burnt (house|building|forest|trees)|after the (bush|wild|forest )fire',
'flood':r'flood damage|after the flood|flooded (house|street|home|road|field|town|village|area)|during the .{0,20}flood|flood(ing|s)? in','quake':r'earthquake (damage|rubble)|after the .{0,25}earthquake|(collapsed|damaged|destroyed) .{0,20}earthquake|after the .{0,20}tsunami','ruin':r'(ruined|derelict|dilapidated|abandoned|collapsed|collapsing) (barn|house|cottage|farm|farmhouse|shed|cabin|homestead|building)','logging':r'clear[- ]?cut|logging (site|operation|debris)|felled trees|after (forest )?thinning|coppic|log pile'}
bad=re.compile(r'tornado|hurricane|cyclone|typhoon|storm damage|windstorm|gale|derecho|\bmap\b|diagram|chart|paint|engraving|drawing|logo|portrait|poster|coat of arms|kill|bod(y|ies)|victim|died|dead|funeral|\.svg|stamp|postcard|1[89][0-8]\d|\bhail(ed|ing)? from|bird|beetle|fungus|mushroom|coin|book',re.I)
R={k:re.compile(v,re.I) for k,v in K.items()}
def one(i):
    o=f'cap/{i}.json'
    if os.path.exists(o):return 0
    try:
        P=pq.ParquetFile(fsspec.filesystem('http',client_kwargs={'trust_env':True}).open(f'https://huggingface.co/datasets/wikimedia/wit_base/resolve/main/data/train-{i:05d}-of-00330.parquet',block_size=2**20));out=[]
        for g in range(P.num_row_groups):
            t=P.read_row_group(g,columns=['image_url','caption_attribution_description']).to_pydict()
            for n,(u,c) in enumerate(zip(t['image_url'],t['caption_attribution_description'])):
                s=(u.split('/')[-1].replace('_',' ')+' '+(c or ''))[:300]
                if bad.search(s) or not re.search(r'jpe?g$',u,re.I):continue
                for k,x in R.items():
                    if x.search(s):out.append((i,g,n,k,s[:160]));break
        json.dump(out,open(o,'w'));return len(out)
    except Exception as e:print(i,repr(e)[:80],flush=True);return 0
with ThreadPoolExecutor(6) as p:list(p.map(one,range(330)))
print('scan done')
