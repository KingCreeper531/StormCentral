# 32 new proof days, two or more days from every day used so far, drawn by a fixed seed, spread over the year
import csv,datetime as D,random
R=list(csv.DictReader(open("days.csv"))); used={D.date.fromisoformat(r["issue_utc"][:10]) for r in R if r["used_for"]!="proof_3"}; R=[r for r in R if r["used_for"]!="proof_3"]
random.seed(20261224); a,b=D.date(2025,12,5),D.date(2026,12,13); allday=[a+D.timedelta(n) for n in range((b-a).days)]
far=lambda d,g:all(abs((d-u).days)>=g for u in used); cand=[d for d in allday if far(d,2)]; print("candidates",len(cand)); step=len(cand)/32; pick=sorted({cand[int(i*step+random.random()*step)] for i in range(32)}); out=[]
for i,d in enumerate(pick):
    am=i%2; t=D.datetime(d.year,d.month,d.day,14 if am else 2,30); r=t.replace(minute=0,hour=12 if am else 0); f=lambda x:x.strftime("%Y-%m-%dT%HZ")
    out.append(dict(issue_utc=t.strftime("%Y-%m-%dT%H:%MZ"),used_for="proof_3",hrrr_run=f(r),hrrr_run_first_hours=f(r+D.timedelta(hours=1)),gfs_run=f(r-D.timedelta(hours=6)),nbm_run=f(r)))
w=csv.DictWriter(open("days.csv","w"),R[0].keys(),lineterminator="\n"); w.writeheader(); w.writerows(R+out); print(len(out),[o["issue_utc"][:13] for o in out])
