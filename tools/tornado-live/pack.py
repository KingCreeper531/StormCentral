"""
The one archive for the server: code, both versions' frozen files, the models, and three open days to replay.

  python pack.py <setup> <version 1's frozen rows.csv> <version 2's> <late.csv from late_grids.py> <out folder>

The same files give the same archive, byte for byte. Its SHA-256 is what the registration names; it stands beside it in SHA256.
"""
import glob
import gzip
import hashlib
import io
import os
import sys
import tarfile

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(HERE)
DAYS = ("2023-03-31", "2024-05-26", "2025-04-17")
TAKE = ("tornado-live/*.py", "tornado-live/*.json", "tornado-live/README.md", "tornado-live/SERVER.md", "tornado-look/*.py", "tornado-look/*.json", "tornado-look/v2/*.py", "tornado-look/v2/*.json",
        "tornado-look/decode.ts", "tornado-proof/*.py", "tornado-early/*.py", "tornado-together/version-2/**")


def own(q):
    """Only what lies in the row's own day, 12 to 12 UTC; the judge takes no other row, and no other day's moment is given away."""
    t = pd.to_numeric(q.t if "t" in q else q.step)
    b = (pd.to_datetime(q.day) - pd.Timestamp(0)) // pd.Timedelta(seconds=1) + 43200
    return q[(t >= b) & (t < b + 86400)]


def main():
    setup, one, two, late, out = sys.argv[1:]
    files = {}
    for t in TAKE:
        for f in glob.glob(f"{TOOLS}/{t}", recursive=True):
            if os.path.isfile(f) and "__pycache__" not in f:
                files["tornado/tools/" + os.path.relpath(f, TOOLS)] = f
    for f in ("config.json", "first-final.txt", "second-final.txt", "decode.cjs", "more.onnx", *(f"lists/{d}.parquet" for d in DAYS)):
        files["tornado/setup/" + f] = f"{setup}/{f}"
    for f in glob.glob(f"{setup}/early/*"):
        files["tornado/setup/early/" + os.path.basename(f)] = f
    for name, rows in (("frozen-rows-1.csv", one), ("frozen-rows-2.csv", two), ("late.csv", late)):
        q = pd.read_csv(rows, dtype=str, keep_default_na=False)
        files["tornado/setup/" + name] = own(q[q.day.isin(DAYS)]).to_csv(index=False).encode()
    files["tornado/setup/more.onnx.LICENSE"] = f"{HERE}/TORNET-LICENSE"  # the network in more.onnx is TorNet's
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w", format=tarfile.USTAR_FORMAT) as t:
        for name in sorted(files):
            f = files[name]
            if not isinstance(f, bytes):
                with open(f, "rb") as i:
                    f = i.read()
            x = tarfile.TarInfo(name)
            x.size, x.mode = len(f), 0o644
            t.addfile(x, io.BytesIO(f))
    data = gzip.compress(raw.getvalue(), 9, mtime=0)
    sha = hashlib.sha256(data).hexdigest()
    os.makedirs(out, exist_ok=True)
    with open(f"{out}/tornado-{sha[:12]}.tar.gz", "wb") as o:
        o.write(data)
    with open(f"{out}/SHA256", "w") as o:
        o.write(f"{sha}  tornado-{sha[:12]}.tar.gz\n")
    print(len(files), "files,", round(len(data) / 1e6, 1), "MB,", sha)


if __name__ == "__main__":
    main()
