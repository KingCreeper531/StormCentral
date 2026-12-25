import random,datetime as D
def pick(seed,a,b,n):
    r=random.Random(seed); out=set()
    for cold,k in((True,n*3//4),(False,n//4)):
        c=0
        while c<k:
            d=a+D.timedelta(days=r.randrange((b-a).days+1))
            if (d.month in(10,11,12,1,2,3,4,5))==cold and d not in out: out.add(d); c+=1
    return sorted(out)
A=pick(1,D.date(2023,10,1),D.date(2025,5,31),120); B=pick(2,D.date(2025,6,1),D.date(2026,12,20),120)
