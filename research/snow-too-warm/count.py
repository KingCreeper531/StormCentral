import json,gzip,csv,glob,io,re,collections as C,random,datetime as D,bisect,sys
S=json.load(open('st.json')); ids=list(S); U=D.timezone.utc
def part(s): lo=S[s][1]; return 'East' if lo>-100 else 'Interior West' if lo>-120 else 'Pacific'
def truth(y):
    R=C.defaultdict(list)
    for f in sorted(glob.glob(f'iem/{y}-*.csv.gz')):
        for r in csv.DictReader(io.TextIOWrapper(gzip.open(f))):
            t=int(D.datetime.strptime(r['valid'],'%Y-%m-%d %H:%M').replace(tzinfo=U).timestamp()); R['K'+r['station']].append((t,r['wxcodes'] or '',float(r['tmpc']) if r['tmpc'] else None))
    return {k:sorted(set(v),key=lambda x:x[0]) for k,v in R.items()}
def fell(v,T,t):
    i,j=bisect.bisect_right(T,t-3600),bisect.bisect_right(T,t); q=v[i:j]
    if not q: return None,None
    w=' '.join(k for r in q for k in r[1].split() if not re.match(r'VC|BL|DR|MI|[+-]?(BL|DR)SN',k))
    temp=next((r[2] for r in reversed(q) if r[2] is not None),None)
    if 'FZ' in re.sub('FZFG','',w): return 'ice',temp
    if re.search('SN|SG|PL|GS|IC',w): return ('mixed' if re.search('RA|DZ',w) else 'snow'),temp
    if re.search('RA|DZ',w): return 'rain',temp
    return ('unknown' if re.search('UP|GR|TS',w) else 'none'),temp
SN={71,73,75,77,85,86}; rows=[]
for y in ('2022','2026'):
    R=truth(y)
    for s in ids:
        v=R.get(s)
        if not v: continue
        T=[r[0] for r in v]
        for f in glob.glob(f'om/{s}-{y}-*.json.gz'):
            h=json.load(gzip.open(f))['hourly']; ts=h['time']
            for m,suf in(('best','' if y=='2022' else '_best_match'),('blend','_ncep_nbm_conus')):
                c,tt,cm,mm=(h.get(k+suf) for k in('weather_code','temperature_2m','snowfall','precipitation'))
                if not c: continue
                for i,x in enumerate(c):
                    if x in SN and i and tt[i] is not None and tt[i-1] is not None:
                        w,own=fell(v,T,ts[i]); loc=(ts[i]/3600+S[s][1]/15)%24
                        rows.append(dict(y=y,m=m,s=s,d=ts[i]//86400,T=min(tt[i],tt[i-1]),c=x,cm=cm[i] or 0,mm=mm[i] or 0,w=w,own=own,day=7<=loc<17,part=part(s),el=S[s][2],new=ts[i]>=1793491200))
json.dump(rows,open('rows.json','w')); print(len(rows))
