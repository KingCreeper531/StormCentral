import sys,json,os,time; sys.path.insert(0,"code"); from net import H
for f in json.load(open(sys.argv[1]))["frames"]:
    p="data/sbw/%s.json"%f["id"]
    if os.path.exists(p): continue
    for k in range(20):
        r=H.request("GET","https://mesonet.agron.iastate.edu/geojson/sbw.geojson?ts="+f["time"])
        if r.status==200: json.loads(r.data); open(p,"wb").write(r.data); break
        time.sleep(6)
    else: print("no warnings for",f["id"],r.status)
    time.sleep(1.5)
