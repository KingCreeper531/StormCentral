"""
The average of several models' chances, row for row:  python mix.py <out.parquet> <scores.parquet> <scores.parquet>…

Rows that a model left out (its chance was under 0.002) count as 0.001.
"""
import shutil
import sys

import pandas as pd


def main(out, files):
    parts = [pd.read_parquet(f) for f in files]
    key = ["day", "row"]
    rows = pd.concat(parts).drop_duplicates(key).drop(columns="score")
    each = pd.concat([q.set_index(key).score.rename(i) for i, q in enumerate(parts)], axis=1).fillna(0.001)
    rows.merge(each.mean(axis=1).rename("score").reset_index(), on=key).sort_values(["day", "t"]).to_parquet(out)
    days = [open(f.replace(".parquet", ".days.json")).read() for f in files]
    assert len(set(days)) == 1, "scores of other days"
    shutil.copy(files[0].replace(".parquet", ".days.json"), out.replace(".parquet", ".days.json"))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
