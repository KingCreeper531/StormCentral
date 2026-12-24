# Small model on every picture, clean and as phones and messengers change them. Both sides go through the same last step (256 px, JPEG), so file quality can't tell them apart.
import onnxruntime as ort,numpy as np,sys,os,glob,io,random
from PIL import Image,ImageEnhance
part,parts,limit=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]);o=ort.SessionOptions();o.intra_op_num_threads=1;S=ort.InferenceSession('models/dino.onnx',o)
F=sorted(glob.glob('dat/ph2/*.jpg')+glob.glob('look/*.jpg')+glob.glob('ord/*.jpg'));os.makedirs('e3',exist_ok=True)
F=[f for f in F if not os.path.exists('e3/'+f.replace('/','_')+'.npy')][part::parts][:limit]
def jpg(m,q):b=io.BytesIO();m.save(b,'JPEG',quality=q);return Image.open(io.BytesIO(b.getvalue())).convert('RGB')
def last(m):m=m.copy();m.thumbnail((256,256));return jpg(m,72)
def phone(m,r):
    w,h=m.size;k=r.uniform(.6,.95);a,b=int(w*k),int(h*r.uniform(.6,.95));x,y=r.randint(0,w-a),r.randint(0,h-b);m=m.crop((x,y,x+a,y+b)).rotate(r.uniform(-12,12),Image.BICUBIC,expand=False)
    if r.random()<.15:m=m.rotate(r.choice([90,-90]),expand=True)
    m=ImageEnhance.Brightness(m).enhance(r.uniform(.4,1.25));m=ImageEnhance.Contrast(m).enhance(r.uniform(.7,1.3));m=ImageEnhance.Color(m).enhance(r.uniform(.4,1.4))
    s=r.uniform(.55,1);m=m.resize((max(64,int(m.width*s)),max(64,int(m.height*s))));return jpg(jpg(m,r.randint(25,60)),r.randint(30,70))
mu,sd=np.array([.485,.456,.406]),np.array([.229,.224,.225])
def t(m):return ((np.asarray(m.resize((224,224),3),np.float32)/255-mu)/sd).transpose(2,0,1).astype(np.float32)
for f in F:
    try:m=Image.open(f).convert('RGB')
    except Exception:continue
    r=random.Random(os.path.basename(f));x=np.stack([t(last(m)),t(last(phone(m,r))),t(last(phone(m,r)))]);e=S.run(None,{'pixel_values':x})[0];np.save('e3/'+f.replace('/','_')+'.npy',np.concatenate([e[:,0],e[:,1:].mean(1)],1).astype(np.float32))
print(part,len(F))
