"""Shared settings. DATA is where raw and prepared files live (never in the repository)."""
import os, numpy as np, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get("TOWN_MYTH_DATA", os.path.join(HERE, "data"))
RAW, PREP = os.path.join(DATA, "raw"), os.path.join(DATA, "prep")
os.makedirs(PREP, exist_ok=True)
R = 6371.0
EPOCH = pd.Timestamp("2009-01-01")
def day_of(t):
    """The storm day runs 12 UTC to 12 UTC; returned as days since 2009-01-01."""
    return ((t - pd.Timedelta(hours=12)).dt.floor("D") - EPOCH).dt.days
def day_table():
    return pd.read_csv(os.path.join(HERE, "days.csv"), parse_dates=["week_start"])
def is_closed(day):
    c = day_table().closed.to_numpy(bool)
    w = np.asarray(day) // 7
    out = np.ones(len(w), bool)               # anything outside the table counts as closed
    ok = (w >= 0) & (w < len(c)); out[ok] = c[w[ok]]
    return out
