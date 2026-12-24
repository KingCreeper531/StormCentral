import json,time,os,sys,urllib.request,urllib.parse,pandas as pd
U='https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer/0/'
part=int(sys.argv[1]);s=pd.read_pickle('dat/pick.pkl');ids=s.objectid.tolist()[part::2]
def get(u):
    for i in range(5):
        try:return urllib.request.urlopen(u,timeout=60).read()
        except Exception as e:
            if i==4:print('miss',repr(e)[:100],flush=True);return None
            time.sleep(4*2**i)
n=0
for k in range(0,len(ids),50):
    b=[i for i in ids[k:k+50] if not os.path.exists(f'dat/ph/{i}.jpg')]
    if not b:continue
    r=get(U+'queryAttachments?'+urllib.parse.urlencode(dict(objectIds=','.join(map(str,b)),f='json')));time.sleep(.5)
    if not r:continue
    for g in json.loads(r).get('attachmentGroups',[]):
        a=[x for x in g['attachmentInfos'] if x['name'].startswith('thumb') and x['size']<400000]
        if not a:a=[x for x in g['attachmentInfos'] if x['contentType'] in('image/jpeg','image/png') and x['size']<400000]
        if not a:continue
        d=get(f"{U}{g['parentObjectId']}/attachments/{a[0]['id']}");time.sleep(.25)
        if d and d[:2] in(b'\xff\xd8',b'\x89P'):open(f"dat/ph/{g['parentObjectId']}.jpg",'wb').write(d);n+=1
    print(k,n,flush=True)
print('done',n)
