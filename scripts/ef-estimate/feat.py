import json,gzip,numpy as np,os
S=__import__('os').environ['EF_DIR']+'/work/'
def load(id):
    b=gzip.open(f'{S}patches/{id}.bin.gz').read();n=int.from_bytes(b[:4],'little');h=json.loads(b[4:4+n]);d=np.frombuffer(b[4+n:],dtype='<i2');o=0
    for s in h['sweeps']:
        s['m']={}
        for q in s['blocks']:
            k=q['nr']*q['ng'];x=d[o:o+k].astype(np.float32).reshape(q['nr'],q['ng']);o+=k;x=x.copy();x[x==-32768]=np.nan
            s['m'][q['name']]=(x/q['k'],np.array(q['az']),q['r0']+q['dr']*np.arange(q['ng']))
    assert o==len(d);return h
def xy(s,name):
    v,az,r=s['m'][name];a=np.radians((az-s['az']+540)%360-180)[:,None];R=r[None]*np.cos(np.radians(s['el']))
    return R*np.sin(a),R*np.cos(a)-s['km']   # across (clockwise +), along; km from the expected spot
def height(s,km=None):
    km=s['km'] if km is None else km;return km*np.tan(np.radians(s['el']))+km*km/(2*8494.7)
def med3(v):
    p=np.pad(v,((0,0),(1,1)),constant_values=np.nan);a=np.stack([p[:,:-2],p[:,1:-1],p[:,2:]])
    n=np.isfinite(a).sum(0)
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter('ignore');m=np.nanmedian(a,0)
    m[(n<2)|~np.isfinite(v)]=np.nan;return m
def pairs(v,x,y,S,Ds):
    """Strongest (out-in)/2 kt, both turning ways, per largest distance; its middle."""
    ok=np.isfinite(v)&(np.abs(x)<S+max(Ds)/2)&(np.abs(y)<S+max(Ds)/2)
    vv,xx,yy=v[ok],x[ok],y[ok];out={D:(0.,0.,0.,0.,1) for D in Ds}
    if len(vv)<10:return out
    # only the outer values can make the strongest pair
    n=500;o=np.argsort(vv);A,B=o[:n],o[-n:]
    dv=(vv[B][None]-vv[A][:,None])/2;dx=xx[B][None]-xx[A][:,None];dy=yy[B][None]-yy[A][:,None]
    mx=(xx[B][None]+xx[A][:,None])/2;my=(yy[B][None]+yy[A][:,None])/2;d=np.hypot(dx,dy)
    base=(np.abs(dy)<=np.abs(dx))&(np.hypot(mx,my)<=S)
    for D in Ds:
        q=np.where(base&(d<=D),dv,-1);i=np.unravel_index(q.argmax(),q.shape)
        if q[i]>0:out[D]=(float(q[i]),float(mx[i]),float(my[i]),float(d[i]),1 if dx[i]>0 else -1)
    return out
def debris_at(s,cx,cy,rad,ref=30,rho=.82):
    if not all(k in s['m'] for k in('REF','RHO')):return 0.,1.
    c,az,r=s['m']['RHO'];x,y=xy(s,'RHO');z,az2,r2=s['m']['REF']
    ia=np.abs((az[:,None]-az2[None]+540)%360-180).argmin(1);ig=np.clip(np.round((r-r2[0])/(r2[1]-r2[0])).astype(int),0,len(r2)-1)
    Z=z[ia][:,ig];near=np.hypot(x-cx,y-cy)<=rad
    hit=near&(Z>=ref)&(c<rho)&(c>.2)
    w=np.radians(np.median(np.abs(np.diff(np.unwrap(np.radians(az)))))*57.2958) if len(az)>1 else .0087
    q=near&(Z>=ref)&np.isfinite(c)
    return float((hit*(r[None]*w*(r[1]-r[0]))).sum()),float(np.nanpercentile(c[q],5)) if q.sum()>5 else 1.
def sweeps(id,S=6.):
    h=load(id);out=[]
    for s in h['sweeps']:
        if s['kind']!='low' or 'VEL' not in s['m']:continue
        v=s['m']['VEL'][0];x,y=xy(s,'VEL');Ds=(2.,4.,9.3)
        a=pairs(v,x,y,S,Ds);b=pairs(med3(v),x,y,S,Ds)
        n=np.where(np.hypot(x,y)<=S,np.abs(s['m']['NROT'][0]),np.nan)
        cx,cy=b[4.][1],b[4.][2]
        ar,mr=debris_at(s,cx,cy,3.)
        r=dict(id=id,vol=s['vol'],t=s['t'],km=s['km'],hgt=height(s),nyq=s['nyq'],nrot=float(np.nanmax(n)) if np.isfinite(n).any() else 0.,tds=ar,rho5=mr,cx=cx,cy=cy,
               app=sum(1 for q in s['areas'] if abs((q['az']-s['az']+540)%360-180)*np.pi/180*s['km']<10 and abs(q['km']-s['km'])<10))
        for D in Ds:r[f'r{D:g}'],r[f'm{D:g}']=a[D][0],b[D][0]
        r['off']=np.hypot(cx,cy);r['turn']=b[4.][4];r['sep']=b[4.][3]
        top=height(s) if ar>=.5 else 0.
        for u in sorted((u for u in h['sweeps'] if u['kind']=='up' and u['vol']==s['vol']),key=lambda u:u['el']):
            if debris_at(u,cx,cy,4.)[0]>=.5 and top>0:top=height(u)
            else:break
        r['tdstop']=top;out.append(r)
    return out
