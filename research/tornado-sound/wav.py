import requests,io,time,obspy,numpy as np,pandas as pd
import warnings;warnings.filterwarnings('ignore')
s=requests.Session();s.headers['User-Agent']='python-requests research (low rate)'
U='https://service.iris.edu/fdsnws/dataselect/1/query'
def get(net,st,loc,cha,a,b,tries=3):
    q=dict(net=net,sta=st,loc=loc or '--',cha=cha,starttime=pd.Timestamp(a).strftime('%Y-%m-%dT%H:%M:%S'),endtime=pd.Timestamp(b).strftime('%Y-%m-%dT%H:%M:%S'))
    for k in range(tries):
        try:r=s.get(U,params=q,timeout=90)
        except requests.RequestException: time.sleep(5*(k+1));continue
        if r.status_code==200:return obspy.read(io.BytesIO(r.content))
        if r.status_code in(204,404):return None
        if r.status_code in(403,):raise SystemExit('refused 403')
        time.sleep(10*(k+1))
    return 'fail'
