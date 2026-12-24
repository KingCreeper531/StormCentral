import json,time,os,sys,urllib.parse,pandas as pd
sys.argv=[sys.argv[0],sys.argv[1]];part=int(sys.argv[1])
src=open('datget.py').read().split('n=0\n')[0].replace("'dat/pick.pkl'","'dat/pick.pkl'");exec(src)
m=pd.read_pickle('dat/match.pkl').query('~fit');m=m[m.groupby('id').id.transform('size')>=10].sample(frac=1,random_state=11);m=m[m.groupby('id').cumcount()<22];G=[(i,x.objectid.tolist()) for i,x in m.groupby('id')][part::2];n=0;out=[]
for k in range(0,len(G),4):
    ch=G[k:k+4];r=get(U+'queryAttachments?'+urllib.parse.urlencode(dict(objectIds=','.join(str(o) for _,l in ch for o in l),f='json')));time.sleep(.4)
    if not r:continue
    A={g['parentObjectId']:[x for x in g['attachmentInfos'] if x['name'].startswith('thumb') and x['size']<400000] for g in json.loads(r).get('attachmentGroups',[])}
    for i,l in ch:
        c=0
        for o in l:
            if c==10:break
            if not A.get(o):continue
            f=f'dat/ph/{o}.jpg'
            if not os.path.exists(f):
                d=get(f"{U}{o}/attachments/{A[o][0]['id']}");time.sleep(.2)
                if not d or d[:2] not in(b'\xff\xd8',b'\x89P'):continue
                open(f,'wb').write(d)
            out.append((i,o));c+=1;n+=1
    if k%80==0:print(k,len(G),n,flush=True);pd.DataFrame(out,columns=['id','objectid']).to_pickle(f'dat/ten{part}.pkl')
pd.DataFrame(out,columns=['id','objectid']).to_pickle(f'dat/ten{part}.pkl');print('done',n,flush=True)
