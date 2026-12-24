import pyarrow.parquet as pq,re,os,io,json,sys,subprocess
from PIL import Image
K={'H':r'rubble|collapsed (house|building|roof|barn)|(house|building|barn|roof)s? (that )?(had |has )?collapsed|earthquake damage|damage[sd]? (from|by|after|in|during) the .{0,30}(earthquake|flood|fire|quake)|(burnt|burned)[- ](out|down)|after the (fire|earthquake|flood)|flood damage|(gutted|destroyed) by (a )?fire|wildfire damage|(house|building)s? destroyed|partially demolished|being demolished|demolition (of|in progress)|(ruined|derelict|dilapidated|collapsing) (barn|house|cottage|farm|shed)|debris|fallen tree|uprooted|ice storm|snapped tree|blowdown|hail damage'}
bad=re.compile(r'debris (flow|disk|field)|space debris|marine debris|tornado|hurricane|cyclone|typhoon|windstorm|\bmap\b|diagram|chart|painting|engraving|drawing|logo|portrait|poster|plan of|coat of arms|killed|bod(y|ies)|victim|funeral|\.svg|stamp|barn owl|barn swallow',re.I)
i=int(sys.argv[1]);f=f'neg/hs{i}.parquet';subprocess.run(['curl','-sL','-m','600','-o',f,f'https://huggingface.co/datasets/wikimedia/wit_base/resolve/main/data/train-{i:05d}-of-00330.parquet'],check=True)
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
                    m.thumbnail((256,256));q=90000000+i*100000+n;m.save(f'neg/{q}.jpg',quality=80);out.append(dict(id=q,kind=k,title=s[:150],url=r['image_url']));cnt[k]=cnt.get(k,0)+1
                except Exception as e:pass
                break
os.remove(f);json.dump(out,open(f'hard_{i}.json','w'));print(i,n,cnt,flush=True)
