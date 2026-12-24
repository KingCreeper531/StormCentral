"""How many small ready-made files the country's radars make in the busy hour, and how big"""
import sys,json; sys.path.insert(0,"."); from s3 import *
from concurrent.futures import ThreadPoolExecutor
S=[r[0][1:] for r in json.load(open("../../stick/radars.json"))]
for p in ("DVL","EET","N0G","NAG","DAA"):
    with ThreadPoolExecutor(8) as ex: r=[x for l in ex.map(lambda s:ls(L3,f"{s}_{p}_2025_05_17_03"),S) for x in l]
    print(p,len(r),"files",round(sum(x[2] for x in r)/1e6),"MB an hour",flush=True)
