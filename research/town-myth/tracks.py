"""Links the radars' rotation detections of one year into tracks. usage: tracks.py open|closed year...
A detection continues a track of the same radar if it comes 2-13 min later and lies where the track was heading.
Track ids are per radar and storm day. The algorithm's own cell numbers are only a tie-breaker."""
import sys
from common import *
KM = 111.195
def radar_sites(d):
    """Radar position from its own detections: each one minus its range (nautical miles) and azimuth; the median."""
    d = d[d.RANGE.between(10, 60)]; r = d.RANGE*1.852; a = np.radians(d.AZIMUTH)
    la = d.LAT - r*np.cos(a)/KM; lo = d.LON - r*np.sin(a)/(KM*np.cos(np.radians(d.LAT)))
    return pd.DataFrame(dict(WSR_ID=d.WSR_ID, la=la, lo=lo)).groupby("WSR_ID").median()
def link(T, X, Y, cid):
    """T minutes sorted, X Y km. Returns track number and motion (km/min) at each detection."""
    n = len(T); tr = -np.ones(n, int); U = np.full(n, np.nan); V = np.full(n, np.nan)
    vols, start = np.unique(T, return_index=True); end = np.r_[start[1:], n]
    live, nt, hist = {}, 0, {}
    for s, e in zip(start, end):
        t = T[s]; cand = []
        for k, j in list(live.items()):
            dt = t - T[j]
            if dt > 13: del live[k]; continue
            if dt < 2: continue
            for i in range(s, e):
                if np.isnan(U[j]):
                    dist = np.hypot(X[i]-X[j], Y[i]-Y[j]); ok = dist <= 2.1*dt+2; cost = dist*.6
                else:
                    dist = np.hypot(X[i]-X[j]-U[j]*dt, Y[i]-Y[j]-V[j]*dt); ok = dist <= 3+.7*dt; cost = dist
                if ok: cand.append((cost - 3*(cid[i] == cid[j]), k, i))
        used_k, used_i = set(), set()
        for c, k, i in sorted(cand):
            if k in used_k or i in used_i: continue
            used_k.add(k); used_i.add(i); tr[i] = k; live[k] = i; h = hist[k]; h.append(i)
            h2 = [q for q in h if t - T[q] <= 25]
            if T[i]-T[h2[0]] >= 8 and len(h2) >= 3:
                tt = T[h2]-T[h2].mean(); U[i] = (tt*X[h2]).sum()/(tt**2).sum(); V[i] = (tt*Y[h2]).sum()/(tt**2).sum()
        for i in range(s, e):
            if tr[i] < 0: tr[i] = nt; live[nt] = i; hist[nt] = [i]; nt += 1
    return tr, U, V
if __name__ == "__main__":
    which = sys.argv[1]
    for y in sys.argv[2:]:
        d = pd.read_parquet(f"{PREP}/{which}-{y}.parquet")
        d = d[d.LON.between(-126, -66) & d.LAT.between(24, 50.5)]
        sites = radar_sites(d); d = d.join(sites, on="WSR_ID"); d = d[d.la.notna()]
        d["y"] = (d.LAT-d.la)*KM; d["x"] = (d.LON-d.lo)*KM*np.cos(np.radians((d.LAT+d.la)/2))
        d = d[np.hypot(d.x, d.y) < 200].sort_values(["WSR_ID", "day", "t"]).reset_index(drop=True)
        d["m"] = (d.t - EPOCH).dt.total_seconds()/60
        out = []
        for (w, dd), g in d.groupby(["WSR_ID", "day"], sort=False):
            tr, U, V = link(g.m.to_numpy(), g.x.to_numpy(), g.y.to_numpy(), g.CELL_ID.to_numpy()); out.append(np.c_[tr, U, V])
        o = np.concatenate(out); d["track"] = o[:, 0].astype(int); d["u"], d["v"] = o[:, 1], o[:, 2]
        d[["WSR_ID","day","t","m","x","y","LAT","LON","track","u","v","rank","low_topped","LL_ROT_VEL","MAX_RV_KTS","LL_BASE","DEPTH_KFT","TVS"]].to_parquet(f"{PREP}/{which}-tr-{y}.parquet")
        sites.to_csv(f"{PREP}/sites-{which}-{y}.csv"); print(y, len(d), d.u.notna().sum(), flush=True)
