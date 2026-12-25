"""Where raw data lives (outside the repository). HAIL_WORK: a folder with lots of space."""
import os

WORK = os.environ.get("HAIL_WORK", os.path.expanduser("~/hail-work"))
RAW = f"{WORK}/raw"
HERE = os.path.dirname(os.path.abspath(__file__))


def check(part):
    """The closed days stay shut until OPENED.md is there (who agreed, and when)."""
    if part != "open" and not os.path.exists(f"{HERE}/OPENED.md"):
        raise SystemExit("The closed days are shut: there's no OPENED.md.")
