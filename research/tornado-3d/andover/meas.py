import numpy as np
from cal import ray
C=np.load('camC.npy'); z=np.load('along.npz'); D=z['D']
# left and right edges read by hand: row, left, right (pixels of the 768-wide picture)
E={90:[(72,706,723),(80,709,721.5),(90,712,721),(100,714.5,720.5),(110,716.5,721.5),(120,717.5,722),(130,718,721),(140,719,720.5)],
   125:[(52,691.5,716.5),(60,694.5,714.5),(70,696.5,712.5),(80,698.5,711),(90,700,710),(100,699.5,708.5),(110,699,706),(120,697,703),(130,698,701)],
   165:[(28,651.5,679),(40,655.5,680),(50,660,681.5),(60,663.5,682),(70,665,681.5),(80,666,680.5),(90,666.5,679),(100,667.5,677.5),(110,667.5,675),(120,670,673)],
   175:[(28,632,659),(40,636,660),(50,639,660),(60,641.5,660.5),(70,643.5,661),(80,645.5,661),(90,648,661),(100,650,661),(110,650,659.5),(120,648,657),(130,647,653),(138,646.5,650.5)]}
rng=np.random.default_rng(3); out={}
ix={90:0,125:1,165:3,175:4}
for t,e in E.items():
    e=np.array(e); R=[]
    for k in range(len(C)):
        d=D[k,ix[t]]; n=rng.normal(0,.7,(len(e),2)); l=ray(C[k],np.c_[(e[:,1]+n[:,0])*2.4,e[:,0]*2.4]); r=ray(C[k],np.c_[(e[:,2]+n[:,1])*2.4,e[:,0]*2.4])
        h=d*np.tan(np.radians((l[1]+r[1])/2))/1+C[k][2]; w=np.radians(r[0]-l[0])*d; m=np.radians((l[0]+r[0])/2); R.append(np.c_[h,w,m*d-m[-1]*d])
    R=np.array(R); q=np.quantile(R,[.05,.5,.95],0); out[t]=q
    print('t',t,'dist',np.quantile(D[:,ix[t]],[.05,.5,.95]).round(-1)); 
    for i in range(len(e)): print('   row %d height %d (%d-%d) width %d (%d-%d) across %d'%(e[i,0],q[1,i,0],q[0,i,0],q[2,i,0],q[1,i,1],q[0,i,1],q[2,i,1],q[1,i,2]))
np.savez('meas.npz',**{str(k):v for k,v in out.items()})
