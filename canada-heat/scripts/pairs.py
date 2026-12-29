import json,math
e=json.load(open('ecc.json'));a=json.load(open('iem.json'))
def km(p,q):
    r=math.radians;x=(r(q[0]-p[0]))*math.cos(r((p[1]+q[1])/2));y=r(q[1]-p[1]);return 6371*math.hypot(x,y)
air=[(i,p['sname'],p['elevation'],c,pr) for pr,l in a.items() for i,p,c in l if i[:2] in('CY','CZ') and (p['archive_begin'] or '9')<'2020-12' and (p['archive_end'] or '9999')>'2025-03']
print('airports',len(air))
P=[]
for p,c in e:
    if not(p['HLY_FIRST_DATE'] and p['HLY_FIRST_DATE']<'2020-12' and p['HLY_LAST_DATE']>'2025-03'): continue
    if c[1]>56 or not p['ELEVATION']: continue
    h=float(p['ELEVATION'])
    n=sorted((round(km(c,x[3]),1),x[0],x[1],round((x[2] or 0)-h)) for x in air if km(c,x[3])<20 and abs((x[2] or 0)-h)<=500)
    if n: P.append((p['STATION_NAME'],p['PROV_STATE_TERR_CODE'],p['TC_IDENTIFIER'],p['CLIMATE_IDENTIFIER'],c[1],c[0],h,n))
print(len(P))
for x in P: print(x[:4],x[6],x[7][:3])
json.dump(P,open('pairs.json','w'))
