import sys; sys.path.insert(0,'scr')
from mix import *
from concurrent.futures import ProcessPoolExecutor as P
z=dict(np.load('w/daily.npz')); src=list(z['src']); I=src.index
LAST=int(sys.argv[2]) if len(sys.argv)>2 else 49; FIRST=20
NOUK=[I(s) for s in 'ifs aifs eu glo d2 nor knmi dmi arp gem gfs aro'.split()]; ALL=NOUK+[I('ukg'),I('uk2')]
SM=[I(s) for s in 'ifs aifs eu glo d2 nor knmi dmi aro'.split()]
Wn=near_weights()
V={'raw equal':dict(members=NOUK,mode='none',equal=True),'raw weights':dict(members=NOUK,mode='none'),'place':dict(members=NOUK),'place+UK':dict(members=ALL),'place few':dict(members=SM),
'neighbours':dict(members=NOUK,mode='near',W=Wn,c=2),'neigh far':dict(members=NOUK,mode='near',W=near_weights(300,200),c=2),
'place tau10':dict(members=NOUK,tau=10),'place tau40':dict(members=NOUK,tau=40),'place c8':dict(members=NOUK,c=8),'place allreg':dict(members=NOUK,region=False),
'best place':dict(members=[0]),'ifs place':dict(members=[I('ifs')]),'ifs+eu+aifs':dict(members=[I('ifs'),I('eu'),I('aifs'),I('glo')])}
def go(a):
    v,n=a; F=z['F_'+v];O=z['O_'+v].copy(); 
    x,w=run_mix(F,O,runs=range(FIRST,LAST+1),**V[n]); return v,n,x,{k:w[k] for k in w if k[0]==LAST-k[1] and k[1] in(1,4,7)}
if __name__=='__main__':
    vs=sys.argv[1].split(','); keep={}
    with P(4) as ex: res=list(ex.map(go,[(v,n) for v in vs for n in V]))
    for v in vs:
        F=z['F_'+v];O=z['O_'+v]; print('==',v,'gain % against best match (95% range by days); target days <=',LAST)
        hd=[np.nanmean(np.abs(F[FIRST:LAST+1-D,0,:,D]-O[FIRST:LAST+1-D,:,D])) for D in range(8)]; print('best match error'.ljust(16),' '.join(f'{x:13.2f}' for x in hd))
        for vv,n,x,w in res:
            if vv!=v: continue
            l=[]
            for D in range(8):
                r=np.arange(FIRST,LAST+1-D); s=score(x[r,:,D],F[r,0,:,D],O[r,:,D],True); l.append(f'{s[2]:5.1f}({s[3]:.0f},{s[4]:.0f})'.rjust(13))
            print(n.ljust(16),' '.join(l),flush=True)
            if n in('place',): keep=w
        for k in sorted(keep): print(k,{src[m]:float(a) for m,a in keep[k].items() if a>.02})
