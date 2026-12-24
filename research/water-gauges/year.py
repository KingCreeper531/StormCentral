import csv, io, json, time, urllib.request, urllib.parse
ask = sorted({x["station"] for x in json.load(open("tw.json"))["data"]}); W = {}
for m in range(1, 13):
    day = f"2026-{m:02d}-15"; w = W[day] = {}
    for i in range(0, len(ask), 160):
        q = {"stations": ",".join(ask[i:i + 160]), "sts": day + "T18:00Z", "ets": day + "T20:01Z", "what": "txt", "delim": "comma"}; t = ""
        for k in range(5):
            try: t = urllib.request.urlopen("https://mesonet.agron.iastate.edu/cgi-bin/request/hads.py?" + urllib.parse.urlencode(q, safe=",:"), timeout=100).read().decode("utf-8", "replace"); break
            except Exception as e: print(day, i, e, flush=True); time.sleep(10)
        for r in csv.DictReader(io.StringIO(t)):
            v = [float(x) for k, x in r.items() if k and k.startswith("TWI") and x not in ("", None)]
            if v: w.setdefault(r["station"], []).append((v[0] - 32) / 1.8)
        time.sleep(1.2)
    W[day] = {k: sorted(v)[len(v) // 2] for k, v in w.items()}; print(day, len(W[day]), flush=True); json.dump(W, open("year.json", "w"))
print("done")
