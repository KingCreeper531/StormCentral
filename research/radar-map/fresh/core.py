"""Does mixing over 6 km weaken strong cores at the borders? Cells of 40/50 dBZ and more within 6 km of a border and further away, 2.5 km against 6 km."""
import sys; sys.argv=["x"]; exec(open("border.py").read().split("M=sys.argv[1:]")[0])
T={}
for f in frames("practice"):
    p=[H+f"/maps/{m}/{f['id']}.npz" for m in("s0L","s5L")]
    if not all(map(os.path.exists,p)): continue
    own=owner(f); b=np.zeros(own.shape,bool)
    for ax in(0,1):
        for n in(1,2,3): x=(np.roll(own,-n,ax)!=own)&(own>=0)&(np.roll(own,-n,ax)>=0); b|=x|np.roll(x,n,ax)
    a,o=np.meshgrid(LA,LO,indexing="ij")
    for m,q in zip(("2.5 km","6 km"),p):
        v=dbz(load(q,f).at(a,o))
        for t in(20,40,50): 
            for n,k in(("border",b&(own>=0)),("else",~b&(own>=0))): T[m,t,n]=T.get((m,t,n),0)+int((v[k]>=t).sum())
for t in(20,40,50): print(t,"dBZ and more, cells near borders: 2.5 km",T["2.5 km",t,"border"],"6 km",T["6 km",t,"border"],"%+.1f%%"%(100*(T["6 km",t,"border"]/T["2.5 km",t,"border"]-1)),"| elsewhere %+.1f%%"%(100*(T["6 km",t,"else"]/T["2.5 km",t,"else"]-1)))
