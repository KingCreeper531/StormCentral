import pyarrow.parquet as pq,re,os,io,json,sys,subprocess
from PIL import Image
K={'X earthquake':r'earthquake.{0,60}(damage|collaps|ruin|destr)|(damage|collaps|ruin|destr).{0,60}earthquake','X demolition':r'demolition|demolished building|being demolished','X landslide':r'landslide|mudslide|rockslide','X burnt house':r'burn(t|ed)[- ](down )?(house|building|home|out)|house fire|after (the|a) fire|fire damage',
'flood':r'\bflood(s|ed|ing|waters?)\b','hail':r'\bhail(stones?|storm)\b','ruin':r'(abandoned|derelict|ruined|dilapidated) (house|farm|building|home|barn)|ghost town','building site':r'(house|building|home|site|under)[- ]construction|construction site',
'winter tree':r'(bare|leafless) tree|trees? in winter|winter (forest|wood)|winter.{0,20}\btrees?\b','forest':r'\b(logging|clearcut|clear-cut|timber harvest|pine forest|oak forest|deciduous forest)\b','barn':r'\bbarns?\b','mobile home':r'mobile home|trailer park|manufactured home','intact house':r'\b(farmhouse|bungalow|residential street|suburban house|ranch-style house|historic house|house in [A-Z]\w+)'}
bad=re.compile(r'tornado|hurricane|cyclone|typhoon|windstorm|storm damage|\bmap\b|diagram|chart|painting|engraving|drawing|logo|portrait|poster|plan of|coat of arms|killed|bod(y|ies)|victim|funeral|\.svg|stamp|barn owl|barn swallow',re.I)
i=int(sys.argv[1]);f=f'neg/shard{i}.parquet';subprocess.run(['curl','-sL','-m','600','-o',f,f'https://huggingface.co/datasets/wikimedia/wit_base/resolve/main/data/train-{i:05d}-of-00330.parquet'],check=True)
P=pq.ParquetFile(f)
if i==int(sys.argv[2]):print(P.schema_arrow.names)
out=[];cnt={};n=0
for g in range(P.num_row_groups):
    t=P.read_row_group(g,columns=['image','image_url','caption_attribution_description']).to_pylist()
    for r in t:
        n+=1;s=(r['image_url'].split('/')[-1].replace('_',' ')+' '+(r['caption_attribution_description'] or ''))[:400]
        if bad.search(s):continue
        for k,x in K.items():
            if re.search(x,s,re.I):
                if cnt.get(k,0)>=60:break
                try:
                    m=Image.open(io.BytesIO(r['image']['bytes'])).convert('RGB');a=__import__('numpy').asarray(m.resize((32,32)),float)
                    if abs(a[...,0]-a[...,2]).mean()<4:break   # black and white
                    m.thumbnail((256,256));q=i*100000+n;m.save(f'neg/{q}.jpg',quality=80);out.append(dict(id=q,kind=k,title=s[:150],url=r['image_url']));cnt[k]=cnt.get(k,0)+1
                except Exception as e:pass
                break
os.remove(f);json.dump(out,open(f'neg_{i}.json','w'));print(i,n,cnt,flush=True)
