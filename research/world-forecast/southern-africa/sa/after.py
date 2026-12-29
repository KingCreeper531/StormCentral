# Looked at after the count; changes nothing in it.
import sys; sys.path.insert(0,'.'); from safe import *
R=Region('sa/places.json','sa/december.npz'); v=1; a,b=65,84; don=~R.KA; X=R.recipe(v,coast=.3,guard=(.05,.2,.3)); O=np.full_like(R.O,np.nan); O[:,a:b+1]=R.O[:,a:b+1]
def mean(Y,k): return np.nanmean([Y[r,k,l]-O[v,r+l,k] for r in range(R.F.shape[1]) for l in(1,2,3) if a<=r+l<=b])
raw=R.F[v][:,:,0]; B=np.array([mean(raw,k) for k in range(R.N)]); W=R.weights(.3); 
print('lows, mean error of best match, days 1-3: learning stations',round(float(np.nanmean(B[don])),2),'| within 60 km of the sea',round(float(np.nanmean(B[don&(R.sea<60)])),2),f'({(don&(R.sea<60)).sum()})','| inland',round(float(np.nanmean(B[don&(R.sea>=60)])),2),f'({(don&(R.sea>=60)).sum()})'); print('kept away: near the sea',round(float(np.nanmean(B[R.KA&(R.sea<60)])),2),f'({(R.KA&(R.sea<60)).sum()})','inland',round(float(np.nanmean(B[R.KA&(R.sea>=60)])),2),f'({(R.KA&(R.sea>=60)).sum()})')
for k in np.where(R.KA)[0]:
    n=np.argsort(np.where(don,R.KM[k],9e9))[0]; print(f"  {R.P[k]['name'][:22]:22s} {R.P[k]['country']} sea {R.sea[k]:4.0f} km, {R.el[k]:5.0f} m | best {B[k]:+.2f} ours {mean(X,k):+.2f} | nearest learning {R.P[n]['name'][:18]} {R.KM[k,n]:.0f} km, its error {B[n]:+.2f} | pull of the near ones {W[k].sum():.2f}")
