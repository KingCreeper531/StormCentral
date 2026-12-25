"""
The marks, written down the moment they are made: marks/<version>/<day>.jsonl, a day from 12 to 12 UTC, one line a mark and level.
The rule is the judge's (../tornado-proof/judge.py, marks): a mark holds 30 minutes; while it does, nothing within 10 km of its moved place
and nothing of the same storm begins another one. "made" is when the calculation that said it had ended, by our clock; for a proof the
upload time of the book's file counts instead (../tornado-proof/LIVE.md).

When a day is over, <day>.sha256 holds what can be published: the SHA-256 of the day's marks, and of the book's last file and its number.
A hash says nothing about the marks.   python made.py close <folder> <version, 12 characters> <day>
"""
import datetime as dt
import hashlib
import importlib.util
import json
import math
import os
import sys

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(HERE, "..", "tornado-proof"))
_ = importlib.util.spec_from_file_location("proof_judge", os.path.join(HERE, "..", "tornado-proof", "judge.py"))  # path 1 has another judge.py
J = importlib.util.module_from_spec(_)
_.loader.exec_module(J)

UTC = dt.timezone.utc
day_of = lambda t: str((dt.datetime.fromtimestamp(t, UTC) - dt.timedelta(hours=12)).date())


class Said:
    def __init__(self, folder, version, levels):
        self.folder, self.levels = os.path.join(folder, "marks", version[:12]), levels
        os.makedirs(self.folder, exist_ok=True)
        self.on, self.covered = {n: [] for n in levels}, {n: {} for n in levels}

    def path(self, day):
        return os.path.join(self.folder, f"{day}.jsonl")

    def again(self, now, covered=None):
        """After a start: the marks that still hold come from the files, so nothing is marked twice even if the last state wasn't saved."""
        for n in self.levels:
            self.covered[n] = dict((covered or {}).get(n, {}))
        for d in sorted({day_of(now - 2 * J.HOLDS), day_of(now)}):
            if os.path.exists(self.path(d)):
                for line in open(self.path(d)):
                    try:
                        q = json.loads(line)
                    except ValueError:  # half a line, written when the power went
                        continue
                    if q["level"] in self.levels and q["made"] + J.HOLDS >= now:
                        self.on[q["level"]].append((q["made"], q["lat"], q["lon"], q["east"], q["north"]))
                        self.covered[q["level"]][q["storm"]] = max(q["made"] + J.HOLDS, self.covered[q["level"]].get(q["storm"], 0))

    def add(self, made, storms, n):
        """storms: the book's list for this calculation. Returns the marks that begin."""
        if not storms:
            return []
        q = pd.DataFrame(storms)[["id", "lat", "lon", "east", "north", "second", "scan_end"]]
        q = J.at_tornado(q).assign(name=q.id.astype(str)).sort_values(["second", "name"], ascending=[False, True], kind="stable")
        new = []
        for level, least in self.levels.items():
            on = self.on[level] = [m for m in self.on[level] if m[0] + J.HOLDS >= made]
            covered = self.covered[level] = {k: v for k, v in self.covered[level].items() if v >= made}
            for r in q[q.second >= least].itertuples():
                if r.id in covered:
                    continue
                c, end = math.cos(math.radians(r.lat)), None
                for t, lat, lon, east, north in on:
                    d = made - t
                    y, x = (r.lat - lat) * J.KM - north * d / 1000, (r.lon - lon) * J.KM * c - east * d / 1000
                    if x * x + y * y <= J.NEAR_KM * J.NEAR_KM:
                        end = t + J.HOLDS
                        break
                if end is None:
                    on.append((made, r.lat, r.lon, r.east, r.north))
                    end = made + J.HOLDS
                    new.append({"made": round(made, 1), "utc": f"{dt.datetime.fromtimestamp(made, UTC):%Y-%m-%dT%H:%M:%SZ}", "level": level, "storm": int(r.id), "lat": round(r.lat, 4), "lon": round(r.lon, 4), "east": r.east, "north": r.north, "chance": r.second, "file": n, "scan_end": None if pd.isna(r.scan_end) else r.scan_end})
                covered[r.id] = end
        if new:
            with open(self.path(day_of(made)), "a") as f:
                f.write("".join(json.dumps(m, separators=(",", ":")) + "\n" for m in new))
                f.flush()
                os.fsync(f.fileno())
        return new


def close(folder, version, day, book=None):
    """What can be published once the day is over. book: (number of files, SHA-256 of the last one)."""
    d = os.path.join(folder, "marks", version[:12])
    f = os.path.join(d, f"{day}.jsonl")
    raw = open(f, "rb").read() if os.path.exists(f) else b""
    out = {"version": version[:12], "day": day, "marks_sha256": hashlib.sha256(raw).hexdigest(), "book_files": book and book[0], "book_last_sha256": book and book[1]}
    with open(os.path.join(d, f"{day}.sha256.part"), "w") as o:
        json.dump(out, o)
    os.replace(os.path.join(d, f"{day}.sha256.part"), os.path.join(d, f"{day}.sha256"))
    return out


if __name__ == "__main__":
    import marks

    q, last = marks.read(marks.Folder(sys.argv[2]))
    print(json.dumps(close(sys.argv[2], sys.argv[3], sys.argv[4], (len(q), last))))
