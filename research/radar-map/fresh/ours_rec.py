import sys,os,json,time
L,out,mins=sys.argv[1],sys.argv[2],float(sys.argv[3]); end=time.time()+60*mins; f=open(out,"a"); seen=set()
while time.time()<end:
    try:
        for d in os.scandir(L):
            if d.is_dir():
                for x in os.scandir(d.path):
                    k=d.name+"/"+x.name
                    if x.name.endswith(".bin") and k not in seen: seen.add(k); f.write(json.dumps([k,x.stat().st_mtime,time.time()])+"\n")
        f.write(json.dumps(["list",os.stat(L+"/latest.json").st_mtime,time.time()])+"\n")
    except Exception as e: f.write(json.dumps(["fail",str(e),time.time()])+"\n")
    f.flush(); time.sleep(5)
