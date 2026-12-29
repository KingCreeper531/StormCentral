"""
Builds the setup folder from what is public, so that nobody has to be handed 45 MB: the models from a fixed commit of the branch tornado-tables, the storm lists of the three
open days from Iowa State, as the frozen lists.py asks for them. Every file is checked against SETUP-SHA256; a file that differs stops it.

  git fetch origin tornado-tables
  python setup_from_public.py <setup>
  python pack.py <setup> open-days/frozen-rows-1.csv.gz open-days/frozen-rows-2.csv.gz open-days/late.csv.gz <out folder>       gives the archive, byte for byte

Needs git, tar with xz, and pandas and pyarrow of the versions in SERVER.md (another pyarrow may write the lists' files differently; their check then stops it).
"""
import gzip
import hashlib
import io
import os
import subprocess
import sys
import tarfile

HERE = os.path.dirname(os.path.abspath(__file__))
TABLES = "ad2ceb6f381313264586d18b9e53ffbfebe09230"
OURS = {"config.json": "both-places.json", "first-final.txt": "../tornado-ai/both-places/first-final.txt", "second-final.txt": "../tornado-ai/both-places/second-final.txt"}
DAYS = ("2023-03-31", "2024-05-26", "2025-04-17")
MODELS = f"{HERE}/../tornado-together/version-2/path-1"


def show(path):
    return subprocess.run(["git", "-C", HERE, "show", f"{TABLES}:{path}"], check=True, stdout=subprocess.PIPE).stdout


def main():
    out = sys.argv[1]
    os.makedirs(f"{out}/early", exist_ok=True)
    os.makedirs(f"{out}/lists", exist_ok=True)

    def put(name, data):
        with open(f"{out}/{name}", "wb") as f:
            f.write(data)

    put("decode.cjs", show("storms/models/decode.cjs"))
    put("more.onnx", gzip.decompress(show("storms/models/more.onnx.gz")))
    with tarfile.open(fileobj=io.BytesIO(show("version-2-models/models-4.tar.xz"))) as t:
        for x in t.getmembers():
            if x.isfile():
                put("early/" + os.path.basename(x.name), t.extractfile(x).read())
    for name, path in OURS.items():
        with open(f"{HERE}/{path}", "rb") as f:
            put(name, f.read())
    with open(f"{out}/days.txt", "w") as f:
        f.write("\n".join(DAYS) + "\n")
    subprocess.run([sys.executable, "-W", "ignore", f"{MODELS}/tornado-look/v2/lists.py", f"{out}/lists", f"{out}/days.txt"], check=True)
    os.remove(f"{out}/days.txt")
    bad, n = [], 0
    with open(f"{HERE}/SETUP-SHA256") as f:
        for line in f:
            want, name = line.split()
            with open(f"{out}/{name}", "rb") as i:
                n += 1
                if hashlib.sha256(i.read()).hexdigest() != want:
                    bad.append(name)
    if bad:
        raise SystemExit("not the same: " + ", ".join(bad))
    print(n, "files, all the same as in the archive")


if __name__ == "__main__":
    main()
