import datetime as dt
def cases(): return [(dt.date(2026,3,2)+dt.timedelta(5*i),2,'b') for i in range(37)]
def runs(d,h):
    """newest runs that were out at h:30Z"""
    D=dt.datetime(d.year,d.month,d.day)
    H=dt.timedelta(hours=1)
    if h==14: return dict(nbm=D+13*H,hrrr=D+12*H,gfs=D+6*H,ec=D)
    return dict(nbm=D+1*H,hrrr=D,gfs=D-6*H,ec=D-12*H)
if __name__=='__main__':
    import collections
    c=cases();print(len(c),collections.Counter(x[2] for x in c));print(collections.Counter((x[2],(x[0].month%12)//3) for x in c));print(c[-6:])
