"""depth measures at points from dem.npy"""
import numpy as np,json,math
D=np.load('data/valley/dem.npy');x0,y0,Z=np.load('data/valley/dem_org.npy')
D=np.maximum(D,-90)
def px(la,lo):
    n=2**Z*256;return (lo+180)/360*n-x0*256,(1-np.arcsinh(np.tan(np.radians(la)))/np.pi)/2*n-y0*256
def depth(la,lo,el=None):
    x,y=px(la,lo);r=156543.034*math.cos(math.radians(la))/2**Z  # m per pixel
    xi,yi=int(x),int(y);o={}
    R=int(25000/r)+1;w=D[max(0,yi-R):yi+R+1,max(0,xi-R):xi+R+1];Y,X=np.ogrid[:w.shape[0],:w.shape[1]];q=np.hypot(Y-min(yi,R),X-min(xi,R))*r
    own=np.median(D[yi-1:yi+2,xi-1:xi+2]);e=own
    for k in(10,25):o[f'tpi{k}']=e-w[q<=k*1000].mean()
    o['above10']=e-np.percentile(w[q<=10000],10);o['dem']=own;o['relief10']=np.percentile(w[q<=10000],90)-np.percentile(w[q<=10000],10);return o
if __name__=='__main__':
    S=json.load(open('data/dense/st.json'));ids=sorted(S);T={k:[] for k in('tpi10','tpi25','above10','dem','relief10')}
    for i in ids:
        d=depth(S[i]['lat'],S[i]['lon'])
        for k in T:T[k].append(d[k])
    np.savez('data/valley/depth.npz',**{k:np.array(v) for k,v in T.items()});el=np.array([S[i]['elev'] for i in ids],float);print('dem-own',np.nanpercentile(np.array(T['dem'])-el,[1,25,50,75,99]))
    for i in('SLC','BIL','ABQ','RNO','BZN','BIH','SHR','BKE','RDM','TVL','LXV','PUB','DEN'):print(i,{k:round(float(T[k][ids.index(i)])) for k in T})
