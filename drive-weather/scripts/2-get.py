import pickle,os,sys,time,pyarrow as pa,pyarrow.parquet as pq,pyarrow.compute as pc,resource
from concurrent.futures import ThreadPoolExecutor
from meta_fs import FS
us=pickle.load(open("rg.pkl","rb"));by={}
for k,g,*_ in us: by.setdefault(k,[]).append(g)
B="overturemaps-us-west-2/";os.makedirs("raw",exist_ok=True)
C=["id","class","subclass","connectors","road_flags","access_restrictions","speed_limits","routes","geometry","prohibited_transitions","bbox"]
W=pa.array(["motorway","trunk","primary","secondary","tertiary"])
chunks=[(k,gs[i:i+16]) for k,gs in by.items() for i in range(0,len(gs),16)]
F=FS();t=time.time();n=[0,0]
def one(j):
    k,gs=j;o=f"raw/{k[-40:].split('-')[0]}_{os.path.basename(k)[:10]}_{gs[0]}.arrow"
    if os.path.exists(o): n[0]+=1;return
    for a in range(4):
        try:
            p=pq.ParquetFile(F.open_input_file(B+k),pre_buffer=True);ts=[]
            for g in gs:
                x=p.read_row_group(g,columns=C,use_threads=False);ts.append(x.filter(pc.is_in(x["class"],W)))
            x=pa.concat_tables(ts);break
        except Exception as e:
            if a==3: raise
            time.sleep(2)
    with pa.OSFile(o+".t","wb") as f, pa.ipc.new_file(f,x.schema,options=pa.ipc.IpcWriteOptions(compression="zstd")) as w: w.write_table(x)
    os.rename(o+".t",o);n[0]+=1;n[1]+=len(x)
    if n[0]%20==0: print(n,len(chunks),round(time.time()-t),flush=True)
with ThreadPoolExecutor(8) as e: list(e.map(one,chunks))
print("done",n,round(time.time()-t),resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1e6)
