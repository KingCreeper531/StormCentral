"""Every score of RULES.md for the final version. AD_DATA=... python3 judge.py choose|proof"""
import sys
from final import *
import shapely

def main(folder):
    M = json.load(open(f"{HERE}/model.json")) if os.path.exists(f"{HERE}/model.json") else None; fs = files(folder); days = [d for _, d, _ in fs]; P = {t: np.load(f"{S}/{folder}-p-final/{t:%Y%m%d%H}.npy") for t, _, _ in fs}
    marks, counts, seas, quiet_days = {}, [], {}, set()
    for d in sorted(set(days)):
        a = datetime.strptime(d + "12", "%Y%m%d%H").replace(tzinfo=timezone.utc)
        if len(reports_between(a, a + timedelta(days=1))) <= 4: quiet_days.add(d)
    for t, d, _ in fs:
        g = grid(P[t][:, 0]) >= CUT; marks[t] = areas(g)[0]; rs = reports_between(t + WINDOW[0], t + WINDOW[1]); counts.append(score_run(g, rs, hits(rs)))
    c = by_day(np.array(counts), days); ds = sorted(set(days)); s = summary(c.sum(0))
    say = lambda n, v, q: print(f"{n:34s} {v:.3f} ({q[0]:.3f} to {q[1]:.3f})")
    print(f"{len(ds)} days, {len(fs)} writings, {c.sum(0)[4]:.0f} reports in windows, {c.sum(0)[6]:.0f} areas")
    for k in ("csi", "found", "right", "nothing"): say(k, s[k], interval(c, lambda v: summary(v)[k]))
    o = np.load(f"{S}/{folder}-opponents.npz"); import opponents
    co = np.load(f"{S}/choose-opponents.npz")["counts"].sum(0)
    for fam in dict.fromkeys(opponents.FAMILY.values()):
        i = max((k for k, r in enumerate(opponents.RULES) if opponents.FAMILY[r[0]] == fam), key=lambda k: np.nan_to_num(summary(co)["csi"])[k]); v = by_day(o["counts"], o["days"])[:, i]; q = summary(v.sum(0)); pair = np.concatenate([c, v], 1)
        lo, hi = interval(pair, lambda z: summary(z[:7])["csi"] - summary(z[7:])["csi"]); print(f"  {fam:40s} {opponents.RULES[i]!s:24s} CSI {q['csi']:.3f} found {q['found']:.2f} right {q['right']:.2f}; ours better by {s['csi'] - q['csi']:.3f} ({lo:.3f} to {hi:.3f})")
    # How many: areas that overlap from one writing to the next are one.
    new = dict.fromkeys(ds, 0); 
    for t, d, _ in fs:
        before = marks.get(t - timedelta(hours=3)) if t.hour != 12 else None; lab = marks[t]
        for a in range(1, lab.max() + 1): new[d] += before is None or not (before[lab == a] > 0).any()
    for name, ms in SEASONS.items():
        k = [i for i, d in enumerate(ds) if int(d[4:6]) in ms]
        if k: q = summary(c[k].sum(0)); print(f"  {name:7s} {len(k):3d} days: CSI {q['csi']:.3f} found {q['found']:.2f} right {q['right']:.2f}; {c[k, 6].sum() / len(k) / 8:.2f} areas a writing, {np.mean([new[ds[i]] for i in k]):.2f} different ones a day, days with none {np.mean([c[i, 6] == 0 for i in k]):.2f}")
    k = [i for i, d in enumerate(ds) if d in quiet_days]; print(f"  quiet days ({len(k)}): {np.mean([new[ds[i]] for i in k]):.2f} different areas a day, {c[k, 6].sum() / len(k) / 8:.3f} a writing")
    for y in sorted({d[:4] for d in ds}): q = summary(c[[i for i, d in enumerate(ds) if d[:4] == y]].sum(0)); print(f"  {y}: CSI {q['csi']:.3f} found {q['found']:.2f} right {q['right']:.2f}")
    for h in (12, 15, 18, 21, 0, 3, 6, 9): q = summary(np.array([x for x, f in zip(counts, fs) if f[0].hour == h]).sum(0)); print(f"  run {h:2d} UTC: CSI {q['csi']:.3f} found {q['found']:.2f} right {q['right']:.2f}", end=";")
    print()
    # Official discussions and watches: covered by 25 % or more, written 6 h before to 1 h after; and how much earlier.
    def covered(items, label):
        got, lead, n = 0, [], 0
        for issued, g in items:
            sq = squares_in(g); k = [t for t in marks if timedelta(hours=-1) <= issued - (t + ISSUED) <= timedelta(hours=6)]
            if not k or not sq.any(): continue
            n += 1; ok = [t for t in k if (marks[t][sq] > 0).mean() >= .25]
            if ok: got += 1; lead.append((issued - (min(ok) + ISSUED)).total_seconds() / 3600)
        if n: print(f"  {label}: {got}/{n} covered ({got / n:.2f}); first area {np.median(lead):.1f} h before it (middle half {np.percentile(lead, 25):.1f} to {np.percentile(lead, 75):.1f}), later than it {np.mean(np.array(lead) < 0):.2f}")
    span = [(datetime.strptime(d + "12", "%Y%m%d%H").replace(tzinfo=timezone.utc)) for d in ds]; inside = lambda t: any(a <= t < a + timedelta(days=1) for a in span); ys = {a.year for a in span} | {(a + timedelta(days=1)).year for a in span}
    m = [x for y in ys if os.path.exists(f"{S}/obs/mcd{y}.zip") for x in discussions(y) if inside(x[0])]
    covered([(x[0], x[2]) for x in m if x[3]], "discussions before a watch"); covered([(x[0], x[2]) for x in m if not x[3]], "discussions in a watch")
    covered([(x[0], x[2]) for y in ys if os.path.exists(f"{S}/obs/ww{y}.geojson") for x in watches(y) if inside(x[0])], "watches")
    if M:
        rows = area_rows(folder)
        for i, k in enumerate(KINDS):
            a = M["area"][k]; p = np.array([1 / (1 + math.exp(-(r[2][i] @ np.array(a[:2]) + a[2]))) for r in rows]); y = np.array([r[3][i] > 0 for r in rows]); print(f"  stated chance, {k}:", end=" ")
            for lo, hi in ((0, .2), (.2, .4), (.4, .6), (.6, .8), (.8, .9), (.9, 1.01)):
                b = (p >= lo) & (p < hi)
                if b.sum() >= 15: print(f"said {p[b].mean():.2f} was {y[b].mean():.2f} (n {b.sum()})", end="; ")
            print()

if __name__ == "__main__": main(sys.argv[1])
