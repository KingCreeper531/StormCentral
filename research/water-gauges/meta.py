import json, time, urllib.request, os
D = json.load(open("tw.json"))["data"]; want = {x["station"] for x in D}; names = {}; os.makedirs("net", exist_ok=True)
ST = "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR DC".split()
for kind in ("DCP", "COOP"):
    for s in ST:
        f = f"net/{s}_{kind}.json"
        if not os.path.exists(f):
            for k in range(4):
                try: open(f, "wb").write(urllib.request.urlopen(f"https://mesonet.agron.iastate.edu/geojson/network/{s}_{kind}.geojson", timeout=60).read()); break
                except Exception as e: print(f, e, flush=True); time.sleep(8)
            time.sleep(.6)
        try: F = json.load(open(f))["features"]
        except Exception: continue
        for x in F:
            i = x["id"]
            if i in want and i not in names: names[i] = [x["properties"]["sname"], kind, x["properties"].get("state")]
    print(kind, len(names), "of", len(want), flush=True)
json.dump(names, open("names.json", "w")); print("without a name", sorted(want - set(names))[:20])
