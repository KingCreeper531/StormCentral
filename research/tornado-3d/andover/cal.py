import numpy as np
from scipy.optimize import least_squares
from PIL import Image
# metres east/north of 37.6921,-97.1187 ; pixels in the 1843x1152 enlarged frame
L=[((91,83.5),(1115,790),2.5,14),((81,83.5),(1335,790),2.5,14),((118,63.5),(490,635),2.5,10),((111.5,62),(650,635),2.5,10),
   ((62,67),(1630,683),4,25),((127,38),(545,560),4,25),((88,-20),(1115,505),5,18),((30,-112),(1365,500),7,12)]
G=np.array([l[0] for l in L],float); P=np.array([l[1] for l in L],float); sg=np.array([l[2] for l in L]); sp=np.array([l[3] for l in L])
U0,V0=921.5,576.
def proj(c,xy,z):
    x,y,h,yaw,pit,rol,lf,a=c; a=np.clip(a,0.02,1); f=np.exp(lf)
    d=np.stack([xy[:,0]-x,xy[:,1]-y,z-h],1)
    cy,sy,cp,sp_=np.cos(yaw),np.sin(yaw),np.cos(pit),np.sin(pit); F=np.array([sy*cp,cy*cp,sp_]); R=np.array([cy,-sy,0]); D=np.cross(F,R)
    q=np.stack([d@R,d@D,d@F],1); th=np.arctan2(np.hypot(q[:,0],q[:,1]),q[:,2]); r=f*np.tan(a*th)/a; n=np.hypot(q[:,0],q[:,1])+1e-9
    u,v=r*q[:,0]/n,r*q[:,1]/n; cr,sr=np.cos(rol),np.sin(rol); return np.stack([U0+cr*u-sr*v,V0+sr*u+cr*v],1)
def ray(c,px):
    x,y,h,yaw,pit,rol,lf,a=c; a=np.clip(a,0.02,1); f=np.exp(lf); px=np.atleast_2d(px).astype(float); u,v=px[:,0]-U0,px[:,1]-V0
    cr,sr=np.cos(rol),np.sin(rol); u,v=cr*u+sr*v,-sr*u+cr*v; r=np.hypot(u,v)+1e-9; th=np.arctan(a*r/f)/a
    cy,sy,cp,sp_=np.cos(yaw),np.sin(yaw),np.cos(pit),np.sin(pit); F=np.array([sy*cp,cy*cp,sp_]); R=np.array([cy,-sy,0]); D=np.cross(F,R)
    w=np.cos(th)[:,None]*F+np.sin(th)[:,None]*((u/r)[:,None]*R+(v/r)[:,None]*D)
    return np.degrees(np.arctan2(w[:,0],w[:,1]))%360, np.degrees(np.arcsin(w[:,2]))
def fit(G,P,x0):
    def res(c):
        q=proj(c,G,np.zeros(len(G))); s=np.hypot(sp,np.exp(c[6])*sg/np.maximum(np.hypot(*(G-c[:2]).T),5))
        return np.concatenate([((q-P)/s[:,None]).ravel(),[(c[0]-92)/12,(c[1]-113)/10,(c[2]-9)/4,c[5]/.05,(c[7]-.6)/.4]])
    return least_squares(res,x0,x_scale=[5,5,2,.1,.1,.05,.2,.3])
x0=[92,113,9,np.radians(172),np.radians(-8),0,np.log(1050),.6]
def main():
    s=fit(G,P,x0); c=s.x
    print('cost',s.cost,'cam',c[:3].round(1),'yaw pitch roll',np.degrees(c[3:6]).round(1),'f',np.exp(c[6]).round(),'a',c[7].round(2)); print((proj(c,G,np.zeros(8))-P).round())
    rng=np.random.default_rng(0); C=[]
    for _ in range(150):
        t=fit(G+rng.normal(0,1,G.shape)*sg[:,None],P+rng.normal(0,1,P.shape)*sp[:,None],c); C.append(t.x)
    C=np.array(C); np.save('camC.npy',C); np.save('cam0.npy',c); print('spread',C.std(0).round(3))
    for px in ((1820,430),(1720,420),(1582,430),(1490,430),(1371,430),(1286,430),(921,440)):
        A=np.array([ray(k,px) for k in C])[:,:,0]; print(px,'az %.1f +- %.1f  el %.1f +- %.1f'%(A[:,0].mean(),A[:,0].std(),A[:,1].mean(),A[:,1].std()))
    im=np.asarray(Image.open('track_s.png')).astype(int); m=(abs(im-[255,165,0]).sum(2)<60); T=[]
    for y in range(35,808):
        x=np.flatnonzero(m[y])
        if len(x): T.append((x.mean(),y))
    T=np.array(T); la=37.6262+(810-T[:,1])/ (780/0.1566); lo=-97.1928+(T[:,0]-24)/(438/0.1112)
    tr=np.stack([(lo+97.1187)*111320*.7913,(la-37.6921)*111200],1); np.save('track.npy',tr)
    d=tr-c[:2]; az=np.degrees(np.arctan2(d[:,0],d[:,1]))%360; R=np.hypot(*d.T)
    for k in range(len(tr)-1,-1,-25): print('track',(d[k]/1000).round(2),'az',az[k].round(1),'km',(R[k]/1000).round(2)) if d[k,1]<600 else None
    k=R.argmin(); print('closest',R[k],d[k])
if __name__=='__main__': main()
