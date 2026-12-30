"""RULE.md, judged once: judge.py. rows21.json by count.py."""
import json,random,collections as C
R=json.load(open('rows21.json')); GOT={'snow','mixed','rain'}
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

B=[r for r in R if r['w'] in GOT]
for n,f in(('from 3',lambda t:t>=3),('2-3',lambda t:2<=t<3),('1-2',lambda t:1<=t<2),('0-1',lambda t:0<=t<1)): print(n,say(ci([r for r in B if f(r['T'])],white)))
