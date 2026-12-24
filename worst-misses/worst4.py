import sys;sys.path.insert(0,'code')
from worst3 import *
import glob,json,os
lg=lambda p:np.log(np.clip(p,.01,.99)/(1-np.clip(p,.01,.99)))
WT=[(.589,.596,-.098),(.385,.584,-.299),(.124,.75,-.526),(.134,.735,-.524),(.134,.735,-.524),(.143,.712,-.5),(.143,.712,-.5)]
most=D['D_pop_app']/100;anyw=D['D_popn']/100
P=np.stack([np.clip(1/(1+np.exp(-(WT[j][0]*lg(most[:,:,j])+WT[j][1]*lg(anyw[:,:,j])+WT[j][2]))),most[:,:,j],np.maximum(anyw[:,:,j],most[:,:,j])) for j in range(7)],2)
P=np.where(np.isfinite(most)&np.isfinite(anyw),P,np.nan)
wet=np.where(np.isfinite(D['D_pd_obs']),D['D_pd_obs']>=.005,np.nan)
print('range of inputs',np.nanmax(most),np.nanmax(anyw))
seas={'winter':(12,1,2),'spring':(3,4,5),'summer':(6,7,8),'fall':(9,10,11)}
for j in(0,2,4) if __name__=="__main__" else ():
    p,y=P[:,:,j],wet[:,:,j];ok=np.isfinite(p)&np.isfinite(y);al=((p-y)**2)[ok].sum()
    print(f"\nrain d{j+1}: brier {((p-y)**2)[ok].mean():.3f} yes/no wrong {100*((p>=.5)!=(y>.5))[ok].mean():.1f}% said {100*p[ok].mean():.1f} was {100*y[ok].mean():.1f}")
    for s,ms in seas.items():
        for r in np.unique(R):
            m=ok&(R==r)&np.isin(M[:,j],ms)[:,None];q=boot(np.where(m,((p>=.5)!=(y>.5)),0).sum(1),m.sum(1));B=((p-y)**2)[m].mean()
            d=boot(np.where(m,p-y,0).sum(1),m.sum(1))
            print(f"  {s:7}{r} n {m.sum():5} wrong {100*q[0]:4.1f}% ({100*q[1]:.0f}-{100*q[2]:.0f}) brier {B:.3f} said {100*p[m].mean():4.1f} was {100*y[m].mean():4.1f} lean {100*d[0]:+.1f} ({100*d[1]:+.1f}..{100*d[2]:+.1f}) share {100*((p-y)**2)[m].sum()/al:.1f}% of {100*m.sum()/ok.sum():.1f}%  missed: rained at <20%: {100*((p<.2)&(y>.5))[m].mean():.1f}%  dry at >=70%: {100*((p>=.7)&(y<.5))[m].mean():.1f}%")
    fl=np.isin(ids,['MIA','EYW','MCO','TPA','DAB','JAX','TLH','PNS','MOB','MSY','LCH','HSE','ILM','CHS','SAV']);m=ok&fl&np.isin(M[:,j],(6,7,8,9))[:,None];print('  Gulf/SE coast Jun-Sep: n %d wrong %.1f%% said %.0f was %.0f'%(m.sum(),100*((p>=.5)!=(y>.5))[m].mean(),100*p[m].mean(),100*y[m].mean()))
    for a in range(0,100,10):
        m=ok&(p>=a/100)&(p<a/100+.1+(a==90)*.1);print(f"    said {a}-{a+9}: n {m.sum()} was {100*y[m].mean():.0f}",end='')
    print()
if __name__!="__main__":raise_=1
else:
    # biggest surprises
    p,y=P[:,:,0],D['D_pd_obs'][:,:,0]
    for t,s in(('rained though little chance',np.where((p<.1),y,0)),('dry though nearly sure',np.where(y<.005,p,0))):
        q=np.argsort(-np.nan_to_num(s),axis=None)[:8];print(t,[(str(DAY[a][0]),ids[b],round(float(p[a,b]*100)),round(float(y[a,b]),2)) for a,b in zip(*np.unravel_index(q,s.shape))])
    # hours, the app's own code, 31 days
    H={}
    for f in sorted(glob.glob('data/ship/out/*.json')):
        O=json.load(open(f));I=json.load(open(f.replace('/out/','/in/')));ci=int(os.path.basename(f)[:-5]);r0=int((I['now']-I['base'])//3600);oh=I['base']//3600-T0h
        for i,o in enumerate(O):
            if not o['mixed']:continue
            t=np.array([np.nan if v is None else v for v in o['t']],float)*1.8+32;ob=HT[i,oh:oh+len(t)]
            for a,b,n in((r0+1,r0+25,'next 24 h'),(r0+25,r0+73,'24-72 h')):
                for x in range(a,min(b,len(ob))):
                    e=t[x]-ob[x]
                    if np.isfinite(e):
                        h=dt.datetime.fromtimestamp(I['base']+x*3600,Zs[i]).hour;w='West' if LON[i]<-100 and EL[i]>900 else 'rest'
                        H.setdefault((n,w,h),{}).setdefault(ci,[]).append(e)
    for n in('next 24 h','24-72 h'):
        for w in('West','rest'):
            print('\n',n,w,' '.join('%d:%.1f/%+.1f'%(h,np.mean(np.abs(np.concatenate(list(H[n,w,h].values())))),np.mean(np.concatenate(list(H[n,w,h].values())))) for h in range(24)))
