import datetime as dt
def cases():
    out=[]
    d=dt.date(2024,12,3);i=0
    while d<=dt.date(2025,11,22): out.append((d,(14,2)[i%2],'learn')); d+=dt.timedelta(6); i+=1
    base=dt.date(2025,12,4);i=0
    for c in range(12):
        for k,s in((0,'choose'),(4,'choose'),(13,'prove'),(17,'prove'),(21,'prove'),(25,'prove')):
            d=base+dt.timedelta(36*c-c*0+k)
            if d<=dt.date(2026,12,14): out.append((d,(14,2)[i%2],s)); i+=1
    # days nothing has looked at, for what changed after the proof (short leads: untouched; long leads touch neighbours' valid days)
    i=0
    for c in range(12):
        for k in(8,29,32):
            d=base+dt.timedelta(36*c+k)
            if d<=dt.date(2026,12,14): out.append((d,(14,2)[i%2],'new')); i+=1
    return out
def runs(d,h):
    """newest runs that were out at h:30Z"""
    D=dt.datetime(d.year,d.month,d.day)
    H=dt.timedelta(hours=1)
    if h==14: return dict(nbm=D+13*H,hrrr=D+12*H,gfs=D+6*H,ec=D)
    return dict(nbm=D+1*H,hrrr=D,gfs=D-6*H,ec=D-12*H)
if __name__=='__main__':
    import collections
    c=cases();print(len(c),collections.Counter(x[2] for x in c));print(collections.Counter((x[2],(x[0].month%12)//3) for x in c));print(c[-6:])
