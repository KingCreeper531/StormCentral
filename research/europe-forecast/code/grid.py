import numpy as np,functools
from omfiles import OmFileReader as R
D2R=np.pi/180; RE=6371229.0
def hs(m): return R(f'w/static/{m}.om')
class LL:
    def __init__(s,m,lat0,lon0,dy,dx): s.m,s.a,s.b,s.dy,s.dx=m,lat0,lon0,dy,dx
    def ix(s,lat,lon): return int(round((lat-s.a)/s.dy)),int(round((lon-s.b)/s.dx))
class LCC:
    def __init__(s,m,lat0,lon0,lat1,sw,ne,shape):
        s.m=m;s.n=np.sin(lat1*D2R);s.lon0=lon0;s.F=np.cos(lat1*D2R)*np.tan(np.pi/4+lat1*D2R/2)**s.n/s.n;s.r0=s.rho(lat0)
        x0,y0=s.p(*sw);x1,y1=s.p(*ne);s.x0,s.y0=x0,y0;s.dx=(x1-x0)/(shape[1]-1);s.dy=(y1-y0)/(shape[0]-1)
    def rho(s,lat): return RE*s.F/np.tan(np.pi/4+lat*D2R/2)**s.n
    def p(s,lat,lon):
        r=s.rho(lat);d=(lon-s.lon0+180)%360-180;t=s.n*d*D2R;return r*np.sin(t),s.r0-r*np.cos(t)
    def ix(s,lat,lon): x,y=s.p(lat,lon);return int(round((y-s.y0)/s.dy)),int(round((x-s.x0)/s.dx))
class LAEA(LCC):
    def __init__(s,m,lat0,lon0,sw,ne,shape):
        s.m=m;s.l0=lat0*D2R;s.lon0=lon0;x0,y0=s.p(*sw);x1,y1=s.p(*ne);s.x0,s.y0=x0,y0;s.dx=(x1-x0)/(shape[1]-1);s.dy=(y1-y0)/(shape[0]-1)
    def p(s,lat,lon):
        a=lat*D2R;d=(lon-s.lon0)*D2R;k=np.sqrt(2/(1+np.sin(s.l0)*np.sin(a)+np.cos(s.l0)*np.cos(a)*np.cos(d)))
        return RE*k*np.cos(a)*np.sin(d),RE*k*(np.cos(s.l0)*np.sin(a)-np.sin(s.l0)*np.cos(a)*np.cos(d))
class Gauss:
    def __init__(s,m,N=1280):
        s.m=m;x,_=np.polynomial.legendre.leggauss(64) if 0 else (None,None)
        k=np.arange(1,2*N+1);th=np.pi*(4*k-1)/(4*2*N+2);s.lat=90-(th+1/(8*(2*N)**2)/np.tan(th))/D2R  # asymptotic gaussian latitudes, north first
        n=np.minimum(k,2*N+1-k);s.nx=16+4*n;s.off=np.concatenate([[0],np.cumsum(s.nx)[:-1]])
    def ix(s,lat,lon):
        j=int(np.abs(s.lat-lat).argmin());i=int(round((lon%360)/(360/s.nx[j])))%s.nx[j];return 0,int(s.off[j]+i)
class XY:
    def __init__(s,m):
        r=R(f'w/static/{m}.xy.om');c={r.get_child_by_index(i).name:r.get_child_by_index(i) for i in range(r.num_children)}
        s.m=m;s.lat=c['lat'][0,:];s.lon=c['lon'][0,:]
    def ix(s,lat,lon): d=(s.lat-lat)**2+((s.lon-lon)*np.cos(lat*D2R))**2;return 0,int(d.argmin())
@functools.lru_cache
def grid(m):
    return {'ecmwf_ifs':lambda:Gauss(m),'ecmwf_ifs025':lambda:LL(m,-90,-180,.25,.25),'ecmwf_aifs025_single':lambda:LL(m,-90,-180,.25,.25),
    'ukmo_global_deterministic_10km':lambda:LL(m,-90,-180,.09375,.140625),'ukmo_uk_deterministic_2km':lambda:LAEA(m,54.9,-2.5,(44.508755,-17.152863),(61.92511,15.352753),(970,1042)),
    'metno_nordic_pp':lambda:LCC(m,63.,15.,63.,(52.302723,1.918457),(72.18527,41.764282),(2321,1796)),
    'knmi_harmonie_arome_netherlands':lambda:LL(m,49.,0.,.018,.029),'dmi_harmonie_arome_europe':lambda:LCC(m,55.5,-8.,55.5,(39.670998,-25.421997),(62.667618,40.069855),(1606,1906)),
    'meteofrance_arpege_europe':lambda:LL(m,20,-32,.1,.1),'meteofrance_arome_france_hd':lambda:LL(m,37.5,-12,.01,.01),'cmc_gem_gdps_15km':lambda:LL(m,-90,-180,.15,.15),
    'ncep_gfs013':lambda:LL(m,-89.912125,-180,0.11714935,0.1171875)}.get(m,lambda:XY(m))()
