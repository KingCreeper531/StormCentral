import fsspec,pyarrow.parquet as pq,json,glob,io,collections,numpy as np
from PIL import Image
a=[x for f in glob.glob('cap/*.json') for x in json.load(open(f))];print(len(a),collections.Counter(x[3] for x in a),flush=True)
G=collections.defaultdict(list)
for x in a:G[(x[0],x[1])].append(x)
want=dict(zip(['winter tree','mobile home','hail','demolition','fire','flood','quake','ruin','logging'],[90,90,90,800,420,245,170,300,123]));got=collections.Counter();out=json.load(open('look.json'));bk={(o['id']//100000,(o['id']%100000)//10000) for o in out};[G.pop(k,None) for k in bk];got.update(o['kind'] for o in out)
for step in range(170):
    # the part that adds most of what is still missing
    k=max(G,key=lambda k:sum(min(1,max(0,want[c]-got[c])/want[c]) for c in(x[3] for x in G[k])));xs=G.pop(k);i,g=k
    if all(got[c]>=want[c] for c in want):break
    try:t=pq.ParquetFile(fsspec.filesystem('http',client_kwargs={'trust_env':True}).open(f'https://huggingface.co/datasets/wikimedia/wit_base/resolve/main/data/train-{i:05d}-of-00330.parquet',block_size=2**24)).read_row_group(g,columns=['image.bytes','image_url','caption_attribution_description']);U=t['image_url'];Cc=t['caption_attribution_description'];t=t['image']
    except Exception as e:print(repr(e)[:80],flush=True);continue
    for _,_,n,c,s in xs:
        try:
            m=Image.open(io.BytesIO(t[n].as_py()['bytes'])).convert('RGB');z=np.asarray(m.resize((32,32)),float)
            if abs(z[...,0]-z[...,2]).mean()<4:continue
            m.thumbnail((256,256));q=i*100000+g*10000+n;m.save(f'look/{q}.jpg',quality=85);out.append(dict(id=q,kind=c,s=s));got[c]+=1
        except Exception:pass
    # ordinary pictures for training: houses and anything else
    import random,re,os;os.makedirs('ord2',exist_ok=True);R=random.Random(i*10+g);nn=[0,0];hit={x[2] for x in xs}
    for n in R.sample(range(len(U)),len(U)):
        if min(nn)>=5 or sum(nn)>=10:break
        c=(U[n].as_py().split('/')[-1].replace('_',' ')+' '+(Cc[n].as_py() or ''))[:300];h=bool(re.search(r'house|street|farm|barn|building|garden|village|road',c,re.I))
        if n in hit or nn[h]>=5 or not re.search(r'jpe?g$',U[n].as_py(),re.I) or re.search(r'tornado|hurricane|cyclone|typhoon|storm|damage|disaster|portrait|killed|victim',c,re.I):continue
        try:
            m=Image.open(io.BytesIO(t[n].as_py()['bytes'])).convert('RGB');z=np.asarray(m.resize((32,32)),float)
            if abs(z[...,0]-z[...,2]).mean()<4:continue
            m.thumbnail((256,256));m.save(f'ord2/{i*100000+g*10000+n}.jpg',quality=85);nn[h]+=1
        except Exception:pass
    del t;json.dump(out,open('look.json','w'))
    if step%25==0:print(step,len(out),dict(got),flush=True)
print('done',len(out),dict(got))
