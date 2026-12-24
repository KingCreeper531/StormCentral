"""
A correction, made after the proof: ProbTor counted only where the storm list could already be read.

Version 1's rule looks at every source from 10 minutes before a storm's first cell on the list. For ProbTor that meant
marks on storms that nobody could have known from the list yet: it comes 7 minutes after the scan. Here a storm counts
for ProbTor only from then on, and until 20 minutes after its last listed scan.

  python probtor_readable.py <work>     → probtor-readable.json (the days of the proof)
"""
import glob
import json
import os
import sys

import numpy as np

import proof
import proof_draw
import result
import run
import score

HERE = os.path.dirname(os.path.abspath(__file__))
LISTED_S = 20 * 60


def readable(cases):
    """The same storms, ProbTor only while the list showed them."""
    cut = total = 0
    for c in cases:
        if len(c.probtor):
            seen = np.sort(c.tvs[:, 0])  # each scan's time on the list
            i = np.searchsorted(seen, c.probtor[:, 0], side="right") - 1
            keep = (i >= 0) & (c.probtor[:, 0] - seen[np.maximum(i, 0)] <= LISTED_S)
            cut, total = cut + int((~keep).sum()), total + len(keep)
            c.probtor = c.probtor[keep]
    return cut, total


def tables(work):
    tor, pick, random, days = proof.load(work)
    war, (js, net, *_), ps, there = proof.warnings(work), proof.scored(work), {}, {}
    for o in sorted(glob.glob(f"{work}/ps??.json")):
        ps |= run.read_probtor(o[:-5])
        there |= json.load(open(o[:-5] + ".info"))[1]
    begins, k = {d: run.begins(d) for d in days}, result.index(proof_draw.frozen()["strong_threshold"])
    weaker = result.index(proof_draw.frozen()["weaker_threshold_two_scans_in_a_row"])
    out = {}
    for name, ds, full, truth in (("random_days", random, random, tor), ("drawn_tornadoes", sorted({q["day"] for q in pick}), [], pick)):
        cs = run.cases(proof.storms_of(work, ds, full, pick), js, net, ps, truth, war)
        for when in ("as published", "only while the list showed the storm"):
            if when != "as published":
                cut, total = readable(cs)
                out[name]["left_out"] = f"{cut} of {total} values"
            c = result.Counts(cs, truth, ds, begins, {d: there.get(d, 1 if name != "random_days" else 0) for d in ds})
            row = {"ProbTor at 30%": c.row("probtor", 29, c.ps)}
            if name == "random_days":
                early = score.unwarned(cs, "probtor", 30, truth, war, begins).values()
                row["right marks without a warning"] = [sum(x[0] for x in early), sum(x[1] for x in early)]
                row["strong against ProbTor"], row["weaker against ProbTor"] = c.against(("network", k), "probtor"), c.against(("two", weaker), "probtor")
            out.setdefault(name, {})[when] = row
    return out


if __name__ == "__main__":
    r = tables(sys.argv[1])
    json.dump(r, open(f"{HERE}/probtor-readable.json", "w"), indent=1, default=proof.plain)
    print(json.dumps(r, default=proof.plain))
