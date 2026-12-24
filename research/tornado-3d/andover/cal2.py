import numpy as np
from scipy.optimize import least_squares
import cal
from cal import G,P,sg,sp,ray,proj
W=np.array([(580,527),(610,517),(640,508),(670,501),(700,495),(745,486)],float); Ea=np.array([(420,512.5),(480,503.5),(560,491),(640,480),(700,472),(745,466)],float)
def lineres(c,pts,xL,h,g):
    # nearest pixel distance (vertical) from each point to the picture of the line x=xL, height h+g*(20-y)
    y=np.r_[np.linspace(38,-60,60),-60-np.geomspace(5,900,60)]; q=proj(c,np.c_[np.full(120,xL),y],h+g*(20-y)); o=np.argsort(q[:,0]); return pts[:,1]-np.interp(pts[:,0],q[o,0],q[o,1])
def fit(G,P,W,Ea,x0,lines=True):
    def res(z):
        c=z[:8]; q=proj(c,G,np.zeros(len(G))); s=np.hypot(sp,np.exp(c[6])*sg/np.maximum(np.hypot(*(G-c[:2]).T),5))
        r=[((q-P)/s[:,None]).ravel(),[(c[0]-92)/12,(c[1]-113)/10,(c[2]-9)/4,c[5]/.05,(c[7]-.6)/.4]]
        if lines: r+= [lineres(c,W,z[8],0,z[10])/3,lineres(c,Ea,z[9],.7,z[10])/3,[(z[8]-122.5)/2.5,(z[9]-141)/6,z[10]/.012]]
        return np.concatenate(r)
    return least_squares(res,x0,x_scale=[5,5,2,.1,.1,.05,.2,.3,3,3,.01])
if __name__=='__main__':
    x0=np.r_[np.load('cam0.npy'),122.5,141,0]
    s=fit(G,P,W,Ea,x0); z=s.x; print('cost',s.cost.round(2),'cam',z[:3].round(1),'angles',np.degrees(z[3:6]).round(1),'f',np.exp(z[6]).round(),'a',z[7].round(2),'lines x',z[8:10].round(1),'grade',z[10].round(4))
    print('ground misses px',(proj(z[:8],G,np.zeros(8))-P).round().tolist(),'line',lineres(z[:8],W,z[8],0,z[10]).round(1),lineres(z[:8],Ea,z[9],.7,z[10]).round(1))
    rng=np.random.default_rng(0); C=[]
    for _ in range(100):
        t=fit(G+rng.normal(0,1,G.shape)*sg[:,None],P+rng.normal(0,1,P.shape)*sp[:,None],W+np.c_[0*W[:,0],rng.normal(0,2)+rng.normal(0,1,6)],Ea+np.c_[0*Ea[:,0],rng.normal(0,2)+rng.normal(0,1,6)],np.r_[z[:8],122.5+rng.normal(0,2),141+rng.normal(0,5),0]); C.append(t.x[:8])
    C=np.array(C); np.save('camC.npy',C); np.save('cam0.npy',z[:8])
    for px in (1788,1687,1603,1394,1258,1080,979): A=np.array([ray(k,(px,440)) for k in C])[:,0,0]; print(px,'az %.1f +- %.1f'%(A.mean(),A.std()))
