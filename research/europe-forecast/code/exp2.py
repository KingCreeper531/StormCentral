# hourly temperature, wind, sky: every third hour, mixes chosen before
import sys; sys.path.insert(0,'scr')
from mix import *
from concurrent.futures import ProcessPoolExecutor as P
z=dict(np.load('w/hourly.npz')); SRC=['best','ifs','aifs','eu','glo','d2','uk2','ukg','nor','knmi','dmi','arp','gem','gfs','aro']; I=SRC.index
FIRST=int(sys.argv[2]); LAST=int(sys.argv[3]); TFIRST=int(sys.argv[4]) if len(sys.argv)>4 else 0
NOUK=[I(s) for s in 'ifs aifs eu glo d2 nor knmi dmi arp gem gfs aro'.split()]
V={'raw weights':dict(members=NOUK,mode='none'),'place':dict(members=NOUK),'neighbours':dict(members=NOUK,mode='near',W=near_weights(300,200),c=2),'best place':dict(members=[0])}
def go(a):
    v,n,h=a; ix=[D*24+h for D in range(8)]; F=z['F_'+v][:,:,:,ix];O=z['O_'+v][:,:,ix]; x,_=run_mix(F,O,runs=range(FIRST,LAST+1),**V[n]); return v,n,h,x,F[:,0],O
if __name__=='__main__':
    vs=sys.argv[1].split(',')
    with P(4) as ex: res=list(ex.map(go,[(v,n,h) for v in vs for n in V for h in range(0,24,3)]))
    for v in vs:
        print('==',v,'every third hour, runs',FIRST,LAST)
        for n in V:
            R=[r for r in res if r[0]==v and r[1]==n]; l=[];e=[]
            for D in range(8):
                r=np.arange(max(FIRST,TFIRST-D),LAST+1-D); 
                if len(r)<3: continue
                A=np.concatenate([q[3][r,:,D] for q in R],1);B=np.concatenate([q[4][r,:,D] for q in R],1);O=np.concatenate([q[5][r,:,D] for q in R],1); s=score(A,B,O,True); l.append(f'{s[2]:5.1f}({s[3]:.0f},{s[4]:.0f})'.rjust(13)); e.append(f'{s[1]:13.3f}')
            if n=='raw weights': print('best match error'.ljust(16),' '.join(e))
            print(n.ljust(16),' '.join(l),flush=True)
