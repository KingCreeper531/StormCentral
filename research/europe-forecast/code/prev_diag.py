import re; src=open('scr/prev_score.py').read(); exec(src[:src.index("for v in('hi','lo'):\n    for D in(1,2,3,4,5):")])
ks=[k for k in range(270) if np.isfinite(L['hi'][:,k,3]).any()]; print([(st[k]['id'],rec[k],int(el[k])) for k in ks])
el_=np.array(M['el'],float)
def mix(v,D,bl,b,r):
    w=C[f'{v}{D}']; p=w[0]*bl+w[1]*b+w[2]
    if v=='hi':
        up=np.clip((el_-750)/500,0,1)[None,:] if D<=2 else 0; p=(1-up)*p+up*b; p=np.where(p<b,p+np.clip((b-36)/2,0,1)*(b-p),p)
    return p
r=np.arange(1,231)
print('same places and days throughout. sd = stand-in, run of 00 UTC; next = stand-in from the run a day later (fresher than the live one)')
for v in('hi','lo'):
    for D in(2,3,4,5):
        live=L[v][r][:,:,D]; o=s['O_'+v][r][:,:,D]; sd=s['F_'+v][r,0][:,:,D]; nx=s['F_'+v][r+1,0][:,:,D-1]; bl=g['s_'+v][r][:,:,D]; T=np.repeat((r+D)[:,None],270,1); m1=mix(v,D,bl,sd,r); m2=mix(v,D,bl,live,r)
        q=np.isfinite(live)&np.isfinite(o)&np.isfinite(sd)&np.isfinite(bl); q2=q&np.isfinite(nx); e=lambda x,q=q:np.abs(x-o)[q].mean(); G=lambda p,b:gain(p[q],b[q],o[q],T[q],np.ones(q.sum(),bool))
        print(f'{v} D{D} n {q.sum()} days {len(set(T[q]))} | error live {e(live):.2f}, stand-in {e(sd):.2f}, stand-in next run {e(nx,q2):.2f} (its own cases: live {e(live,q2):.2f} sd {e(sd,q2):.2f}) | bias live {(live-o)[q].mean():+.2f} sd {(sd-o)[q].mean():+.2f} blend {(bl-o)[q].mean():+.2f} | mix gain: on stand-in {G(m1,sd)}, on live {G(m2,live)} | live equals sd within .3: {np.mean(np.abs(live-sd)[q]<.3)*100:.0f}%, next {np.mean(np.abs(live-nx)[q2]<.3)*100:.0f}%')
print('by place, highs day 3 and 4: error live / stand-in / mix with live')
for k in ks:
    l=[]
    for v,D in(('hi',3),('hi',4),('lo',3)):
        live=L[v][r][:,k,D]; o=s['O_'+v][r][:,k,D]; sd=s['F_'+v][r,0][:,k,D]; m=mix(v,D,g['s_'+v][r][:,:,D],L[v][r][:,:,D],r)[:,k]; q=np.isfinite(live)&np.isfinite(o)&np.isfinite(sd)&np.isfinite(m); l.append(f'{v}{D} n{q.sum()} {np.abs(live-o)[q].mean():.2f}/{np.abs(sd-o)[q].mean():.2f}/{np.abs(m-o)[q].mean():.2f}' if q.any() else '-')
    print(st[k]['id'],rec[k],int(el[k]),l)
