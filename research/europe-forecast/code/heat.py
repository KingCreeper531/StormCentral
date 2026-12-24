import sys; sys.path.insert(0,'scr')
from browser import *
g=dict(np.load('w/engine.npz')); C=json.load(open('w/engine_coef.json')); X=np.load('w/season_mix.npz')
print('highs, June to 6 October, stand-in for best match; days measured at 38 / 40 or more')
for D in(1,2,3,4,5):
    r=np.arange(110-D,232); k=C[f'hi{D}']; b=s['F_hi'][r][:,0,:,D]; o=s['O_hi'][r,:,D]; e=k[0]*g['s_hi'][r,:,D]+k[1]*b; p=e+k[2]; q=np.isfinite(b)&np.isfinite(o)&np.isfinite(p)
    for t in(38,40):
        E=(o>=t)&q; l=[]
        for n,x in(('best',b),('mix without constant',e),('mix',p),('mix, never under best from 36',np.where(b>=36,np.maximum(p,b),p)),('floor fading in 36-38',np.where((b>36)&(p<b),p+np.clip((b-36)/2,0,1)*(b-p),p)),('server, airports nearby',X['hi|elsewhere'][r,:,D])):
            Y=(x>=t)&q; l.append(f'{n}: err {np.abs(x-o)[E].mean():.2f} bias {(x-o)[E].mean():+.2f} hit {(E&Y).sum()} false {(Y&~E).sum()} | all b>=36 err {np.nanmean(np.abs(x-o)[q&(b>=36)]):.2f}')
        print(f'D{D} >={t} n {E.sum()} on {len(set(np.where(E)[0]))} days\n   '+'\n   '.join(l))
