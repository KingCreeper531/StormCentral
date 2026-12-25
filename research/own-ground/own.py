import json,glob,os,io,sys
sys.argv=['x'];src=open('sizes.py').read().split("if __name__")[0]
import re
src=re.sub(r"F=json.load.*?def ty","def ty",src,flags=re.S);exec(src)
RULE={11:.5,12:.5,13:.25,14:.125};rule=lambda z:1 if z<=10 else RULE[z]
want=set();views={}
for f in glob.glob('shots/*_free.json')+glob.glob('shots/*_half.json')+glob.glob('shots/*_today.json'):
    k=[t for t,_ in json.load(open(f))];views[f[6:-5]]=(k,sum(b for _,b in json.load(open(f))));want|=set(k)
def mk(k):
    z=int(k.split('/')[0]);b=get(k)
    if not b: return k,0
    v=np.maximum(px(b),(32768-90)*256);v=rnd(v,rule(z));p='tiles/own/'+k+'.png';os.makedirs(os.path.dirname(p),exist_ok=True);img(v).save(p);return k,webp(v)
with ThreadPoolExecutor(6) as ex: S=dict(ex.map(mk,want))
json.dump(S,open('own-bytes.json','w'))
T={}
for n,(k,b) in views.items():
    a,z,p,v=n.split('_');T.setdefault((a,float(z),p),{})[v]=(round(b/1024),round(sum(S[i] for i in k)/1024))
print('area zoom pitch | today PNG | same in own form | finer free PNG | finer in own form | half free, own')
for k in sorted(T): t=T[k];print(*k,'|',t.get('today',('',''))[0],'|',t.get('today',('',''))[1],'|',t.get('free',('',''))[0],'|',t.get('free',('',''))[1],'|',*t.get('half',('','')))
# 256 or 512
import random;random.seed(1)
par=[k for k in want if k.startswith('13/')];q=set(par);tot=[0,0]
for k in par:
    z,x,y=map(int,k.split('/'))
    if x%2 or y%2: continue
    kk=[f'{z}/{x+i}/{y+j}' for j in (0,1) for i in (0,1)]
    if not all(i in q for i in kk): continue
    a=[rnd(px(get(i)),.25) for i in kk];B=np.vstack([np.hstack(a[:2]),np.hstack(a[2:])]);tot[0]+=sum(S[i] for i in kk);tot[1]+=webp(B)
print('four 256 vs one 512:',tot,round(tot[1]/max(1,tot[0]),3))
