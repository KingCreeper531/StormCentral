"""My verdict for every segment, from reading (RULE.md). now / over / mention; doubt = counted as now but doubtful."""
import pandas as pd,re
c=pd.read_pickle("c.pkl"); q=pd.read_pickle("q.pkl")
R=lambda a,b: set(range(a,b+1))
OVER={1556,1557,1568,1633,2078,3544,18301,12702,9430,19599}
ELSE={1691,1781,1928,1951,2190,2239,2313,2314,2315,2404,3043,3448,3677,4870,5086,5088,5520,5665,5693,5754,5756,5758,6457,6752,7362,7363,17781,18364}
MENT={316,405,427,1172,1369,1371,1528,1529,1748,1808,1968,2114,2115,2116,2462,2920,2972,3040,3068,3278,3649,3768,3769,4543,5213,5751,7694,7746,8258,8318,8678,8866,8873,9039,9040,9104,9105,9463,10236,10274,10278,10281,10283,10750,11332,13735,13744,13746,13748,16753,16897,17895,17999,18098,18099,18233,18420,18969,19642}|R(10311,10335)|R(17902,17906)
NOW={13745}
DOUBT={572,994,996,1824,13756,14318,14319}
def verdict(i,r):
    if r.onlypds: return "mention"
    if r.test or "ONTARIO" in r.up: return "mention"
    if i in NOW: return "now"
    if i in OVER: return "over"
    if i in ELSE|MENT: return "mention"
    if re.search("CAN|EXP|UPG",r.act): return "over"
    return "now"
c["truth"]=[verdict(i,r) for i,r in c.iterrows()]; c["doubt"]=c.index.isin(DOUBT)
if __name__=="__main__":
    print(c.truth.value_counts().to_dict()); print(pd.crosstab(c.kind,c.truth))
    c.to_pickle("truth.pkl")
