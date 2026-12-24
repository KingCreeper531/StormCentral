# One connection, a pause after every request, stops at the first refusal.
import json,time,os,sys,urllib.request,urllib.parse,urllib.error,pandas as pd
U='https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer/0/'
d=pd.read_pickle('dat/split2.pkl');d=d[~d.old_closed].sample(frac=1,random_state=21);d=d[d.groupby(['g','c']).cumcount()<30]
def get(u):
    for i in range(3):
        try:r=urllib.request.urlopen(u,timeout=60).read();time.sleep(.45);return r
        except urllib.error.HTTPError as e:
            if e.code in(401,403,429,503):print('REFUSED',e.code,'stopping',flush=True);sys.exit(1)
            time.sleep(10)
        except Exception as e:print('slow',repr(e)[:80],flush=True);time.sleep(20)
T=d[~d.judge];J=d[d.judge];lo=lambda x:x[x.c<3]
# strong ones first, then what people would send; about 5,000 in all
Q=[('J strong',J[J.c>=3],400),('T strong',T[T.c>=3],1100)]
for k,j,t in(('house',300,850),('mobile home',120,450),('farm building',150,500),('tree',200,350),('other building',80,250),('pole',50,100),('other',50,100)):Q+=[('J '+k,lo(J)[lo(J).kind==k],j),('T '+k,lo(T)[lo(T).kind==k],t)]
tot=0
for nm,q,want in Q:
    n=0;ids=q.objectid.tolist()
    for k in range(0,len(ids),40):
        if n>=want:break
        r=get(U+'queryAttachments?'+urllib.parse.urlencode(dict(objectIds=','.join(map(str,ids[k:k+40])),f='json')))
        for g in json.loads(r or b'{}').get('attachmentGroups',[]):
            a=[x for x in g['attachmentInfos'] if x['name'].startswith('thumb') and x['size']<400000];f=f"dat/ph2/{g['parentObjectId']}.jpg"
            if n>=want or not a:continue
            if not os.path.exists(f):
                b=get(f"{U}{g['parentObjectId']}/attachments/{a[0]['id']}")
                if not b or b[:2] not in(b'\xff\xd8',b'\x89P'):continue
                open(f,'wb').write(b)
            n+=1;tot+=1
    print(nm,n,'of',want,'total',tot,time.strftime('%H:%M'),flush=True)
print('ALL DONE',tot)
