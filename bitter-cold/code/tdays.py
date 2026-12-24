"""days for 'today': fit on the 82 old dates, test on dates nothing used (each day stands alone: no lead over a day)"""
import datetime as dt
from dates import cases
used={c[0] for c in cases()}
FIT=sorted({c[0] for c in cases() if c[2] in('learn','choose')})[::2]
b=dt.date(2025,12,6);TEST=[]
while b<=dt.date(2026,12,18):
    d=b
    while d in used:d+=dt.timedelta(1)
    TEST.append(d);b+=dt.timedelta(9)
if __name__=='__main__':print(len(FIT),len(TEST),set(FIT)&set(TEST),TEST[:4],len([d for d in TEST if d>=dt.date(2026,5,8)]))
