"""
python polite.py <program> [its arguments]: runs a program of the tested code unchanged, but with at most 4 downloads at a time from Amazon's
open data, all its processes together (the rule of research/RULES.md).
"""
import multiprocessing
import os
import runpy
import sys

import level2

LIMIT = 4
_gate, _get = multiprocessing.get_context("fork").BoundedSemaphore(LIMIT), level2.get


def get(*a, **k):
    with _gate:
        return _get(*a, **k)


level2.get = get
# The processes have to be copies of this one, so that they share the gate.
multiprocessing.set_start_method("fork", force=True)
sys.argv = sys.argv[1:]
sys.path.insert(0, os.path.dirname(os.path.abspath(sys.argv[0])))
runpy.run_path(sys.argv[0], run_name="__main__")
