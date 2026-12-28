"""python test_once.py <work> <as-counted.parquet#chance> <real.parquet#chance> <path 2's folder> <empty folder>: once.py on made-up voices and on what it must refuse."""
import contextlib
import io
import json
import os
import sys

import numpy as np
import pandas as pd

import once as O
import rows
import third

work, one, real, two, out = sys.argv[1:]
os.makedirs(out, exist_ok=True)
assert not os.listdir(out), "the folder has to be empty"
days = rows.allowed(O.used())
base = {"word": "a test", "list": "line", "line": os.path.join(rows.HERE, "version-2-line.json"), "line_sha256": O.LINE, "days": os.path.join(rows.HERE, "counted/days.txt"), "one": one, "real": real, "two": two, "two_sha256": {}}


def refused(**change):
    json.dump(base | change, open(f"{out}/word.json", "w"))
    try:
        O.read(f"{out}/word.json")
    except AssertionError as e:
        return str(e)
    raise SystemExit(f"not refused: {change}")


# On the 307 days themselves only the inputs' checksums are read here, no row and no truth.
is_ = lambda f: O.sha(f.partition("#")[0])
new = {"days": os.path.join(rows.HERE, "counted/version-2-days.txt"), "two_sha256": {os.path.basename(f): O.sha(f) for f in O.files(two)}, "one_sha256": is_(one), "real_sha256": is_(real)}
json.dump(base | new, open(f"{out}/word.json", "w"))
O.read(f"{out}/word.json")
print("inputs refused:", refused(**new | {"one": real}), "|", refused(**new | {"real_sha256": is_(one), "real": one}), "|", refused(**new | {"one": one.partition("#")[0]}), "|", refused(**new | {"two_sha256": {}}), "|", refused(**new | {"list": "voice", "voice": {"counted": two + "/../days.txt", "real": two + "/../days.txt"}, "voice_sha256": {"counted": "0", "real": "0"}}))
print("refused:", refused(word=" "), "|", refused(line_sha256="0"), "|", refused(), "|", refused(list="trees"))

# The places made here are those the voice was asked about, but for some at the very edge: that list came from path 1's rounded chances.
ask, k = pd.read_parquet(os.path.join(rows.HERE, third.ASKED)), {}
for name, src in (("counted", one), ("real", real)):
    q = O.said(base, days, src)
    k[name] = O.asked(q)
    if name == "counted":
        assert (q.id.to_numpy()[ask.row] == ask.id.to_numpy()).all() and (q.t.to_numpy()[ask.row] == ask.t.to_numpy()).all()
        off = np.setxor1d(k[name], ask.row)
        top = np.maximum(q.two_line.to_numpy(), q.score.to_numpy())[off]
        assert len(off) < 0.001 * len(ask) and top.max() < 0.0205 and top.min() > 0.0195, (len(off), top.min(), top.max())
    v = np.random.default_rng(1).beta(1, 9, len(k[name]))
    v[::20] = np.nan
    pd.DataFrame({"row": k[name], "chance": v}).to_parquet(f"{out}/voice-{name}.parquet")
print("places:", {n: len(x) for n, x in k.items()}, "; other than asked before, all at the edge:", len(off))
pd.DataFrame({"row": ask.row, "chance": np.random.default_rng(1).beta(1, 9, len(ask))}).to_parquet(f"{out}/voice-asked.parquet")
O.freeze(work, one, two, f"{out}/voice-asked.parquet", f"{out}/line.json")
print("weights of a voice of pure chance:", [round(f["weights"][4], 3) for f in json.load(open(f"{out}/line.json"))["folds"]])
said = io.StringIO()
with contextlib.redirect_stdout(said):
    O.rehearse(work, one, real, two, f"{out}/count", f"{out}/line.json", f"{out}/voice-counted.parquet", f"{out}/voice-real.parquet")
print(said.getvalue())
try:
    O.rehearse(work, one, real, two, f"{out}/count")
except AssertionError as e:
    print("a second time is refused:", e)
