import subprocess,json,collections
ids=set(json.load(open('data/models/ca/places.json')))|set(json.load(open('data/models/cb/places.json')))
p=subprocess.Popen("curl -s --retry 5 https://noaa-ghcn-pds.s3.amazonaws.com/csv.gz/by_year/2026.csv.gz | gunzip | grep '^CA' | awk -F, '$2>=20260301 && ($3==\"TMAX\"||$3==\"TMIN\"||$3==\"PRCP\")'",shell=True,stdout=subprocess.PIPE,text=True); o=collections.defaultdict(lambda:collections.defaultdict(dict))
for l in p.stdout:
    c=l.split(',')
    if c[0] in ids and not c[5].strip(): o[c[0]][c[1]][c[2]]=int(c[3])/10
json.dump(o,open('data/models/truth_ca.json','w')); print(len(o),min(len(v) for v in o.values()))
