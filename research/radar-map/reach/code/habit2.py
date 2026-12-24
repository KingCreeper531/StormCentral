from lab import *; import math
z=np.load(H+"/../data/habit.npz"); sh=z["share"]; us=z["usual"]; n=z["n"]; km=np.arange(460)+.5; w=km*np.pi/360
for q in(30,40,50,60,75): m=sh>=q; print(f"share >= {q}%: km2 in all {int((m*w).sum())}, past 10 km {int((m[:,:,10:]*w[10:]).sum())}, past 40 km {int((m[:,:,40:]*w[40:]).sum())}")
print("usual dBZ there", np.percentile(us[(sh>=50)],[10,50,90])/2-33)
# clusters past 15 km: strongest places
best=[]
for i,s in enumerate(BASE):
    m=(sh[i]>=60)&(us[i]>=106); m[:,:15]=False
    a=np.add.reduceat((m*w).reshape(720,460)[:, :460//10*10].reshape(720,46,10).sum(2),np.arange(0,720,20),0)
    for x in np.argsort(-a.ravel())[:3]:
        r,c=divmod(x,46); best.append((a[r,c],s[0],s[1],r*10+5,c*10+5,us[i][r*20:r*20+20,c*10:c*10+10][m[r*20:r*20+20,c*10:c*10+10]].mean()/2-33 if a[r,c] else 0))
best.sort(reverse=True)
for a,s,st,az,k,d in best[:32]:
    q=[b for b in BASE if b[0]==s][0]; la=q[2]+k/111.2*math.cos(math.radians(az)); lo=q[3]+k/111.2*math.sin(math.radians(az))/math.cos(math.radians(q[2])); print(f"{s} {st} az {az} {k} km: {a:.0f} km2 at {la:.2f} {lo:.2f}, usual {d:.0f} dBZ")
