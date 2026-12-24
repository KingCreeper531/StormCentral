import sys; sys.path.insert(0,'scr')
from browser import *
g=dict(np.load('w/engine.npz')); mode=sys.argv[1] if len(sys.argv)>1 else 'cv'
def R(v,D,A0=0,A1=50):
    X=[];Y=[];T=[];S=[];E=[]
    for r in range(A0,A1-D): X.append(np.stack([a['F_'+v][r,0,:,D],g['a_'+v][r,:,D]],1));Y.append(a['O_'+v][r,:,D]);T.append(np.full(270,239+r+D));S.append(np.full(270,4))
    if A0==0:
        for r in range(232): X.append(np.stack([s['F_'+v][r,0,:,D],g['s_'+v][r,:,D]],1));Y.append(s['O_'+v][r,:,D]);T.append(np.full(270,r+D));m=41+r+D;S.append(np.full(270,0 if m<90 else 1 if m<151 else 2 if m<243 else 3))
    X,Y,T,S=map(np.concatenate,(X,Y,T,S)); E=np.tile(el,len(Y)//270); q=np.isfinite(X).all(1)&np.isfinite(Y)&np.tile(rec!='uk2',len(Y)//270); return X[q],Y[q],T[q],S[q],E[q]
def ev(o,p,b,t,up):
    f=(lambda x:x>=t) if up else (lambda x:x<=t); E=f(o); h=(E&f(p)).sum();fa=(~E&f(p)).sum(); h2=(E&f(b)).sum();fb=(~E&f(b)).sum(); return f'{t}: n {E.sum()} mix err {np.abs(p-o)[E].mean():.2f} score {h/(E.sum()+fa):.2f}, best {np.abs(b-o)[E].mean():.2f} score {h2/(E.sum()+fb):.2f}'
C={}
for v in('hi','lo'):
    print('==',v)
    for D in range(8):
        X,y,T,S,E=R(v,D); w,c=fit(X,y); C[f'{v}{D}']=[round(float(w[1]),3),round(float(w[0]),3),round(float(c),3)]
        p=cv(X,y,T,True); b=X[:,0]
        print(f'D{D} blend {w[1]:.2f} best {w[0]:.2f} add {c:+.2f} | best err {np.abs(b-y).mean():.2f} |',' '.join(f'{N[k]} {gain(p,b,y,T,S==k)}' for k in range(5)),'| >500 m',gain(p,b,y,T,E>500),'| >1000',gain(p,b,y,T,E>1000))
        if D in(1,3,5): print('    hard:',' ; '.join(ev(y,p,b,t,v=='hi') for t in((20,30,35,38) if v=='hi' else (0,-5,-10))))
json.dump(C,open('w/engine_coef.json','w')); print(json.dumps(C))
if mode=='proof':
    print('proof days (already used once, so only a look back, nothing chosen from it)')
    for v in('hi','lo'):
        for D in range(8): X,y,T,S,E=R(v,D,50,77); k=C[f'{v}{D}']; p=X@np.array([k[1],k[0]])+k[2]; print(v,D,gain(p,X[:,0],y,T,y>-99),'| >500 m',gain(p,X[:,0],y,T,E>500))
