# Both versions in one program, for the server of the live proof

**Not finished and not released** (2026-12-29). The rules are the keeper's: `LIVE-PROOF.md` and `LIVE-RUNNER.md` in `tools/tornado-proof` on the branch tornado-look-test. Nothing here may touch real weather before the keeper's registration.

## What comes
One archive, `tornado-<12 characters>.tar.gz`, with its SHA-256: the code, both versions' frozen files, the models, and three open days to replay. `pack.py` makes it; the same files give the same archive. It isn't in the repository: `get_archive.py` builds it on the server from what is public and checks every file (`ARCHIVE.md`): `python get_archive.py <commit> <SHA-256> <folder>`. Commit and SHA-256 come from the session that built it; the counted ones stand in the keeper's registration.

Needed beside it: Python 3.13, Node 22 (called `node`), and the packages of `tools/tornado-together/version-2/packages.txt`, torch without a graphics card.

## The commands
In `tornado/tools/tornado-live`, with `MALLOC_ARENA_MAX=1 OMP_NUM_THREADS=1`:

| | |
|---|---|
| Are all files the frozen ones? | `python proof.py check ../../setup` |
| The parts that need no weather | `python test_proof.py` (needs openssl) |
| Unknown radar messages are passed over | `python test_unknown.py ../../setup` |
| Replay an open day | `python proof.py replay ../../setup 2023-03-31 <folder>` |
| When all three are there: does version 1 pass? | `python passes.py 1 ../../setup/frozen-rows-1.csv - 2023-03-31=<folder>/2023-03-31.rows.parquet 2024-05-26=... 2025-04-17=...` |
| and version 2? | `python passes.py 2 ../../setup/frozen-rows-2.csv ../../setup/late.csv` and the same three days |
| Which marks differ | `python compare_both.py <folder>/2023-03-31.rows.parquet ../../setup/frozen-rows-2.csv 2023-03-31` |
| The live program on an open day's clock, hours 8 to 14 after 12 UTC, at real speed | `python proof.py rehearse ../../setup 2023-03-31 <folder> 8 14` |
| One single request to a time-stamping service, over a made-up text | `python stamps.py try freetsa <folder>` |
| The seven days of trial | `python proof.py trial ../../setup <folder> trial.json` |
| The counted run | `python proof.py run ../../setup <folder> registration.json` |

The open days are 2023-03-31 (very stormy), 2024-05-26 and 2025-04-17.

`trial.json` and `registration.json` come from the keeper. Without them, or before their first day, nothing is fetched:
```
{"kind": "trial" or "run", "version 1": "<SHA-256>", "version 2": "<SHA-256>", "first day": "2027-..", "last day": "2027-..", "stamps": ["freetsa", "sectigo"]}
```
A trial may leave `stamps` out, a run may not.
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

- **The radars send a message nobody knows yet** (from about February 15, 2027 the first ones get Build 25.0, with a new message once an hour): `unknown.py` takes it out before the frozen decoder sees it, and a live piece with nothing else in it is passed over at once. Tried with made-up messages (`test_unknown.py`): 140 kinds and places, the network's input was the same each time, all round the radar. Before that, a long message in front of rays or of the scan pattern in the same record cost those rays, or the whole scan; nothing stopped or hung. The three replays were made again with the repair (2026-12-29): all 27,047 rows are exactly the same as before it. Extracts of the format's draft (2620010, Build 25.0) found by a web search say it is type 30, in a record of its own behind the volume, once an hour; that place and type are among the 140. The document itself couldn't be opened, so this isn't checked in it, and the message's length isn't known.

## Still open
- **The time-stamping services,** chosen by the parent session from a web search, their pages not opened: freeTSA first (one request a second for each address is allowed), Sectigo as the second, *to be tried*: only if one single request from the server is answered and its page says nothing against it. DigiCert is left out; its stamps are for customers. Neither was asked from here, their hosts are closed on this machine.
- **If one refuses or is silent,** it is skipped and noted in `stamps/missed.csv`, and nobody is asked more often because of it. So with one service down there is a stamp every 20 minutes, and one alone is asked every 20 minutes too. The keeper's rule allows both: a stamp counts within 25 minutes.
- **The services' certificates** belong beside the registration, so that anybody can check the stamps years later. They can't be fetched on this machine either. Whoever makes the first request also takes the service's root certificate from its page, and its SHA-256 goes into the registration. Every answer itself holds the certificate that signed it, because the question asks for it. The check: `openssl ts -verify -data X.txt -in X.tsr -CAfile <root certificate>`.

## Measured so far (2026-12-29, on the machine this was built on)
- **Memory of everything together:** at most 2.05 GB over three whole open days, one of them very stormy. In the busiest four hours of 2025-04-02, the heaviest open day tried, at most 1.90 GB. The files in `/dev/shm` come on top, about 20 MB when looked at.
- **Six hours at real speed** (2023-03-31, hours 8 to 14, the live program on the open day's clock). It ran in two parts, because the machine was shut down after 3 h 34 min; the program hadn't failed and went on from that minute, with a gap of 65 s in its books. Whether it runs six hours in one piece is therefore for the server to show.
  - Every calculation was finished before the moment its rows count from: path 1's 28 s before, path 2's at least 4 s, in the middle 18. A calculation took 2.1 s at most. The longest time between two files was 135 s in version 2's book and 150 s in version 1's.
  - A storm file was read about 12 s after its upload, a radar product 25 s in the middle and 62 s in 90 of 100 cases, the catching up after the restart included.
  - Memory: at most 2,178 MB, in the second part; 1,992 MB in the first.
  - **At real speed fewer marks are the frozen version's than in the replays.** Strong marks with a partner within 10 km and 5 minutes: 67 of 72 live and 67 of 73 frozen, so 93 and 92 of 100; the replays had 98 and more over the three days. Path 2's own chances are the same within 0.001 in 99.8 of 100. The frozen version's path 1 calculates at the second a file is uploaded, the live one when it has read it, about 12 s later, and with the scans it has by then. Its chances then differ in both directions, in the middle by 0.002 where one is 0.02 or more, now and then by 0.2, and the join carries that into path 2's. The mean difference is close to nothing. The keeper's rule is for replays, which count from the upload.
  - **The 12 seconds explain it** (`from_reading.py`; the limit, 95 of 100 both ways, was written down before). A full-speed replay in which each storm file counts from the second the live run had read it: 71 of 72 strong marks have a partner, both ways. That replay beside the frozen version: 67 of 72 and 67 of 73, just as the live run. At the weaker level 80 of 84 and 81 of 85. So the program at real speed does what a replay does, only later. A second try, with scans 15 s earlier, gave the same rows and so shows nothing: in a replay a scan counts 30 s after its upload or later anyway. The rehearsal keeps that rule too; on real weather a scan counts from when it was read and calculated, now and then some seconds sooner.
  - **Right marks in these six hours** (82 tornadoes began; one count, asked for by the keeper, `right_live.py`; nothing was changed because of it):

    | | at real speed | frozen version |
    |---|---|---|
    | Version 2, strong | 48 right of 72 | 48 of 73 |
    | Version 2, weaker | 49 of 84 | 53 of 84 |
    | Version 1, strong | 40 of 65 | 41 of 62 |
    | Version 1, weaker | 46 of 84 | 47 of 82 |

    At the strong level the marks that differ look like scatter: of version 2's, 2 of the 5 that only the live run has were right and 3 of the 6 that only the frozen one has. At the weaker level version 2 had 4 fewer right ones live. It is one very stormy day that was used before, so it says nothing about how good the marks are, and a small loss can't be ruled out.
- **Restart:** with `state/` path 2's chances are the same to the last digit after a stop of 20 minutes. Without it, two hours are read back; then some chances were off in the first hour, at most by 0.26.
- **Both versions pass the keeper's rule** on the three open days. The replays that count are the ones on the server.
