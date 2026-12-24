import pyarrow.fs as fs,pyarrow.parquet as pq,re,os,pickle,time
from concurrent.futures import ThreadPoolExecutor
def FS(): return fs.S3FileSystem(anonymous=True,region="us-west-2",proxy_options=os.environ["HTTPS_PROXY"],tls_ca_file_path="/root/.ccr/ca-bundle.crt")
s=open("../seg.xml").read();keys=re.findall("<Key>([^<]*)",s)
B="overturemaps-us-west-2/";F=FS();t=time.time()
def m(k):
    p=pq.ParquetFile(F.open_input_file(B+k));md=p.metadata;out=[]
    if k==keys[0]: print(p.schema_arrow)
    idx={md.schema.column(i).path:i for i in range(md.num_columns)}
    for g in range(md.num_row_groups):
        rg=md.row_group(g);st=lambda c:rg.column(idx[c]).statistics
        a=[st("bbox.xmin").min,st("bbox.ymin").min,st("bbox.xmax").max,st("bbox.ymax").max]
        by={}
        for i in range(md.num_columns):
            c=rg.column(i);r=c.path_in_schema.split(".")[0];by[r]=by.get(r,0)+c.total_compressed_size
        out.append((k,g,a,rg.num_rows,by))
    return out
with ThreadPoolExecutor(16) as e: r=[x for y in e.map(m,keys) for x in y]
us=[x for x in r if x[2][0]<-66.8 and x[2][2]>-125 and x[2][1]<49.5 and x[2][3]>24.3]
pickle.dump(us,open("rg.pkl","wb"));tot={}
for x in us:
    for k,v in x[4].items(): tot[k]=tot.get(k,0)+v
print(len(r),len(us),sum(x[3] for x in us),{k:round(v/1e6) for k,v in tot.items()},time.time()-t)
