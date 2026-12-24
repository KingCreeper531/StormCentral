"""usage: sscore.py choose|prove"""
import sys,numpy as np,datetime as dt,warnings;warnings.filterwarnings('ignore')
Z=dict(np.load('data/snow/built.npz'));DAY=[dt.date.fromisoformat(x) for x in Z['days']]
blk=np.array([((d-dt.date(d.year-(d.month<7),11,16)).days//10) for d in DAY]);yr=np.array([d.year-(d.month<7) for d in DAY]);SET=np.where((blk+(yr-2024))%2==0,'choose','prove')
RN=np.random.default_rng(3).integers(0,10**9,(1000,400))
def boot(n,d,sel=None):
    # resample whole 5-day pieces: neighbours share storms
    k=d>0;g=PC[k];u=np.unique(g);N=np.array([n[k][g==x].sum() for x in u]);D=np.array([d[k][g==x].sum() for x in u]);i=RN[:,:len(u)]%len(u);s=N[i].sum(1)/D[i].sum(1);return N.sum()/D.sum(),*np.percentile(s,[5,95])
PC=None
def region(la,lo,el):
    gl=((la>41.3)&(la<48.5)&(lo>-92.5)&(lo<-82))|((la>41.2)&(la<44.6)&(lo>=-82)&(lo<-75.3)&(la>41.2+(lo+82)*.2))
    r=np.full(len(la),'other   ',object);r[(lo>-104)&(lo<-92.5)&(la>34)]='Plains';r[(la>38.5)&(lo>-80.5)]='Northeast';r[gl]='Great Lakes';r[(lo<=-104)&(el>=1000)]='mountains';r[(lo<=-104)&(el<1000)]='West, low';return r.astype(str)
def frame(w,which):
    global PC
    q=SET==which;g=lambda k:Z[w+k][q]
    PC=np.array([(yr[i]*1000+blk[i]*2+((DAY[i]-dt.date(yr[i],11,16)).days%10)//5) for i in np.where(q)[0]])
    S={'app source':g('om'),'HRRR own snow':g('hr'),'Blend':g('m'),'Blend median':g('p50'),'half and half':.5*g('m')+.5*g('om'),'70% Blend':.7*g('m')+.3*g('om'),'larger of both':np.maximum(g('m'),g('om'))}
    return S,g('ob'),g
def go(w,which):
    S,o,g=frame(w,which);ok=np.isfinite(o)
    for v in S.values():ok&=np.isfinite(v)
    reg=region(Z['lat'+w],Z['lon'+w],Z['el'+w]);X=np.broadcast_to(np.char.strip(reg.astype('U12')),o.shape)
    print(f'##### set {w} {which}: {ok.sum()} cases, {o.shape[0]} issue days; measured none {100*(o[ok]<.005).mean():.0f}%, trace-1 {((o>0)&(o<1)&ok).sum()}, 1-3 {((o>=1)&(o<3)&ok).sum()}, 3-6 {((o>=3)&(o<6)&ok).sum()}, 6+ {((o>=6)&ok).sum()}')
    L=(('tomorrow',0),('day after',1))
    for nm,l in L:
        M=np.zeros(o.shape,bool);M[:,l]=1;M&=ok
        print('==',nm)
        def ev(t,sel,F,base='app source'):
            n0=F(S[base])
            r=[]
            for k,v in S.items():
                a=np.where(sel,F(v),0).sum((1,2));d=sel.sum((1,2));b=np.where(sel,n0,0).sum((1,2));m=a.sum()/max(1,d.sum())
                r.append(f'{k} {m:.3g}'+('' if k==base else ' [%+.2g %+.2g..%+.2g]'%boot(b-a,d)))
            print('  ',t,int(sel.sum()),'|',' | '.join(r))
        A=np.maximum(o,0)
        ev('miss in inches, every case',M,lambda v:abs(v-A))
        any1=M&((A>=1));ev('miss, measured 1+',any1,lambda v:abs(v-A))
        ev('  against Blend: every case',M,lambda v:abs(v-A),'Blend');ev('  against Blend: measured 1+',any1,lambda v:abs(v-A),'Blend')
        ev('  against Blend: measured 6+',M&(A>=6),lambda v:abs(v-A),'Blend')
        for a,b in((.005,1),(1,3),(3,6),(6,99)):ev(f'miss, measured {a:g}-{b:g}',M&(A>=a)&(A<b),lambda v:abs(v-A))
        for a,b in((.1,1),(1,3),(3,6),(6,99)):
            r=[]
            for k,v in S.items():
                q=M&(v>=a)&(v<b)
                if q.sum()>=10:r.append(f'{k} n={q.sum()} said {v[q].mean():.1f} measured {A[q].mean():.1f} median {np.median(A[q]):.1f} off {abs(v-A)[q].mean():.1f} none {100*(A[q]<.1).mean():.0f}%')
            print(f'   source said {a:g}-{b:g}:',' | '.join(r))
        for t in(1,3,6):
            r=[]
            for k,v in S.items():
                y=M&(A>=t);s=M&(v>=t);h=y&s;r.append(f'{k} caught {100*h.sum()/max(1,y.sum()):.0f}% false {100*(s&~y).sum()/max(1,s.sum()):.0f}% CSI {h.sum()/max(1,(y|s).sum()):.2f}')
            print(f'   {t}+ in (measured {int((M&(A>=t)).sum())}):',' | '.join(r))
        r=[]
        for k,v in S.items():
            y=M&(A>=1);r.append(f'{k} missed(<.5) {100*(v[y]<.5).mean():.0f}% cried(1+,none) {100*(A[M&(v>=1)]<.1).mean():.0f}% within 1in or half..double {100*((abs(v-A)<=1)|((v>=A/2)&(v<=A*2)))[M&((A>=1)|(v>=1))].mean():.0f}%')
        print('   ',' | '.join(r))
        for R in('Great Lakes','Northeast','Plains','mountains','other   '.strip(),'West, low'):
            q=M&(X==R)&(A>=1)
            if q.sum()<15:print('   ',R,q.sum());continue
            e=lambda v:np.where(q,abs(v-A),0).sum((1,2));d=q.sum((1,2))
            print('   ',R,'measured 1+',q.sum(),'mean %.1f'%A[q].mean(),'|',' | '.join(f'{k} {e(v).sum()/d.sum():.2f} (lean {(v-A)[q].mean():+.1f})'+('' if k=='app source' else ' [%+.2f..%+.2f]'%boot(e(S['app source'])-e(v),d)[1:]) for k,v in S.items() if k in('app source','Blend','half and half')))
        # ranges
        P={q:g(f'p{q}') for q in(5,10,25,50,75,90,95)};F=M&np.isfinite(sum(P.values()))
        for t,c in(('Blend says 1-3',(P[50]>=1)&(P[50]<3)),('3-6',(P[50]>=3)&(P[50]<6)),('6+',P[50]>=6),('any 1+ in mean',g('m')>=1)):
            q=F&c
            if q.sum()<10:continue
            print(f'    range, {t}: n={q.sum()} inside 25-75 {100*((A>=P[25]-.05)&(A<=P[75]+.05))[q].mean():.0f}% (typ. {P[25][q].mean():.1f}-{P[75][q].mean():.1f}) inside 10-90 {100*((A>=P[10]-.05)&(A<=P[90]+.05))[q].mean():.0f}% ({P[10][q].mean():.1f}-{P[90][q].mean():.1f}) below 10th {100*(A<P[10]-.05)[q].mean():.0f}% above 90th {100*(A>P[90]+.05)[q].mean():.0f}% | one number right within 1 in: {100*(abs(P[50]-A)<=1)[q].mean():.0f}%')
        c=g('c1');q=F&np.isfinite(c)
        c=c/ (100 if np.nanmax(c)>1.5 else 1);print('    chance of 1+ in: said->happened',' '.join(f'{100*c[z].mean():.0f}->{100*(A[z]>=1).mean():.0f}({z.sum()})' for lo in(.05,.15,.25,.35,.45,.55,.65,.75,.85,.95) for z in[q&(c>=lo-.05)&(c<lo+.05)] if z.sum()>=10))
if __name__=='__main__':
    for w in sys.argv[2]:go(w,sys.argv[1])
