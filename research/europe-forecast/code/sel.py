import json,numpy as np
st=[s for s in json.load(open('w/iem_stations.json')) if s['online'] and s['lat'] and not(s['cc']=='TR' and s['lon']>37) and s['lat']>34 and -25<s['lon']<42 and len(s['id'])==4]
must="LOWI LSGS LSZS LOWK LSZH LSMD LFLB LIPB LFKJ LFKB LIEE LICC LEPA LEMD LPPT LGAV LGIR LGTS LCLK LROP LBSF LYBE UKBB LTBA LTAC BIRF BIKF BIAR ENTC ENGM ENBR ESSA ESPA EFHK EFIV EKCH EGLL EGPD EGPO EGPB EIDW EINN LFPG LFBO LFRB LFLL LFML EHAM EBBR EDDF EDDM EDDH EDDB EPWA EPKK LKPR LHBP LZIB LJLJ LDZA LDSP EYVI EVRA EETN LIRF LIMC LIPZ LIBD LPPR LEBL LEZL LEVC LECO LEGR".split()
xyz=np.array([[np.cos(np.radians(s['lat']))*np.cos(np.radians(s['lon'])),np.cos(np.radians(s['lat']))*np.sin(np.radians(s['lon'])),np.sin(np.radians(s['lat'])),(s['elev'] or 0)/6371e3*150] for s in st])
ids=[s['id'] for s in st]; pick=[ids.index(m) for m in must if m in ids]
d=np.min(np.linalg.norm(xyz[:,None]-xyz[pick][None],axis=2),axis=1)
while len(pick)<270:
    k=int(d.argmax()); pick.append(k); d=np.minimum(d,np.linalg.norm(xyz-xyz[k],axis=1))
out=[st[k] for k in pick]; json.dump(out,open('w/sel.json','w'))
import collections; print(len(st),len(out),collections.Counter(s['cc'] for s in out)); print([m for m in must if m not in ids])
