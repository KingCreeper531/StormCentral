"""
What a run says, as ../tornado-proof/LIVE.md wants it: one file for each calculation, also without a storm, each with the SHA-256 of the
one before and a number that goes up by one. Whoever has fixed one file has fixed every file before it.

Where they go is a store with one way in: put(name, bytes) refuses a name that is there. Here it is a folder. For a real run it has to be a
locked bucket whose provider sets the upload time, and that time is the mark's time; it isn't built, because there is no account for it yet.

  python marks.py check <folder> [<SHA-256 of a file> <its number>]
"""
import datetime as dt
import glob
import gzip
import hashlib
import json
import os
import sys

FIRST = "0" * 64
sha = lambda b: hashlib.sha256(b).hexdigest()


class Folder:
    """version: the first 12 signs of one version's name, where two versions write into the same folder."""

    def __init__(self, path, version="*"):
        self.path, self.version = path, version

    def put(self, name, data):
        f = os.path.join(self.path, name)
        os.makedirs(os.path.dirname(f), exist_ok=True)
        with open(f, "xb") as o:  # never over another
            o.write(data)
            o.flush()
            os.fsync(o.fileno())

    def all(self):
        return [(f, open(f, "rb").read()) for f in sorted(glob.glob(f"{self.path}/live/{self.version}/*/*.json.gz"))]


def read(store):
    """What every file says, in order; stops where the chain is broken. Returns the files and the last one's SHA-256."""
    last, out = FIRST, []
    files = [(name, raw, json.loads(gzip.decompress(raw))) for name, raw in store.all()]
    for name, raw, q in sorted(files, key=lambda f: f[2]["n"]):
        if q["n"] != len(out) + 1 or q["before"] != last:
            raise SystemExit(f"{name}: this file or one before it was changed, is missing or was put in")
        last = sha(raw)
        out.append(q)
    return out, last


class Book:
    def __init__(self, store, version):
        lines, self.last = read(store)
        self.n, self.store, self.version = len(lines), store, version

    def write(self, begun, said):
        """begun: when the calculation began, which names the file. Returns its size."""
        at = dt.datetime.fromtimestamp(begun, dt.timezone.utc)
        day = (at - dt.timedelta(hours=12)).date()
        raw = gzip.compress(json.dumps({"version": self.version, "n": self.n + 1, "before": self.last, "begun": round(begun, 1)} | said, separators=(",", ":")).encode(), mtime=0)
        self.store.put(f"live/{self.version[:12]}/{day}/{at:%Y%m%dT%H%M%SZ}.json.gz", raw)
        self.n, self.last = self.n + 1, sha(raw)
        return len(raw)


if __name__ == "__main__":
    fits = False
    for v in sorted(os.listdir(f"{sys.argv[2]}/live")):  # each version has its own chain
        s = Folder(sys.argv[2], v)
        q, last = read(s)
        print(f"version {v}:", len(q), "files, the chain is whole; the last one", last)
        if len(sys.argv) > 4:
            fits |= sys.argv[3] in {sha(r) for _, r in s.all() if json.loads(gzip.decompress(r))["n"] == int(sys.argv[4])}
    if len(sys.argv) > 4:
        print("the published SHA-256", "fits" if fits else "DOES NOT FIT")
        sys.exit(not fits)
