import json
RULE={8:1,9:1,10:1,11:.5,12:.5,13:.25,14:.25}
T={}
for k in('lower48','alaska','hawaii','puertorico'):
    try:o=json.load(open(f'sizes-{k}.json'))[k]
    except Exception as e: print(k,e);continue
    N={int(a):b for a,b in o['N'].items()};g=lambda z:o[str(z)]
    far=sum(N[z]*45 for z in(5,6,7))+sum(N[z]*g(z)['webp1'] for z in(8,9,10))
    row={'far':far/1e6*1.024};files=0
    for z in(11,12): row[z]=N[z]*g(z)[f'webp{RULE[z]}']/1e6*1.024
    for z in(13,14):
        kb=g(z)['webp0.25'];row[z]=N[z]*kb/1e6*1.024
        r=g(z)['kb0.5>1']/g(z)['webp0.5'];row[f'{z} only >1m']=N[z]*g(z)['need>1m']*kb*r/1e6*1.024;row[f'{z} n']=int(N[z]*g(z)['need>1m'])
    T[k]=row;print(k,{a:round(b,2) for a,b in row.items()})
s=lambda *K:sum(r[k] for r in T.values() for k in K)
for n,K in(('to 12 (as today)',('far',11,12)),('to 13',('far',11,12,13)),('to 13, flat left out',('far',11,12,'13 only >1m')),('to 14, flat left out',('far',11,12,'13 only >1m','14 only >1m')),('to 14, all',('far',11,12,13,14))):
    x=s(*K);print(n,round(x,1),'GB $',round(x*.015,2),round(x*.0185,2))
