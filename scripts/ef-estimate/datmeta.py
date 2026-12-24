import urllib.request,urllib.parse,json,time,re,sys,pandas as pd
U='https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer/0/'
def q(p,**a):
    a['f']='json'
    for i in range(6):
        try:
            r=json.load(urllib.request.urlopen(U+p+'?'+urllib.parse.urlencode(a),timeout=90))
            if 'error' in r:raise Exception(r['error'])
            return r
        except Exception as e:print('retry',repr(e)[:150]);time.sleep(5*2**i)
    raise SystemExit('gave up')
rx=re.compile(r'courtes|photo (by|from|credit)|credit|picture from|pic from|©|copyright|submitted|facebook|twitter|provided by|taken by|sent (by|in)|via |media|\btv\b|news',re.I)
last=0;rows=[]
while True:
    fs=q('query',where=f"objectid>{last} AND image IS NOT NULL AND efscale IN ('EF0','EF1','EF2','EF3','EF4','EF5')",outFields='objectid,stormdate,damage,damage_txt,dod,dod_txt,efscale,windspeed,lat,lon,office,qc,globalid,path_guid,surveytype,comments',returnGeometry='false',orderByFields='objectid',resultRecordCount=2000)['features']
    if not fs:break
    for f in fs:
        a=f['attributes'];c=a.pop('comments')or'';a['others']=bool(rx.search(c));a['casualty_words']=bool(re.search(r'fatal|death|died|killed|injur|victim|body',c,re.I));rows.append(a)
    last=fs[-1]['attributes']['objectid'];time.sleep(1.5)
d=pd.DataFrame(rows);d.to_pickle('dat/meta.pkl');print(len(d));print(d.efscale.value_counts(),d.qc.value_counts(dropna=False),d.others.mean(),d.casualty_words.mean());print(d.damage_txt.value_counts().head(35));print(pd.to_datetime(d.stormdate,unit='ms').dt.year.value_counts().sort_index())
i=d.objectid.sample(4,random_state=1).tolist()
print(json.dumps(q('queryAttachments',objectIds=','.join(map(str,i)),returnMetadata='false'))[:1500])
