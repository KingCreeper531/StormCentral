"""Counts the verdicts by outcome: python blind_count.py <blind-verdicts.txt> <key.json>"""
import collections
import json
import sys

V = {int(n): l[0] for l in open(sys.argv[1]) for n in l.split()[1:]}
key = json.load(open(sys.argv[2]))
assert sorted(V) == list(range(100))
for name, t in (("tornado", True), ("quiet", False)):
    print(name, dict(sorted(collections.Counter(V[i] for i in range(100) if key[i][2] is t).items())))
