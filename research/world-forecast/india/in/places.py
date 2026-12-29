# India and neighbours: all good stations; the 20 kept-away ones of the draw stay kept away. Land squares as the live service chooses them.
import sys; sys.path.insert(0,'.'); from draw import *
sys.path.insert(0,'../../europe-forecast/code'); from grid import Gauss,LL; from omfiles import OmFileReader as F; import fetchpick
s=pd.read_csv('stations.csv',keep_default_na=False); s=s[s.region=='India and neighbours']; ka=dict(zip(s.id,s.kept_away))
q=g[g.region=='India and neighbours']; out=[]
for x in q.itertuples():
    z=rate(x)
    if z and z[0]>=.8: out.append(dict(id=x.id,name=x.NAME.strip(),country=x.ISO_CODE,lat=x.lat,lon=x.lon,el=x.el,tz=z[1],kept_away=bool(ka.get(x.id,False)),drawn=x.id in ka))
P=pd.DataFrame(out); C=fetchpick.cells(P); json.dump(dict(P=out,C=C),open('in/places.json','w')); print(len(P),'kept away',P.kept_away.sum(),P.country.value_counts().to_dict())
for m,c in C.items(): e=np.array([x[2] for x in c]); print(m,'no land',(e<=-999).sum(),'>300 m',(np.abs(e-P.el)[e>-999]>300).sum())
