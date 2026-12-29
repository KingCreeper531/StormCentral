import json,sys,re
for f in sys.argv[1:]:
  N=[json.loads(l) for l in open(f)];seen={};again=0
  for i,n in enumerate(N):
    m=re.search(r'No (\d+)\.',n.get('body') or '')
    if n['do']!='show' or not m: continue
    near=[x for x in N if x['do']=='close' and abs(x['at']-n['at'])<.1]
    if near: again+=1; continue
    seen.setdefault(int(m[1]),[]).append(n['title'][:14])
  print(f,'told',len(seen),'of 0..',max(seen),'| twice',{k:v for k,v in seen.items() if len(v)>1},'| missing',[k for k in range(max(seen)) if k not in seen],'| words changed in place',again)
