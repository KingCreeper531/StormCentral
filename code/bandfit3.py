"""In the melting layer with drops that look alike (0.98 and more): how much too strong, by strength and storm top? Upper freezing level. Learning moments."""
import sys; sys.path.insert(0,"code"); import numpy as np,eccodes; from bandfit import all_,CI
ids,R=all_(); cell=np.load("data/cell.npy"); X=[]
for i,r in zip(ids,R):
    g=eccodes.codes_new_from_message(open(f"raw/{i}/hrrr_zero2","rb").read()); z=eccodes.codes_get_values(g)/1000; j=np.clip(np.rint((54.995-r[:,3])*100).astype(int),0,3499); k=np.clip(np.rint((r[:,4]+129.995)*100).astype(int),0,6999); c=cell[j,k]; X.append(np.c_[r,r[:,CI["h"]]-np.where(c>=0,z[c],np.nan)])
X=np.concatenate(X); c=lambda n:X[:,CI[n]]; low,b3,h3,g9,rel=X[:,21],X[:,22],X[:,23],X[:,24],X[:,25]; z,cc,top=c("z"),c("cc"),c("etop"); inb=(rel>-1)&(rel<.1); real=(c("top")>=45)&(np.minimum(b3,h3)>=45)
for nm,q in(("0.98 and more",cc>=.98),("0.965-0.98",(cc>=.965)&(cc<.98)),("under 0.965",cc<.965)):
    for a,b in((0,20),(20,26),(26,32),(32,60)):
        m=inb&q&(top>=a)&(top<b)&(low>=5); print("%-14s top %2d-%2d kft"%(nm,a,b)," ".join("%d: %+.1f (%d, cores %d)"%(lo,np.median((z-low)[w]),w.sum(),(w&real).sum()) if (w:=m&(z>=lo)&(z<lo+4)).sum()>40 else "%d: -"%lo for lo in(28,32,36,40,44,48)))
m=inb&(cc>=.98)&(top<26)&(z>=42); print("strong, alike, low top:",m.sum(),"cells; NOAA's strongest within 3 km, both:",np.percentile(np.minimum(b3,h3)[m],[5,25,50,75,95]).round(1),"| real cores",(m&real).sum())
