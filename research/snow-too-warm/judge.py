"""RULE.md, judged once: judge.py. rows.json by count.py."""
import json,random,collections as C
R=json.load(open('rows.json')); GOT={'snow','mixed','rain'}
def ci(q,yes):
    by=C.defaultdict(lambda:[0,0])
    for r in q: by[r['d']][0]+=yes(r); by[r['d']][1]+=1
    v=list(by.values())
    if not v: return None
    random.seed(1); o=sorted(sum(a for a,_ in s)/sum(b for _,b in s) for s in (random.choices(v,k=len(v)) for _ in range(1000)))
    return 100*sum(a for a,_ in v)/len(q),100*o[25],100*o[974],len(q),len(v)
white=lambda r:r['w'] in('snow','mixed')
say=lambda c:'-' if not c else f'{c[0]:.0f} ({c[1]:.0f}-{c[2]:.0f}), {c[3]} h, {c[4]} days'
def fell(**k): return [r for r in R if r['w'] in GOT and all(r[a]==b for a,b in k.items())]
sets=[('best 2022 (learning)',fell(y='2022',m='best')),('best 2026',fell(y='2026',m='best')),('Blend 2026',fell(y='2026',m='blend'))]
for n,q in sets:
    print(f'\n{n}: {len(q)} hours with a snow code in which something fell; of 100 it was snow, also mixed with rain')
    for t in range(-2,13):
        s=[r for r in q if t<=r['T']<t+1 or (t==12 and r['T']>=12)]; up=[r for r in q if r['T']>=t]; w=C.Counter(r['w'] for r in s)
        print(f"  {t:3d}: {say(ci(s,white))} (alone {w['snow']}, with rain {w['mixed']}, rain {w['rain']}) | from there on {say(ci(up,white)) if t>=0 else ''}")
L=sets[0][1]
rain=None
for t in range(0,13):
    c=[ci([r for r in L if r['T']>=u],white) for u in range(t,13)]; one=[ci([r for r in L if u<=r['T']<u+1],white) for u in range(t,12)]
    k=c[0]
    if k and k[0]<10 and k[2]<15 and k[3]>=30 and k[4]>=10 and all(x is None or x[3]<30 or x[0]<10 for x in one): rain=t; break
snow=max([t+1 for t in range(0,12) for c in [ci([r for r in L if t<=r['T']<t+1],white)] if c and c[3]>=30 and c[0]>=50]+[3]); print('\nLEARNED: snow under',snow,'rain from',rain)
if rain is not None:
    for lim in range(rain,13):
        ok=[ci([r for r in q if r['T']>=lim],white) for _,q in sets[1:]]
        print(' test from',lim,[say(c) for c in ok])
        if all(c is None or c[0]<15 for c in ok): break
    print('LIMIT AFTER TEST:',lim)
    print('\nparts, from the limit on (both years, both forecasts apart):')
    for m in('best','blend'):
        q=[r for r in fell(m=m) if r['T']>=lim]
        for n,f in(('day',lambda r:r['day']),('night',lambda r:not r['day']),*((p,lambda r,p=p:r['part']==p) for p in('East','Interior West','Pacific')),('under 1000 m',lambda r:r['el']<1000),('1000 m and up',lambda r:r['el']>=1000)):
            c=ci([r for r in q if f(r)],white); print(f"  {m} {n}: {say(c)}{'  <-- FAILS' if c and c[3]>=30 and c[0]>=20 else ''}")
    print('\nbetween, and the hours it is about:')
    for n,q in sets:
        a=[r for r in q if snow<=r['T']<lim]; b=[r for r in q if r['T']>=lim]; print(f"  {n}: between {say(ci(a,white))}; from the limit {len(b)} hours at {len({r['s'] for r in b})} of 240 places")
print('\nother outcomes with a snow code, by step:')
for n,(y,m) in(('best 2022',('2022','best')),('best 2026',('2026','best')),('Blend 2026',('2026','blend'))):
    for lo,hi in((0,3),(3,5),(5,8),(8,99)):
        print(f'  {n} {lo}-{hi}:',dict(C.Counter(str(r["w"]) for r in R if r['y']==y and r['m']==m and lo<=r['T']<hi)))
print("\nby the airport's own temperature (both years, best):")
q=[r for r in fell(m='best') if r['own'] is not None and r['T']>=(rain or 5)]
for lo,hi in((-99,2),(2,4),(4,6),(6,99)): print(f'  {lo} to {hi}:',say(ci([r for r in q if lo<=r['own']<hi],white)))
