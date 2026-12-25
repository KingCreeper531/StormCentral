import sys,re,pandas as pd,numpy as np
tag=sys.argv[1] if len(sys.argv)>1 else ""
a=pd.read_pickle("all.pkl"); a["act"]=a.vtec.str.extract(r"^\w\.(\w+)\.")[0].fillna("")
a["ended"]=a.act.isin(["CAN","EXP","UPG"]); a["testmsg"]=a.vtec.str.startswith("T.")
a["office"]=a.vtec.str.extract(r"^\w\.\w+\.\w(\w{3})\.")[0].fillna(a.pil.str[3:])
a["ph"]=np.where(a.vtec.str.contains(r"\.TO\.")|a.kind.isin(["TOR","SVS"])&(a.vtec==""),"TO","FF")
def load(w):
    t=pd.read_csv(f"ts-{w}{tag}.csv",index_col=0); j=pd.read_csv(f"java-{w}{tag}.csv",index_col=0,keep_default_na=False); r={}
    m=lambda to,ff: ((a.ph=="TO")&to.reindex(a.index).astype(bool))|((a.ph=="FF")&ff.reindex(a.index).astype(bool))
    anyw=lambda to,ff: to.reindex(a.index).astype(bool)|ff.reindex(a.index).astype(bool)
    r["page and web push"]=(m(t.page_to,t.page_ff),anyw(t.page_to,t.page_ff))
    r["push: called its own"]=(m(t.push_to,t.push_ff),anyw(t.push_to,t.push_ff))
    r["Android night alarm"]=(m(j.night_called=="Tornado Emergency",j.night_called=="Flash Flood Emergency"),anyw(j.night_called=="Tornado Emergency",j.night_called=="Flash Flood Emergency"))
    r["Android in the background"]=(m(j.back_to,j.back_ff),anyw(j.back_to,j.back_ff))
    return r
if __name__=="__main__":
    live=~a.ended&~a.testmsg
    now=live&(a.truth=="now"); no=live&(a.truth!="now")
    print("in force",live.sum(),"really",now.sum(),"not",no.sum(),"(over",(no&(a.truth=="over")).sum(),"only mentioned",(no&(a.truth=="mention")).sum(),") ; warnings with a real one",a[now].event.nunique())
    for w in "AB":
        R=load(w); print("WAY",w)
        for k,(own,anyk) in R.items():
            miss=now&~own; false=no&anyk
            ev=a[now].event.nunique(); caught=a[now&own].event.unique(); never=set(a[now].event)-set(caught)
            print(f"  {k:28s} missed {miss.sum():4d} of {now.sum()} ({100*miss.sum()/now.sum():.1f}); whole warnings never named {len(never)} of {ev}; falsely named {false.sum()} (over {(false&(a.truth=='over')).sum()}, mentioned {(false&(a.truth=='mention')).sum()}) ; ended messages named {(a.ended&anyk).sum()}, tests {(a.testmsg&anyk).sum()}")
