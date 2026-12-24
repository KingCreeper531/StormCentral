import sys,os,re; H=os.path.dirname(os.path.abspath(__file__)); s=open(H+"/fetch_nat.py").read()
s=s.replace('raw=H+"/tmp/nat"','raw=H+"/tmp/early"').replace('if os.path.exists(out): continue','').replace('H+"/out/natprep.mjs",raw,out','H+"/out/early.mjs",raw').replace('p.stdout.strip()[-260:]','p.stdout.strip()'); exec(compile(s,H+"/fetch_nat.py","exec"))
