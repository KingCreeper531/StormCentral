import numpy as np; from scipy.spatial import cKDTree; from omfiles import OmFileReader as R
la=np.arange(72,32.99,-.125); lo=np.arange(-25,42.01,.125); LO,LA=np.meshgrid(lo,la)
X=lambda a,o:np.stack([np.cos(np.radians(a))*np.cos(np.radians(o)),np.cos(np.radians(a))*np.sin(np.radians(o)),np.sin(np.radians(a))],-1)
for m,n in(('dwd_icon_eu_native','eu'),('dwd_icon_global_native','glo')):
    r=R(f'w/static/{m}.xy.om'); c={r.get_child_by_index(i).name:r.get_child_by_index(i) for i in range(r.num_children)}; a,o=c['lat'][0,:],c['lon'][0,:]
    d,i=cKDTree(X(a,o)).query(X(LA,LO)); np.save(f'w/remap_{n}.npy',i.astype(np.int32)); print(n,LA.shape,i.max())
