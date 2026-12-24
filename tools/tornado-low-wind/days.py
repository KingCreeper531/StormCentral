"""Which days may be used here. Everything that opens a day asks this first."""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
words = lambda f: set(open(os.path.join(HERE, "..", f)).read().split())
FREE = words("tornado-proof/free-days.txt") - words("tornado-proof/compare-days.txt") - words("tornado-early/closed-days.txt")

# On these the shared table's version 1 counts radar files as on time that really came 30 minutes to two hours late. Not counted until version 2.
NOT_YET = {"2024-07-01", "2025-06-06", "2025-06-09", "2025-06-25", "2025-06-27"}


def allowed(days):
    bad = [d for d in days if d not in FREE]
    if bad:
        raise SystemExit(f"not for us: {bad[:5]}")
    return list(days)
