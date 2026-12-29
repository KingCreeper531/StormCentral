# Both versions in one program, for the server of the live proof

**Not finished and not released** (2026-12-29). The rules are the keeper's: `LIVE-PROOF.md` and `LIVE-RUNNER.md` in `tools/tornado-proof` on the branch tornado-look-test. Nothing here may touch real weather before the keeper's registration.

## What comes
One archive, `tornado-<12 characters>.tar.gz`, with its SHA-256: the code, both versions' frozen files, the models, and three open days to replay. `pack.py` makes it; the same files give the same archive.

Needed beside it: Python 3.13, Node 22 (called `node`), and the packages of `tools/tornado-together/version-2/packages.txt`, torch without a graphics card.

## The commands
In `tornado/tools/tornado-live`, with `MALLOC_ARENA_MAX=1 OMP_NUM_THREADS=1`:

| | |
|---|---|
| Are all files the frozen ones? | `python proof.py check ../../setup` |
| The parts that need no weather | `python test_proof.py` (needs openssl) |
| Replay an open day | `python proof.py replay ../../setup 2023-03-31 <folder>` |
| and lay it beside the frozen version | `python compare_both.py <folder>/2023-03-31.rows.parquet ../../setup/frozen-rows.csv 2023-03-31` |
| The live program on an open day's clock, hours 8 to 14 after 12 UTC, at real speed | `python proof.py rehearse ../../setup 2023-03-31 <folder> 8 14` |
| The seven days of trial | `python proof.py trial ../../setup <folder> trial.json` |
| The counted run | `python proof.py run ../../setup <folder> registration.json` |

The open days are 2023-03-31 (very stormy), 2024-05-26 and 2025-04-17.

`trial.json` and `registration.json` come from the keeper. Without them, or before their first day, nothing is fetched:
```
{"kind": "trial" or "run", "version 1": "<SHA-256>", "version 2": "<SHA-256>", "first day": "2027-..", "last day": "2027-.."}
```
A trial ends by itself after its last day. A run doesn't: it goes on until it is stopped.

## What it writes into `<folder>`
| | |
|---|---|
| `health.json`, `heads.csv` | open to all, as `LIVE-RUNNER.md` says. For others to read them, the folder itself needs mode 0711 |
| `said/` | the answers. **Closed** |
| `state/` | what path 2 needs to go on after a restart: places of the day so far. **Closed**, may be deleted when the program is stopped; then a restart is a cold one |
| `stamps/` | the outside clock's answers |
| `trial-*.csv` | the trial: time, seconds, size, kind of trouble. No storm, place or chance. To be deleted before the first day, with `state/` |

Standard output says only started, stopped and waiting. Standard error is shut while it is live, because a library's message could name a radar.

## When something fails
- **A source is late or missing:** the program goes on with what it has, writes that down and never falls silent.
- **A shear grid is late:** path 2 waits up to six minutes, or until a newer grid of its kind is there. Then it uses what it has. The frozen version works from the archive and knows what still came, so on such hours the two differ.
- **Path 2's process ends or hangs:** it is started again and goes on from `state/`. Version 1 goes on meanwhile, at most four minutes late.
- **Everything hangs for ten minutes:** the program ends itself, and systemd starts it again.
- **After a restart:** the first file says "started" and how long the gap was. Nothing is made up for the gap.

## Still open
- **The time-stamping services.** Which ones allow a request every 20 minutes each, and whether the server reaches them, can't be found out from the machine this was built on: their hosts are closed there. Until two are named in `stamps.py`, there are no stamps.
- **Memory, delays and the restart** are being measured.
