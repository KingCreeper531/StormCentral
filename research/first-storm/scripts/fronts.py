"""Weather Prediction Center front positions (coded bulletin CODSUS), from Iowa State's archive: one request at a time.
Usage: fronts.py OUT.json"""
import calendar, json, re, subprocess, sys, time
out = {}
for y in range(2021, 2027):
    for m in range(5, 10):
        n = calendar.monthrange(y, m)[1]
        for a, b in ((1, 11), (11, 21), (21, n+1)):
            e = f'{y}-{m:02d}-{b:02d}' if b <= n else f'{y}-{m+1:02d}-01'
            u = f'https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py?pil=CODSUS&fmt=text&sdate={y}-{m:02d}-{a:02d}&edate={e}&limit=200'
            t = subprocess.run(['curl', '-s', '-m', '90', u], capture_output=True, text=True).stdout
            for p in re.split(r'CODED SURFACE FRONTAL POSITIONS', t)[1:]:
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
            print(y, m, a, len(out), flush=True); time.sleep(1)
json.dump(out, open(sys.argv[1], 'w'))
