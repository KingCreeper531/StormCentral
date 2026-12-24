import sys; sys.path.insert(0,'scr')
from mix import *
from concurrent.futures import ProcessPoolExecutor as P
z=dict(np.load('w/daily.npz')); src=[str(s) for s in z['src']]; I=src.index; FAR=near_weights(300,200)
S={'2: ifs aifs':'ifs aifs','3: + icon-eu':'ifs aifs eu','4a: + gfs':'ifs aifs eu gfs','4b: + icon global':'ifs aifs eu glo','5: + both':'ifs aifs eu gfs glo','6: + arpege':'ifs aifs eu gfs glo arp','+ gem':'ifs aifs eu gfs glo arp gem'}
def go(a): return a,run_mix(z['F_'+a[0]],z['O_'+a[0]],[I(x) for x in S[a[1]].split()],runs=range(20,50),mode='near',W=FAR,c=2)[0]
if __name__=='__main__':
    with P(2) as ex:
        for (v,n),x in ex.map(go,[(v,n) for v in('hi','lo') for n in S]): print(v,n.ljust(18),' '.join('%5.1f'%score(x[np.arange(20,50-D),:,D],z['F_'+v][np.arange(20,50-D),0,:,D],z['O_'+v][np.arange(20,50-D),:,D],True,nb=50)[2] for D in range(8)))
