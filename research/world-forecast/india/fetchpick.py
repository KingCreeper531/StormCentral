import numpy as np
from omfiles import OmFileReader as F; from grid import Gauss,LL; import s3fs
def cells(P):
    G={'ecmwf_ifs':Gauss('x'),'ecmwf_aifs025_single':LL('x',-90,-180,.25,.25),'ncep_gfs013':LL('x',-89.912125,-180,0.11714935,0.1171875)}; C={}
    for m in G:
        H=F(f'static/{m}.om')[:]; H=np.where(np.isfinite(H),H,-999); g=G[m]; C[m]=[]
        for la,lo,el in zip(P.lat,P.lon,P.el):
            j,i=g.ix(la,lo)
            if m=='ecmwf_ifs':
                r=int(np.searchsorted(g.off,i,'right')-1); n=[(0,i)]
                for q in (r-1,r,r+1): c=int(round((lo%360)/(360/g.nx[q]))); n+=[(0,int(g.off[q]+(c+k)%g.nx[q])) for k in(-1,0,1)]
            else: n=[(j,i)]+[(j+a,i+b) for a in(-1,0,1) for b in(-1,0,1)]
            e=[float(H[a,b]) for a,b in n]
            if e[0]>-999 and abs(e[0]-el)<=100: C[m].append((*n[0],e[0])); continue
            L=[(abs(x-el),k) for k,x in enumerate(e) if x>-999]; k=min(L)[1] if L else 0; C[m].append((*n[k],e[k]))
    return C
