"""
Has NOAA changed ProbSevere since the version was frozen?  python changed.py <days.txt> <folder with NOAA's pwv3_lgb_classifier.pkl, from zenodo.org/records/10891478>

Four files of each day (18, 21, 0 and 3 UTC). Looks at the storms' numbers only, at no report, and prints no chance of ours.
"""
import collections
import datetime as dt
import json
import os
import sys

import lightgbm as lgb
import numpy as np
import orjson

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import outlines  # noqa: E402
import published  # noqa: E402
import reports as R  # noqa: E402

F = outlines.F
USED = ["mucape", "mlcape", "ebshear", "srh01", "wind13", "mesh", "flash", "flashd", "lja", "maxll", "p98ll", "p98ml", "pwat", "wb0", "cape1030", "size", "beam", "vil", "h50", "et50", "ref20", "ref10", "comp", "fed", "icp", "lllr", "mllr", "lcl", "srw02", "srw46", "dcape"]
# The published wind model's inputs → our names and factors (past.py).
LIVE = {
    "max_compref": ("comp", 1), "max_vil": ("vil", 1), "max_ref10": ("ref10", 1), "max_ref20": ("ref20", 1), "max_llazshear": ("maxll", 1000), "p98_llazshear": ("p98ll", 1000), "max_mlazshear": ("p98ml", 1000),
    "flash_rate": ("flash", 1), "max_tltg_density": ("flashd", 1), "icp": ("icp", 0.01), "MLCAPE_merged_smoothed": ("mlcape", 1), "DCAPE_merged_smoothed": ("dcape", 1), "CAPE_M10M30_merged_smoothed": ("cape1030", 1),
    "LAPSERATE_03KM_merged_smoothed": ("lllr", 1), "MAX_LAPSERATE_26KM_merged_smoothed": ("mllr", 1), "WETBULB_0C_HGT_merged_smoothed": ("wb0", 304.8), "SRH_01KM_merged_smoothed": ("srh01", 1),
    "SRW02KM_merged_smoothed": ("srw02", 1), "SRW46KM_merged_smoothed": ("srw46", 1), "PWAT_merged_smoothed": ("pwat", 1), "MEANWIND_1-3kmAGL_merged_smoothed": ("wind13", 1),
}  # fmt: skip


def main(listed, folder):
    days = sorted(set(open(listed).read().split()))
    R.allowed(days)
    f = f"{folder}/pwv3_lgb_classifier.pkl"
    model = published.load(f).booster_
    products, fields, rows, missing, read = collections.Counter(), set(), [], [], 0
    for day in days:
        d, b, n = dt.date.fromisoformat(day), R.O.begins(day), 0
        fs = [x for k in (0, 1) for x in outlines.files(d + dt.timedelta(days=k)) if b <= x[0] < b + 86400]
        if len(fs) < 0.9 * 720:
            missing.append(f"{day}: {len(fs)} of 720 files")
        for h in (6, 9, 12, 15):
            near = min(fs, key=lambda x: abs(x[0] - b - h * 3600), default=None)
            raw = near and outlines.radar.get(f"{outlines.P.BUCKET}/{near[2]}").content
            if raw:
                j = orjson.loads(raw)
                products[j.get("product", "none")] += 1
                fields |= set(j["features"][0]["properties"]) if j["features"] else set()
                rows += F.parse(raw, near[0], near[1])[0]
                n += 1
        read += n
    v = {c: np.array(rows, float)[:, i] for i, c in enumerate(F.NAMES)}
    x = np.stack([v[LIVE[c][0]] * LIVE[c][1] if c in LIVE else np.zeros(len(rows)) if c == "maxrc_emiss" else np.full(len(rows), np.nan) for c in model.feature_name()], 1)
    p, k = 100 * model.predict(x), v["pwind"] >= 5
    out = {
        "days": len(days), "files_looked_at": read, "storms": len(rows), "products": dict(products), "fields": sorted(fields), "days_with_gaps": missing,
        "wind_model_against_file": {"correlation": round(float(np.corrcoef(p, v["pwind"])[0, 1]), 3), "file_minus_model_where_5_and_more": round(float((v["pwind"] - p)[k].mean()), 1)},
        "empty_of_100": {c: round(100 * float(np.isnan(v[c]).mean()), 1) for c in USED},
        "middle_and_high": {c: [round(float(q), 4) for q in np.nanpercentile(v[c], [50, 95])] if np.isfinite(v[c]).any() else None for c in USED},
    }
    ref = f"{HERE}/changed-reference.json"
    if "--reference" in sys.argv:
        json.dump(out, open(ref, "w"), indent=1)
    old = json.load(open(ref))
    print(json.dumps({c: out[c] for c in ("days", "storms", "products", "days_with_gaps", "wind_model_against_file")}, indent=1))
    say = []
    if set(out["products"]) != set(old["products"]):
        say.append(f"another product name: {out['products']}")
    if set(old["fields"]) - set(out["fields"]):
        say.append(f"fields gone: {sorted(set(old['fields']) - set(out['fields']))}")
    a, b = out["wind_model_against_file"]["correlation"], old["wind_model_against_file"]["correlation"]
    if a < 0.90:  # 0.95 on the 17 days of the reference, 0.97 on five others
        say.append(f"ProbWind no longer follows the published model: correlation {a}, was {b}")
    say += [f"{c}: empty in {out['empty_of_100'][c]} of 100 storms, was {old['empty_of_100'][c]}" for c in USED if out["empty_of_100"][c] > old["empty_of_100"][c] + 20]
    print("NOTHING FOUND THAT MAKES THE TEST VOID" if not say else "LOOK AT THIS:\n" + "\n".join(say))


if __name__ == "__main__":
    main(*sys.argv[1:3])
