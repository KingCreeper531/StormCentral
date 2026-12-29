"""
A full-speed replay of the open day 2023-03-31, in which each storm file counts from the second the run at real speed had read it, not from its upload.

  python from_reading.py <setup> <the real-speed run's said/> <folder> <from> <to> [<scans end so many seconds before a file>]

Written down before it was run (2026-12-29): the 12 seconds explain why at real speed only 67 of 72 strong marks had a partner in the frozen version's, if at least
95 of 100 strong marks of version 2 at real speed have a partner (10 km, 5 minutes) in this replay, and the other way round. The third number is a second try: live, the scans
looked at before a file are those of the round before, up to 15 s earlier. Nothing in the program is changed by the result.

Result: 71 of 72 both ways. The second try gave the same rows: a replay counts a scan from 30 s after its upload or later, so 15 s earlier can't matter.
"""
import re
import sys

import proof  # first: feeds puts another folder with a proof.py on the path
import feeds  # isort: skip
import marks  # isort: skip

setup, said, folder, lo, hi, *back = sys.argv[1:]
back = float(back[0]) if back else 0.0
q = marks.read(marks.Folder(said, proof.VERSIONS["1"][:12]))[0]
had = {}
for x in q:
    for s in x["sources"]:
        if s["name"].startswith("ProbSevere"):
            had.setdefault(s["name"], x["begun"])


class Replay(feeds.Replay):
    def __init__(self, day, lists):
        super().__init__(day, lists)
        self.files = sorted((max(up, had.get(k, up + 12)) if had.get(k, up) - up < 60 else up + 12, t, k) for up, t, k in self.files)


feeds.Replay = Replay
real = proof.loop.Loop.scans
proof.loop.Loop.scans = lambda self, now, until=None: real(self, now - back, until)
print(sum(bool(re.search("PROBSEVERE", k)) for k in had), "files' moments of reading known")
proof.replay(setup, "2023-03-31", folder, lo, hi)
