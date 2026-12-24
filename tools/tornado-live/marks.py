"""
The book of marks: one line a word about a storm, each line sealed with the one before.

A line is JSON: when it was written, what it says, and `seal` = SHA-256 of (the seal before + the line without its seal). Whoever has
published one seal has fixed every line up to it; changing, adding or removing one afterwards shows. The hourly push holds only the seal
and the number of lines, never a mark, so nobody can read or act on them.

  python marks.py check <file> [<seal> <number of lines>]
"""
import hashlib
import json
import os
import sys

FIRST = "0" * 64


def seal(before, line):
    return hashlib.sha256((before + json.dumps(line, sort_keys=True, separators=(",", ":"))).encode()).hexdigest()


def read(path):
    """Lines and the last seal; stops with an error where a seal doesn't fit."""
    last, out = FIRST, []
    if os.path.exists(path):
        for k, l in enumerate(open(path), 1):
            r = json.loads(l)
            s = r.pop("seal")
            if s != seal(last, r):
                raise SystemExit(f"{path}: line {k} was changed or one before it is missing")
            last = s
            out.append(r)
    return out, last


class Book:
    def __init__(self, path):
        lines, self.last = read(path)
        self.n, self.f = len(lines), open(path, "a")

    def write(self, line):
        self.last = seal(self.last, line)
        self.n += 1
        self.f.write(json.dumps(line | {"seal": self.last}, sort_keys=True, separators=(",", ":")) + "\n")

    def done(self):
        self.f.flush()
        os.fsync(self.f.fileno())


if __name__ == "__main__":
    lines, last = read(sys.argv[2])
    print(len(lines), "lines, all seals fit; the last one", last)
    if len(sys.argv) > 4:
        _, n = sys.argv[3], int(sys.argv[4])
        s = FIRST
        for r in lines[:n]:
            s = seal(s, r)
        print("the published seal", "fits" if s == sys.argv[3] else "DOES NOT FIT")
        sys.exit(s != sys.argv[3])
