# The rule as it's fixed (0.8 of the difference, straight down to nothing at 24 hours), on periods nobody had looked at.
import glob, numpy as np, sys
sys.argv = [sys.argv[0]]; exec(open("judge.py").read().split("names = sys.argv")[0])
w = .8 * np.clip(1 - h / 24, 0, 1)
for n in ("october-2025.json", "plains-and-lakes-smoke-2025.json"):
    c = cases(n, 1); y = c[3]; p = np.maximum(0, c[2] + w * (c[0] - c[1])[:, None]); print("==", n[:-5], len(y), "starts; over 100:", (y > 100).sum(), "unhealthy:", (y > 150).sum())
    for lo, hi in ((0, 6), (6, 12), (12, 24), (24, 48)):
        Y = y[:, lo:hi]; bad = Y > 100; ok = Y <= 50; print(f"   {lo:2d}-{hi:2d} h: model {off(c[2][:, lo:hi], Y):5.1f} moved {off(p[:, lo:hi], Y):5.1f}", "| over 100 called 100 or less", " / ".join(f"{(q[:, lo:hi][bad] <= 100).mean():.0%}" for q in (c[2], p)) if bad.sum() > 200 else "", "| 50 or less called over 100", " / ".join(f"{(q[:, lo:hi][ok] > 100).mean():.1%}" for q in (c[2], p)))
    e0, e1 = (np.nanmean(np.abs(q[:, :24] - y[:, :24]), 1) for q in (c[2], p)); D = sorted(set(c[4])); print(f"   first day closer on {sum(np.nanmean(e1[c[4] == k]) < np.nanmean(e0[c[4] == k]) for k in D)} of {len(D)} days, in {np.nanmean(e1 < e0):.0%} of the starts")
