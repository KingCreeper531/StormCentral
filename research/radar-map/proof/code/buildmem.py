"""Watches (reads only) any `next build` on this computer: memory of its whole process family, once a second. Private+shared part (PSS), so nothing counts twice.
python3 buildmem.py <minutes>  -> ../data/buildmem.jsonl"""
import os,sys,time,json
end=time.time()+60*float(sys.argv[1]); out=open(os.path.dirname(os.path.abspath(__file__))+"/../data/buildmem.jsonl","a")
def procs():
    P={}
    for p in os.listdir("/proc"):
        if not p.isdigit(): continue
        try:
            s=open(f"/proc/{p}/stat").read(); r=s.rindex(")"); f=s[r+2:].split(); cmd=open(f"/proc/{p}/cmdline").read().replace("\0"," "); P[int(p)]=(int(f[1]),cmd,(int(f[11])+int(f[12]))/100,s[s.index("(")+1:r])
        except OSError: pass
    return P
def pss(p):
    try:
        for l in open(f"/proc/{p}/smaps_rollup"):
            if l.startswith("Pss:"): return int(l.split()[1])/1024
    except OSError: pass
    return 0
while time.time()<end:
    P=procs(); roots=[p for p,(pp,c,_,n) in P.items() if ("next-build" in c or "next build" in c or "bin/next build" in c) and "bash" not in c[:12] and "sh -c" not in c[:14]]
    roots=[p for p in roots if P[p][0] not in roots]; kids={}
    for p,(pp,*_) in P.items(): kids.setdefault(pp,[]).append(p)
    for r in roots:
        fam=[];st=[r]
        while st: x=st.pop(); fam.append(x); st+=kids.get(x,[])
        try: cwd=os.readlink(f"/proc/{r}/cwd")
        except OSError: cwd="?"
        out.write(json.dumps(dict(t=round(time.time(),1),root=r,cwd=cwd,n=len(fam),mb=round(sum(pss(x) for x in fam)),cpu=round(sum(P[x][2] for x in fam if x in P),1)))+"\n"); out.flush()
    time.sleep(1)
