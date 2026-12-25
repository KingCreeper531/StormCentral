# Starting the hidden live run

Nothing starts without the owner's yes, and the keeper gives the first day. Until both are there, `loop.py live` refuses to run.

**The machine:** Linux with one free core, 2 GB of memory or more, 10 GB of disk, Python 3.11 or newer, Node 20 or newer, and a clock set by NTP. No open ports, no keys.

1. Put the program there: `git clone` of this branch into `/opt/stormcentral`; a user `tornado`; `/var/lib/tornado` belongs to it.
2. `python3 -m venv /opt/tornado/venv && /opt/tornado/venv/bin/pip install numpy pandas pyarrow lightgbm onnxruntime shapely orjson requests scikit-learn`, with exactly the versions of the replays. They are part of the version's SHA-256: numpy 2.5.3, pandas 3.0.5, pyarrow 27.0.0, lightgbm 4.7.0, onnxruntime 1.29.0, shapely 2.2.0, orjson 3.13.0, requests 2.34.2, scikit-learn 1.10.0; Python 3.13, Node 22.
3. `/opt/tornado/model/`: `first-final.txt` and `second-final.txt` from `../tornado-ai/both-places`, `decode.cjs` and `more.onnx` (its README says how they are made), and `both-places.json` as `config.json`. A file with another SHA-256 stops the program.
4. Try the machine on an old storm day first, at least the hours 8 to 14 of 2025-04-02:
   `python tools/tornado-live/loop.py as-if-live /opt/tornado/model/config.json 2025-04-02 <lists>/2025-04-02.parquet /tmp/try 8 14`
   (`python tools/tornado-look/v2/lists.py <lists> <file with the day>` fetches the lists.) At the end `/tmp/try/status.json` should say `rounds_behind` near 0. **On a small computer at home this is the trial day.**
5. `python tools/tornado-live/loop.py version /opt/tornado/model/config.json` prints the version. The keeper puts it into `registration.json` beside `config.json`: `{"version": "...", "first day": "2027-..-..", "last day": "2027-..-.."}`.
6. `cp tools/tornado-live/storm-watch.service /etc/systemd/system/ && systemctl enable --now storm-watch`

**What lies in `/var/lib/tornado`**
| | |
|---|---|
| `live/<version>/<day>/<time>.json.gz` | the book: a file for each calculation, chained; the proof |
| `marks/<version>/<day>.jsonl` | each mark when it was made, both levels |
| `marks/<version>/<day>.sha256` | written when the day (12 to 12 UTC) is over: **this may be published the same day.** The marks' SHA-256, and the number and SHA-256 of the book's last file. It says nothing about the marks |
| `status.json` | how it goes: behind or not, delays, memory, MB, errors. Nothing about marks |
| `state.pickle` | what it needs to go on after a restart; not part of the proof |

**Is it well?** `cat /var/lib/tornado/status.json`. If `at` is older than 3 minutes, it isn't running.

**A day's hash fits?** `sha256sum marks/<version>/<day>.jsonl` is `marks_sha256`; `python marks.py check /var/lib/tornado <SHA-256> <number>` checks the book.

## Still missing, needs the owner's account and yes
- the upload of every file into a locked bucket (its clock is the one that counts)
- the time stamps twice an hour, and the daily hash into the public branch
Until then the files' times are only this machine's word.
