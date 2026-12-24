"""temperature reports of all US airports, from 75 min before to 6.6 h after each issue time"""
import sys;sys.path.insert(0,'code')
from getobs import get
from dates import cases
import datetime as dt,os,time,gzip
X="AL AZ AR CA CO CT DE FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split();NN=['&'.join(f'network={s}_ASOS' for s in X[i:i+10]) for i in range(0,len(X),10)]
from dense_days import DAYS
for d,h,s in DAYS:
    W=dt.datetime(d.year,d.month,d.day,h,30);f=f'data/dense/obs/{W:%Y%m%d%H}.csv.gz'
    if os.path.exists(f):continue
    a,b=W-dt.timedelta(minutes=75),W+dt.timedelta(hours=6,minutes=35);t=time.time()
    x=b''
    for N in NN:
        y=get(f'https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?{N}&data=tmpf&sts={a:%Y-%m-%dT%H:%MZ}&ets={b:%Y-%m-%dT%H:%MZ}&tz=Etc/UTC&format=onlycomma&latlon=no&elev=no&missing=empty&trace=empty&report_type=3&report_type=4',100)
        x+=y if not x else y[y.index(b'\n')+1:];time.sleep(.6)
    if x.count(b'\n')<2000:print('short',W,x[:200]);time.sleep(3);continue
    gzip.open(f+'.tmp','wb').write(x);os.rename(f+'.tmp',f);print(W,x.count(b'\n'),f'{time.time()-t:.1f}s',flush=True);time.sleep(1)
