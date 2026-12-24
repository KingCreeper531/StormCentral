# the two chosen mixes, made once for the choice days or the proof days, and every table from them
import sys; sys.path.insert(0,'scr')
from mix import *
from concurrent.futures import ProcessPoolExecutor as P
import os,json
z=dict(np.load('w/daily.npz')); src=[str(s) for s in z['src']]; I=src.index
FULL=[I(s) for s in 'ifs aifs eu glo d2 nor knmi dmi arp gem gfs aro'.split()]; SMALL=[I(s) for s in 'ifs aifs eu glo'.split()]
FAR=near_weights(300,200)
V={'full, airport':dict(members=FULL),'full, elsewhere':dict(members=FULL,mode='near',W=FAR,c=2),'small, airport':dict(members=SMALL),'small, elsewhere':dict(members=SMALL,mode='near',W=FAR,c=2),'full, no correction':dict(members=FULL,mode='none')}
PER={'choice':(20,49),'proof':(50,76)}; per=sys.argv[1]; A,B=PER[per]
def go(a):
    v,n=a; return a,run_mix(z['F_'+v],z['O_'+v],runs=range(max(A-7,20),B+1),**V[n])[0]
def runs(D): r=np.arange(max(A-D if per=='proof' and False else A,20),B+1-D); return r
if __name__=='__main__':
    f=f'w/final_{per}.npz'
    if not os.path.exists(f):
        with P(4) as ex: X={a[0]+'|'+a[1]:x for a,x in ex.map(go,[(v,n) for v in('hi','lo','wx') for n in V])}
        np.savez(f,**X)
    X=dict(np.load(f)); T={}
    for v in('hi','lo','wx'):
        F=z['F_'+v];O=z['O_'+v]; print(f'== {v} {per}: error of best match, plain mean of 4, then gain in % (95% range by days)')
        for D in range(8):
            r=runs(D)
            if len(r)<3: continue
            pm=np.nanmean(F[r][:,:,:,D][:,SMALL],1); s=score(pm,F[r,0,:,D],O[r,:,D],True); l=[f'D{D} n={s[6]} {s[1]:.2f} | plain {s[2]:.0f}({s[3]:.0f},{s[4]:.0f})']
            for n in V: s=score(X[v+'|'+n][r,:,D],F[r,0,:,D],O[r,:,D],True); l.append(f'{n} {s[2]:.0f}({s[3]:.0f},{s[4]:.0f})')
            print(' | '.join(l))
    print('== by kind of place, days 1-5 together')
    reg={'north (Nordic, Baltic)':G==1,'UK and Ireland':G==3,'middle (ICON-D2 area)':G==2,'south and east':G==0,'French coast, north Spain':G==4,'Poland to Serbia, Iceland, NL':G==5,'above 500 m':el>500}
    for v in('hi','lo'):
        for k,m in reg.items():
            o=[]
            for n in('full, airport','full, elsewhere','small, elsewhere'):
                a=[];b=[];c=[]
                for D in range(1,6):
                    r=runs(D); q=np.full((B+1-A+5,len(m)),np.nan); 
                    for arr,src_ in((a,X[v+'|'+n]),(b,z['F_'+v][:,0]),(c,z['O_'+v])):
                        t=np.full((B-A+2,int(m.sum())),np.nan); t[r-A]=src_[r][:,m,D]; arr.append(t)
                s=score(np.hstack(a),np.hstack(b),np.hstack(c),True); o.append(f'{n} {s[2]:.0f}({s[3]:.0f},{s[4]:.0f})')
            print(' ',v,k,f'({int(m.sum())} places) best {s[1]:.2f} |',' | '.join(o))
    print('== hard days: error on days when it happened, and hits/misses/false alarms')
    for v,nm,ev in(('lo','frost: low <= 0',lambda x:x<=0),('lo','hard frost: low <= -10',lambda x:x<=-10),('hi','day stays <= 0',lambda x:x<=0),('hi','high >= 20',lambda x:x>=20),('wx','mean wind >= 13.9 (7 Bft)',lambda x:x>=13.9)):
        for D in(1,3,5):
            r=runs(D); o=z['O_'+v][r,:,D]; b=z['F_'+v][r,0,:,D]; l=[]
            for n,x in(('best',b),('full, airport',X[v+'|full, airport'][r,:,D]),('full, elsewhere',X[v+'|full, elsewhere'][r,:,D])):
                q=np.isfinite(o)&np.isfinite(b)&np.isfinite(X[v+'|full, airport'][r,:,D]); E=ev(o)&q; Y=ev(x)&q; h=(E&Y).sum(); mi=(E&~Y).sum(); fa=(Y&~E).sum()
                l.append(f'{n}: error {np.abs(x-o)[E].mean():.2f} hit {h} missed {mi} false {fa} score {h/max(1,h+mi+fa):.2f}')
            print(f'  {nm} D{D} days {len(set(np.where(E)[0]))} |',' | '.join(l))
    print('== gusts >= 17.2 m/s (8 Bft), >= 24.5 (10 Bft): share of days hit; mean of models, scaled so it warns as often as measured on the choice days')
    GM=[I(s) for s in 'ifs eu glo d2 nor knmi dmi arp gem aro'.split()]; sc=json.load(open('w/gustscale.json')) if per=='proof' else {}
    for thr in(17.2,24.5):
        for D in(0,1,2,3,4,5):
            r=runs(D); o=z['O_gx'][r,:,D]; b=z['F_gx'][r,0,:,D]; m=np.nanmean(z['F_gx'][r][:,:,:,D][:,GM],1); q=np.isfinite(o)&np.isfinite(b)&np.isfinite(m); E=(o>=thr)&q; l=[]
            if per=='choice':
                for nm,x in(('b',b),('m',m)): sc[f'{nm}{thr}{D}']=float(thr/np.quantile(x[q],1-E.sum()/q.sum()))
            for nm,x in(('best',b),('best scaled',b*sc[f'b{thr}{D}']),('mix scaled',m*sc[f'm{thr}{D}'])):
                Y=(x>=thr)&q; h=(E&Y).sum(); mi=(E&~Y).sum(); fa=(Y&~E).sum(); l.append(f'{nm} hit {h} missed {mi} false {fa} score {h/max(1,h+mi+fa):.2f}')
            print(f'  >={thr} D{D} |',' | '.join(l))
    if per=='choice': json.dump(sc,open('w/gustscale.json','w'))
    print('== snow day (snow in the airport report): Brier')
    for D in range(6):
        r=runs(D); S=z['F_sn'][r][:,:,:,D]; o=z['O_sn'][r,:,D]; b=np.where(np.isfinite(S[:,0]),(S[:,0]>=1)*1.,np.nan); bs=np.where(np.isfinite(S[:,0]),S[:,0]/(S[:,0]+1.5),np.nan); m=np.nanmean(np.where(np.isfinite(S[:,FULL]),S[:,FULL]/(S[:,FULL]+1.5),np.nan),1)
        s=score(m,bs,o,True,kind='mse'); s2=score(b,bs,o,True,kind='mse'); print(f'  D{D} snow on {100*np.nanmean(o):.1f}% | best yes/no {s2[0]:.4f} best softened {s[1]:.4f} share of models {s[0]:.4f} gain {s[2]:.0f}({s[3]:.0f},{s[4]:.0f})')
