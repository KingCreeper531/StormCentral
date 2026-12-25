"""python hashes.py write | check: SHA-256 of everything the frozen version and its count run → frozen.json"""
import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.realpath(os.path.join(HERE, "../.."))
OWN = ["learned-from.txt", "model.txt", "curves.json", "level.json", "freeze.py", "score.py", "fixed.py", "RULE.md", "packages.txt"]


def files():
    sys.path.insert(0, os.path.join(HERE, ".."))
    import learn, look, gain, satellite  # noqa: E401, F401  what they load is what counts
    used = {os.path.realpath(m.__file__) for m in list(sys.modules.values()) if getattr(m, "__file__", None)}
    used = {os.path.relpath(f, TOOLS) for f in used if f.startswith(TOOLS + "/")}
    return sorted(used - {"storm-lightning/final/hashes.py"} | {f"storm-lightning/final/{f}" for f in OWN} | {f"storm-lightning/{f}" for f in ("check-days.txt", "learn-days.txt", "judge.py")})


sha = lambda f: hashlib.sha256(open(f"{TOOLS}/{f}", "rb").read()).hexdigest()
if sys.argv[1] == "write":
    json.dump({f: sha(f) for f in files()}, open(f"{HERE}/frozen.json", "w"), indent=1)
    print(len(files()), "files")
else:
    bad = [f for f, h in json.load(open(f"{HERE}/frozen.json")).items() if not os.path.exists(f"{TOOLS}/{f}") or sha(f) != h]
    print("unchanged" if not bad else f"changed: {bad}")
