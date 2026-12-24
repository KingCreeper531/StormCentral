"""cold days. NOW: this winter, every day with a high of 20 F or less at one of the airports. PAST: days of the two winters before that nothing has used, with 12 airports or more"""
import sys;sys.path.insert(0,'code')
import numpy as np,datetime as dt
from dates import cases
from tdays import FIT,TEST
_d=np.load('data/truth.npz')['day'];D0=dt.date(2024,12,1);_n=(_d[:,0]<=20).sum(0);USED={x[0] for x in cases()}|set(FIT)|set(TEST)
NOW=[D0+dt.timedelta(int(i)) for i in np.where(_n>=1)[0] if D0+dt.timedelta(int(i))>=dt.date(2026,11,15)]
PAST=[D0+dt.timedelta(int(i)) for i in np.where(_n>=12)[0] if D0+dt.timedelta(int(i))<dt.date(2026,11,15) and D0+dt.timedelta(int(i)) not in USED]
def spells(L):
    o=[]
    for d in sorted(L):
        if o and (d-o[-1][-1]).days<=3:o[-1].append(d)
        else:o.append([d])
    return o
SP=spells(PAST);CHOOSE=[d for s in SP[::2] for d in s];JUDGE=[d for s in SP[1::2] for d in s]
if __name__=='__main__':print('now',len(NOW),NOW);print('past',len(PAST),'spells',len(SP),[len(s) for s in SP],'choose',len(CHOOSE),'judge',len(JUDGE))
