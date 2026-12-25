"""One gauge's hourly levels in feet from CAMELSH's big file, by ranges: nothing else of its 4 GB is loaded. The closed years are cut off at once."""
import io, json, os, struct, sys, time, urllib.request, zlib
import numpy as np

sys.path.insert(0, os.environ["RC"] + "/pylib")
import h5py

URL = "https://zenodo.org/api/records/16729675/files/Hourly2.zip/content"
START, END = 333120, 368184  # hours since 1980 of 2018-01-01 and 2022-01-01


def part(a, n):
    for k in range(6):
        try:
            return urllib.request.urlopen(urllib.request.Request(URL, headers={"Range": f"bytes={a}-{a+n-1}"}), timeout=180).read()
        except Exception as e:
            print(e, file=sys.stderr, flush=True)
            time.sleep(10 * (k + 1))
    raise RuntimeError("not loaded")


def load(sid, where, begin, end):
    off, size, whole = where[f"Hourly2/{sid}_hourly.nc"]
    raw = part(off, size + 400)
    n, m = struct.unpack("<HH", raw[26:30])
    data = zlib.decompress(raw[30 + n + m : 30 + n + m + size], -15)
    assert len(data) == whole
    with h5py.File(io.BytesIO(data)) as f:
        assert f["water_level"].attrs["units"] in (b"m", "m") and f["time"][0] == 0
        return (f["water_level"][begin:end] / 0.3048).astype("f4")


if __name__ == "__main__":
    os.chdir(os.environ["RC"])
    assert np.datetime64("1980-01-01T00") + START == np.datetime64("2018-01-01T00") and np.datetime64("1980-01-01T00") + END == np.datetime64("2022-01-01T00")
    os.makedirs("open", exist_ok=True)
    where = json.load(open("zipdir.json"))
    ids = [s for s, v in json.load(open("stages.json")).items() if v and v["minor"] and v["minor"] > 0 and v["unit"] == "ft"]
    for i, s in enumerate(ids):
        if os.path.exists(f"open/{s}.npy"):
            continue
        # 200 hours before 2018 too, for the first crests.
        np.save(f"open/{s}.npy", load(s, where, START - 200, END))
        if i % 50 == 0:
            print(i, len(ids), flush=True)
    print("DONE", len(ids))
