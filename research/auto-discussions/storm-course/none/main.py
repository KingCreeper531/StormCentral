from read import *
for r in("FL","NW"):
    for dd in("2026-12-23","2026-12-24"): show(r+" "+dd,load(f"{r}-{dd}.csv"),["day","hour"])
b=load("US-????-??-??.csv"); show("B",b,"day")
x=b[(b.says=="none")]; g=x.groupby("day").m.apply(lambda v:100*(v<=10).mean()); print("none wrong by day, 10/50/90:",g.quantile([.1,.5,.9]).round(1).tolist())
mo=b.day.str[5:7].astype(int); 
for nm,s in(("Jun-Sep",mo.between(6,9)),("Mar-May",mo.between(3,5)),("Oct-Feb",~mo.between(3,9))): y=x[s[b.says=="none"]]; print(nm,y.day.nunique(),"days",rng(y,y.m<=10,"day"),"listed",rng(y,y.kind==1,"day"))
