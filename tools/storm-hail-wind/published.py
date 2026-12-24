"""
ProbSevere 3 on days of 2023, from what its makers published (zenodo.org/records/10891478): their models on their own storms.

  python published.py <folder with the three files> <out>

The published table holds the first half of each storm's life with all inputs of version 3, and leaves out short storms (seen on
2023-06-15 against the live files: 38 of 100 storm minutes, 60 to 70 of those with a report ahead). So shares of right marks are
higher here than on ordinary days, and the end of a storm is missing. Only comparisons on the same rows count; its own columns "probhail" and "probwind"
are version 2 (correlation 0.99 with the live files), so version 3 is counted here with the published models. On a day of August
2025 they give what the live files say (correlation 0.99 for hail, 0.98 for wind, with two inputs of each missing there).
Version 3's makers learned from 2018 to 2021 and tuned on 2022: 2023 is new to it.
"""
import os
import pickle
import sys

import lightgbm as lgb
import numpy as np
import pandas as pd

import reports as R

# A pickle can run code while it is read. Only these are let through.
FINE = {
    "builtins.slice", "numpy.ndarray", "numpy.dtype", "numpy.core.multiarray._reconstruct", "numpy.core.multiarray.scalar", "numpy.core.numeric._frombuffer",
    "pandas._libs.arrays.__pyx_unpickle_NDArrayBacked", "pandas._libs.internals._unpickle_block", "pandas.core.arrays.datetimes.DatetimeArray",
    "pandas.core.frame.DataFrame", "pandas.core.internals.managers.BlockManager", "pandas.core.indexes.base._new_Index", "pandas.core.indexes.base.Index",
    "pandas.core.indexes.range.RangeIndex", "collections.defaultdict", "collections.OrderedDict", "lightgbm.basic.Booster", "lightgbm.sklearn.LGBMClassifier",
    "sklearn.preprocessing._label.LabelEncoder",
}  # fmt: skip


class Careful(pickle.Unpickler):
    def find_class(self, module, name):
        if f"{module}.{name}" not in FINE:
            raise pickle.UnpicklingError(f"not let through: {module}.{name}")
        return super().find_class(module, name)


def load(f):
    with open(f, "rb") as h:
        return Careful(h).load()


def table(f):
    """A published year, free days only."""
    d = load(f)
    d["day"] = (d.dts - pd.Timedelta(hours=12)).dt.strftime("%Y-%m-%d")
    return d[d.day.isin(R.free())].reset_index(drop=True)


if __name__ == "__main__":
    folder, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    d = table(f"{folder}/storm_atts_2023.pkl") if os.path.exists(f"{folder}/storm_atts_2023.pkl") else pd.read_parquet(f"{folder}/v3-2023.parquet")
    d = d[d.day.isin(R.free())]
    q = pd.DataFrame({"day": d.day, "minute": d.dts.astype("datetime64[s]").astype(np.int64) // 60, "lat": d.mean_lat.astype(float), "lon": d.mean_lon.astype(float)})
    for m in ("ph", "pw"):
        b = lgb.Booster(model_file=f"{folder}/{m}.txt") if os.path.exists(f"{folder}/{m}.txt") else load(f"{folder}/{m}v3_lgb_classifier.pkl").booster_
        q[m] = 100 * b.predict(d[b.feature_name()].to_numpy(), num_threads=2)
    for day, g in q.groupby("day"):
        g.drop(columns="day").to_parquet(f"{out}/{day}.parquet")
    print(q.day.nunique(), "days", len(q), "rows")
