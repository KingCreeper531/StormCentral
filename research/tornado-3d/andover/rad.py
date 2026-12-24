import glob,warnings,sys
import numpy as np
warnings.filterwarnings('ignore')
import pyart
from scipy.ndimage import uniform_filter1d
from multiprocessing import Pool
tr=np.load('track.npy')[::-1]; s=np.r_[0,np.cumsum(np.hypot(*np.diff(tr,axis=0).T))]
def one(f):
    r=pyart.io.read_nexrad_archive(f); st=r.time['units'][-9:-1]; s0=sum(int(x)*k for x,k in zip(st.split(':'),(3600,60,1))); out=[]
    la,lo=float(r.latitude['data'][0]),float(r.longitude['data'][0]); O=np.array([(lo+97.1187)*111320*.7913,(la-37.6921)*111200])
    for sw in range(r.nsweeps):
        if r.fixed_angle['data'][sw]>1.0 or np.ma.count(r.get_field(sw,'velocity'))<1000: continue
        o1=r.extract_sweeps([sw]); v=pyart.correct.dealias_region_based(o1,vel_field='velocity')['data']; az=np.radians(o1.azimuth['data']); rg=o1.range['data']
        o=np.argsort(az); az=az[o]; tt=s0+o1.time['data'][o]; v=np.ma.filled(v[o],np.nan); near=(rg>10000)&(rg<48000); n=v[:,near]; rg=rg[near]
        N=len(n)-5; pad=np.stack([n[k:N+k] for k in range(6)]); sd=lambda q:uniform_filter1d(np.nan_to_num(np.nanmean(q,0)),3,axis=1); d=sd(pad[3:6])-sd(pad[0:3]); a=(az[2:2+N]+az[3:3+N])/2
        x,y=O[0]+rg*np.sin(a)[:,None],O[1]+rg*np.cos(a)[:,None]
        D=np.full(x.shape,9e9); S=np.zeros(x.shape)
        box=(x>-9000)&(x<6000)&(y>-9000)&(y<12000); P=np.stack([x[box],y[box]],1); q=np.hypot(P[:,None,0]-tr[None,::4,0],P[:,None,1]-tr[None,::4,1]); D[box]=q.min(1); S[box]=s[::4][q.argmin(1)]
        w=np.where(D<900,d,-99); i=np.unravel_index(w.argmax(),w.shape); m=(w>0.75*w[i])&(np.hypot(x-x[i],y-y[i])<900); ww=w[m]
        out.append((float(tt[2+i[0]]),round(float(r.fixed_angle['data'][sw]),1),round(float(w[i]),0),float((S[m]*ww).sum()/ww.sum()),float(D[i])))
    return out
if __name__=='__main__':
    with Pool(3) as p: R=sorted(sum(p.map(one,sorted(glob.glob('l3/*'))),[]))
    c0=np.load('cam0.npy'); k=np.hypot(*(tr-c0[:2]).T).argmin()
    for t,e,d,S,off in R: print('%02d:%02d:%02d tilt %.1f change %d along %.2f km (camera at %.2f) off %d m'%(t//3600%24,t%3600//60,t%60,e,d,S/1000,s[k]/1000,off))
    np.save('radar.npy',np.array(R))
