"""days for the valley study. FIT: every other old date (already used, only for choosing). TEST: dates nothing of ours has used for temperatures"""
import datetime as dt,sys
sys.path.insert(0,'code')
from dates import cases
from tdays import FIT as F0,TEST as T0
from cdays import PAST,NOW
USED={c[0] for c in cases()}|set(F0)|set(T0)|set(PAST)|set(NOW)
FIT=sorted({c[0] for c in cases() if c[2] in('learn','choose')})[::2]+sorted({c[0] for c in cases() if c[2]=='prove'})[::2]
FIT=sorted(set(FIT))
near=lambda d,s:any(abs((d-x).days)<=0 for x in s)
free=[dt.date(2024,12,5)+dt.timedelta(i) for i in range((dt.date(2026,12,14)-dt.date(2024,12,5)).days)]
# issue day d, scored days d+1 and d+3: neither may be a day that was scored or issued before
free=[d for d in free if d not in USED and d+dt.timedelta(1) not in USED and d+dt.timedelta(3) not in USED]
TEST=[];last=dt.date(2000,1,1)
for d in free:
    if (d-last).days>=6: TEST.append(d);last=d
if __name__=='__main__':
    import collections
    print(len(USED),len(FIT),len(free),len(TEST),collections.Counter((d.month%12)//3 for d in TEST),collections.Counter((d.month%12)//3 for d in FIT),sum(d>=dt.date(2026,5,8) for d in TEST));print(TEST[:5],TEST[-3:])
