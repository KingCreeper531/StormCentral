"""
Builds the server's archive from what is public. Needed: this one file, an empty folder, and the Python with version 2's packages (packages.txt).

  python get_archive.py <commit of tornado-together> <the archive's SHA-256> <out folder>
  python get_archive.py list                                                                    writes SOURCES, before a commit

SOURCES at that commit names every file with its SHA-256. The files come from raw.githubusercontent.com with the commit in the address, the models from a fixed commit of
tornado-tables, and the storm lists of the three open days from Iowa State, by the frozen lists.py. Every file is checked before it is used, and the archive at the end.
If anything differs, it ends with a sentence, and nothing is in the out folder.
"""
import gzip
import hashlib
import io
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time

RAW = "https://raw.githubusercontent.com/KingCreeper531/StormCentral"
TABLES = "ad2ceb6f381313264586d18b9e53ffbfebe09230"
LIVE, V2 = "tools/tornado-live", "tools/tornado-together/version-2"
OURS = {"config.json": f"{LIVE}/both-places.json", "first-final.txt": "tools/tornado-ai/both-places/first-final.txt", "second-final.txt": "tools/tornado-ai/both-places/second-final.txt"}
MODELS = ("storms/models/decode.cjs", "storms/models/more.onnx.gz", "version-2-models/models-4.tar.xz")
OPEN = [f"{LIVE}/open-days/{n}.gz" for n in ("frozen-rows-1.csv", "frozen-rows-2.csv", "late.csv")]
sha = lambda b: hashlib.sha256(b).hexdigest()


def stop(why):
    raise SystemExit(f"Stopped, nothing was put in place: {why}")


def fetch(commit, path):
    import requests

    for k in range(4):
        try:
            r = requests.get(f"{RAW}/{commit}/{path}", timeout=120)
            if r.status_code == 200:
                return r.content
            if r.status_code == 404:
                break
        except requests.RequestException:
            pass
        time.sleep(3 * (k + 1))
    stop(f"{path} can't be fetched.")


def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)


def make(commit, want, work):
    lines = [x.split(" ", 2) for x in fetch(commit, f"{LIVE}/SOURCES").decode().splitlines()]
    lists = {}
    for good, where, path in lines:
        if not re.fullmatch(r"[\w./-]+", path) or ".." in path or path.startswith("/"):
            stop("SOURCES names a path that can't be.")
        if where == "iowa":
            lists[path] = good
            continue
        data = fetch(commit if where == "here" else TABLES, path)
        if sha(data) != good:
            stop(f"{path} isn't the file that SOURCES names.")
        save(f"{work}/{path}", data)
    setup, models = f"{work}/setup", [f"{work}/{m}" for m in MODELS]
    for name, path in OURS.items():
        os.makedirs(setup, exist_ok=True)
        shutil.copy(f"{work}/{path}", f"{setup}/{name}")
    shutil.copy(models[0], f"{setup}/decode.cjs")
    with gzip.open(models[1]) as i:
        save(f"{setup}/more.onnx", i.read())
    with tarfile.open(models[2]) as t:
        for x in t.getmembers():
            if x.isfile():
                save(f"{setup}/early/{os.path.basename(x.name)}", t.extractfile(x).read())
    save(f"{work}/days.txt", "\n".join(d[:10] for d in lists).encode())
    if subprocess.run([sys.executable, "-W", "ignore", f"{work}/{V2}/path-1/tornado-look/v2/lists.py", f"{setup}/lists", f"{work}/days.txt"], stdout=subprocess.DEVNULL).returncode:
        stop("Iowa State's storm lists can't be fetched.")
    for name, good in lists.items():
        with open(f"{setup}/lists/{name}", "rb") as f:
            if sha(f.read()) != good:
                stop(f"the storm list {name} isn't the same. Iowa State's archive has changed, or pyarrow isn't the version of packages.txt.")
    if subprocess.run([sys.executable, "-W", "ignore", f"{work}/{LIVE}/pack.py", setup, *(f"{work}/{x}" for x in OPEN), f"{work}/done"], stdout=subprocess.DEVNULL).returncode:
        stop("pack.py failed.")
    name = next(x for x in os.listdir(f"{work}/done") if x.endswith(".tar.gz"))
    with open(f"{work}/done/{name}", "rb") as f:
        got = sha(f.read())
    if got != want:
        stop(f"the archive's SHA-256 is {got}, not the one asked for.")
    return f"{work}/done", name


def main():
    if sys.argv[1:] == ["list"]:
        return write_list()
    if len(sys.argv) != 4 or not re.fullmatch("[0-9a-f]{40}", sys.argv[1]) or not re.fullmatch("[0-9a-f]{64}", sys.argv[2]):
        raise SystemExit(__doc__)
    commit, want, out = sys.argv[1:]
    if os.path.exists(out) and os.listdir(out):
        stop("the out folder isn't empty.")
    with tempfile.TemporaryDirectory() as work:
        done, name = make(commit, want, work)
        os.makedirs(out, exist_ok=True)
        for x in ("SHA256", name):  # the archive last
            shutil.copy(f"{done}/{x}", f"{out}/{x}.part")
            os.replace(f"{out}/{x}.part", f"{out}/{x}")
    print(f"{out}/{name}: the right one, SHA-256 {want}")


def write_list():
    import glob

    import pack

    root, lines = os.path.abspath(f"{pack.TOOLS}/.."), []
    git = lambda *a: subprocess.run(["git", "-C", root, *a], check=True, stdout=subprocess.PIPE).stdout
    here = {f"tools/{os.path.relpath(f, pack.TOOLS)}" for t in pack.TAKE for f in glob.glob(f"{pack.TOOLS}/{t}", recursive=True) if os.path.isfile(f) and "__pycache__" not in f}
    for path in sorted(here | set(OURS.values()) | set(OPEN) | {f"{LIVE}/TORNET-LICENSE"}):
        with open(f"{root}/{path}", "rb") as f:
            lines.append(f"{sha(f.read())} here {path}")
    lines += [f"{sha(git('show', f'{TABLES}:{m}'))} tables {m}" for m in MODELS]
    with open(f"{pack.HERE}/SOURCES") as f:  # the storm lists' sums stay as they were first written down
        lines += [x for x in f.read().splitlines() if " iowa " in x]
    with open(f"{pack.HERE}/SOURCES", "w") as f:
        f.write("\n".join(lines) + "\n")
    print(len(lines), "files")


if __name__ == "__main__":
    main()
