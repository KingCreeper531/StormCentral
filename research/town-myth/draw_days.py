"""Draws the closed weeks. Run once, before any data was looked at. Weeks, so that neighboring days stay together."""
import numpy as np, pandas as pd, os
from common import HERE, EPOCH
weeks = pd.date_range(EPOCH, "2026-11-30", freq="7D")
rng = np.random.default_rng(20261224)
closed = np.zeros(len(weeks), int)
yr = weeks.year.to_numpy()
for y in np.unique(yr):                       # 40% of every year's weeks
    i = np.flatnonzero(yr == y); closed[rng.permutation(i)[:round(.4*len(i))]] = 1
pd.DataFrame(dict(week_start=weeks.strftime("%Y-%m-%d"), closed=closed)).to_csv(os.path.join(HERE,"days.csv"), index=False)
print(len(weeks), closed.sum())
