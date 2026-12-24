"""Which days may be used here. Everything that opens a day asks this first."""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
words = lambda f: set(open(os.path.join(HERE, "..", f)).read().split())
FREE = words("tornado-proof/free-days.txt") - words("tornado-proof/compare-days.txt") - words("tornado-early/closed-days.txt")


def allowed(days):
    bad = [d for d in days if d not in FREE]
    if bad:
        raise SystemExit(f"not for us: {bad[:5]}")
    return list(days)
