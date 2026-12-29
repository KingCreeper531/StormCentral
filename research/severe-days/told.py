"""For telling the result of 2026 only: what is usual in the places that were given 15 % or more, and in all."""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.argv = [sys.argv[0], "told"]
import json, datetime as dt, numpy as np, final, repair
from final import line; from learn import lat, lon, w; from score import climate; from today import CLOSED
J=json.load(open(HERE+"/today-frozen.json")); clim=climate(final.T["any"],lat,lon,range(2000,2015)); T=np.load("truth-2026.npz")["any"]
for l in range(2,8):
    m=J["mapped"].get(str(l)); cols,own,to=[],None,None
    if m: cols=[repair.learn.NAMES.index(n) for n in m["names"]]; own,to=({(int(k[0]),int(k[1])):np.array(v) for k,v in m[x].items()} for x in("own","to"))
    P=line(J["correction"][str(l)],[repair.chances(l,repair.raw(CLOSED,l,clim,cols,own,to))]); Y=T[np.array([(d-dt.date(2026,1,1)).days+l-1 for d in CLOSED])]; K=clim[np.array([(d+dt.timedelta(l-1)).timetuple().tm_yday-1 for d in CLOSED])]
    W=np.broadcast_to(w,P.shape); s=lambda q,x: 100*(x*W)[q].sum()/W[q].sum(); a=np.ones(P.shape,bool); q=P>=.15
    print(l,f"15+: said {s(q,P):.1f} came {s(q,Y):.1f} usual {s(q,K):.1f} area {100*W[q].sum()/W.sum():.1f}; all: came {s(a,Y):.2f} usual {s(a,K):.2f}; share of places with report {100*(Y*W)[q].sum()/(Y*W).sum():.1f}; under 5%: area {100*W[P<.05].sum()/W.sum():.0f}, came {s(P<.05,Y):.1f}, share {100*(Y*W)[P<.05].sum()/(Y*W).sum():.0f}; under 2: came {s(P<.02,Y):.2f} share {100*(Y*W)[P<.02].sum()/(Y*W).sum():.0f}",flush=True)
