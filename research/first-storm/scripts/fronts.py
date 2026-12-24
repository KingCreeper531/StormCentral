"""Weather Prediction Center front positions (coded bulletin CODSUS), from Iowa State's archive: one request at a time.
Usage: fronts.py OUT.json      asks only for days that aren't complete in OUT.json yet, at most 4 days per request.
(The archive gives at most 200 bulletins and drops the OLDEST without a word. Ten-day requests lost days that way.)"""
import collections, datetime as dt, json, os, re, subprocess, sys, time
out = json.load(open(sys.argv[1])) if os.path.exists(sys.argv[1]) else {}
asked = set(json.load(open(sys.argv[1]+'.asked'))) if os.path.exists(sys.argv[1]+'.asked') else set()
def get(a, b):
    """bulletins from day a up to, not including, day b"""
    u = f'https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py?pil=CODSUS&fmt=text&sdate={a}&edate={b}&limit=200'
    t = subprocess.run(['curl', '-sf', '-m', '90', u], capture_output=True, text=True).stdout; parts = re.split(r'CODED SURFACE FRONTAL POSITIONS', t)[1:]; y = a.year
    if not parts or len(parts) >= 200: sys.exit(f'{a}: {len(parts)} bulletins: empty or cut off')
    for p in parts:
        v = re.search(r'VALID (\d{2})(\d{2})(\d{2})Z', p)
        if not v: continue
        L, cur = [], None
        for l in p[v.end():].split('\n'):
            w = l.replace('\x03', '').split()
            if not w: continue
            if w[0].isalpha() or w[0] == '$$':
                cur = [w[0], []]; L.append(cur); w = w[1:]
            if cur: cur[1] += [x for x in w if x.isdigit()]
        fr = []
        for k, pts in L:
            if k not in ('COLD', 'WARM', 'STNRY', 'OCFNT', 'TROF', 'DRYLINE'): continue
            # 7 digits: tenths of a degree north, tenths west;  5 digits: whole degrees
            q = [(int(x[:3])/10, -int(x[3:])/10) if len(x) == 7 else (int(x[:2]), -int(x[2:])) for x in pts if len(x) in (5, 7)]
            if q: fr.append([k, q])
        key = f'{y}{v.group(1)}{v.group(2)}{v.group(3)}'
        if key not in out or max((len(str(p)) for _, x in fr for p in x), default=0) >= 0: out[key] = fr if len(str(fr)) >= len(str(out.get(key, ''))) else out[key]
    return len(parts)
have = collections.Counter(k[:8] for k in out); T = lambda d: d.strftime('%Y%m%d')
todo = [d for d in (dt.date(y, 5, 1)+dt.timedelta(i) for y in range(2021, 2027) for i in range(153)) if have[T(d)] < 8 and T(d) not in asked]
while todo:
    r = [todo.pop(0)]
    while todo and len(r) < 4 and todo[0] == r[-1]+dt.timedelta(1): r.append(todo.pop(0))
    n = get(r[0], r[-1]+dt.timedelta(1)); asked |= {T(d) for d in r}; print(r[0], len(r), 'days', n, 'bulletins', flush=True)
    for f, x in ((sys.argv[1], out), (sys.argv[1]+'.asked', sorted(asked))): json.dump(x, open(f+'.tmp', 'w')); os.replace(f+'.tmp', f)      # never half a file
    time.sleep(1)
