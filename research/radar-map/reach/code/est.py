"""Where no radar sees: how good is an estimate from satellite, lightning and the short forecast at the stations there? Storms the model never saw. python3 est.py B"""
from m7 import *
sat_=[k for k in c if k[:2]=="s_"]; gl=[k for k in c if k[:2]=="g_"]; mod_=[k for k in c if k[:2]=="h_"]
E={"satellite":sat_,"satellite+lightning":sat_+gl,"forecast":mod_,"sat+light+forecast":sat_+gl+mod_,"radar too":S7["..+1.3 deg+classes"]+sat_+gl+mod_,"NOAA sat rain":None,"forecast rain rate":None}
if __name__=="__main__":
    N=[]
    for nm,cc in E.items():
        if cc: P=L.cv(cc); np.save(H+f"/../data/E_{nm.replace(' ','_')}.npy",P); print(nm,"logloss %.4f, %.0f s"%(L.ll(P),time.time()-t0),flush=True)
        else: P=np.nan_to_num(L.g("s_rrmax" if nm[0]=="N" else "h_pr"),nan=0); P=np.clip(.09+.2*np.log10(1+20*P),0,1)*(P>.05)
        N.append(nm); S.add(nm,L.sp(60*P))
    own=np.load(H+"/../data/V_base41.npy"); p0,v=final(own,None); S.add("ours",L.sp(v)); N.append("ours"); np.save(H+"/../data/ours_v.npy",v)
    agl=np.nan_to_num(L.g("agl")[L.st],nan=99); T=S.T; r=T.radar_km
    G=[("beam over 2 km up",agl>2),("beam over 3 km up",agl>3),("beam over 4 km up",agl>4),("over 175 km",r>175),("over 200 km",r>200),("beam over 3 km, mountains",(agl>3)&(T.relief>=500)),("beam over 3 km, flat",(agl>3)&(T.relief<500)),("beam under 1 km",agl<1)]
    for g,m in G:
        print(f"\n{g}: {int((m&T.wet).sum())} wet, {int((m&~T.wet).sum())} dry"); C={n:K.curve(T,S.C[n][0],m) for n in["noaa:hsr","noaa:base"]+N}
        for n in C:
            a=K.at5(C[n],5); o=f"  {n:22s}"+(f"as shown RIGHT {(a[0][0]+a[1][0])/2:5.1f} rain {a[0][0]:5.1f} dry {a[1][0]:5.1f}" if n[:4]=="noaa" or n=="ours" else " "*42)
            for z in("noaa:hsr","noaa:base"):
                if z!=n: e,q=K.even(C[n],C[z],5); o+="  vs %s %5.1f/%5.1f %+5.1f (%+.1f %+.1f)%s"%(z[5:],e[0],q[0],(e-q)[0],*K.ci(e-q),K.sure(e-q))
            print(o)
