import onnxruntime as ort,numpy as np,pandas as pd,os,sys,time
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
name=sys.argv[1];part,parts=int(sys.argv[2]),int(sys.argv[3])
o=ort.SessionOptions();o.intra_op_num_threads=1
S=ort.InferenceSession(f'models/{name}.onnx',o);I=S.get_inputs()[0].name
sz={'dino':224,'clip':224,'mclip':256}[name];mu,sd={'dino':([.485,.456,.406],[.229,.224,.225]),'clip':([.4815,.4578,.4082],[.2686,.2613,.2758]),'mclip':([0,0,0],[1,1,1])}[name]
s=pd.read_pickle('dat/pick.pkl');new=len(sys.argv)>4;done=set(np.concatenate([np.load(f)['ids'] for f in __import__('glob').glob(f'dat/emb_{name}_*.npz')])) if new else set();src=(set(pd.concat([pd.read_pickle(f'dat/three{i}.pkl') for i in(0,1)]).objectid) if new else s.objectid);ids=sorted(i for i in src if i not in done and os.path.exists(f'dat/ph/{i}.jpg'))[part::parts]
def im(i,flip=False):
    # the whole picture squeezed to a square: nothing at the edges is lost
    a=np.asarray(Image.open(f'dat/ph/{i}.jpg').convert('RGB').resize((sz,sz),3),np.float32)/255
    return ((a-mu)/sd).transpose(2,0,1).astype(np.float32)
E=[];ok=[];t=time.time()
for k in range(0,len(ids),16):
    b=[];
    for i in ids[k:k+16]:
        try:b.append(im(i));ok.append(i)
        except Exception as e:print(i,repr(e)[:80])
    if not b:continue
    r=S.run(None,{I:np.stack(b)})[0]
    E.append(np.concatenate([r[:,0],r[:,1:].mean(1)],1) if r.ndim==3 else r)
np.savez(f'dat/{"new" if new else "emb"}_{name}_{part}.npz',ids=ok,e=np.concatenate(E));print(name,len(ok),(time.time()-t)/len(ok),'s per photo, one core')
