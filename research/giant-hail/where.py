"""Where raw data lives (outside the repository). HAIL_WORK: a folder with lots of space."""
import os

WORK = os.environ.get("HAIL_WORK", os.path.expanduser("~/hail-work"))
RAW = f"{WORK}/raw"
HERE = os.path.dirname(os.path.abspath(__file__))
