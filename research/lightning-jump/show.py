"""Prints a result file in short lines. show.py FILE"""
import json
import sys


def f(x):
    if isinstance(x, dict) and "or" in x:
        return f"{x['or']:.2f} ({x['lo']:.2f} to {x['hi']:.2f}) p={x['p']:.3g} sets={x['sets']} rows={x['rows']} blocks={x['blocks']}"
    return [round(float(v), 3) for v in x] if isinstance(x, list) else x


def walk(d, p=""):
    for k, v in d.items():
        if isinstance(v, dict) and "or" not in v:
            print(p + k)
            walk(v, p + "  ")
        else:
            print(f"{p}{k}: {f(v)}")


walk(json.load(open(sys.argv[1])))
