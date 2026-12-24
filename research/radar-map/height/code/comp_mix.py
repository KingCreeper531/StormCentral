import sys; sys.path.insert(0,"."); import comp_score as t,numpy as np
old=t.get
def get(i,n):
    if "+" in n:
        q=[get(i,x) for x in n.split("+")]; return None if any(x is None for x in q) else 10*np.log10(np.mean([10**(x/10) for x in q],0)) if n.startswith("p") else np.mean(q,0)
    return old(i,n)
t.get=get
t.table(sys.argv[1],sys.argv[2:])
