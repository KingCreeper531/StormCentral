# The closed days are open

A fresh reader (another session, which had seen none of the results being made) read the final rules at commit **9e9a6d16** and answered **OPEN** on December 24, 2026, 07:00 UTC. Nothing in the rules or scripts changed after that commit.

Asked for by the reader, done in this order:
1. This page is pushed before the first closed file is loaded.
2. The closed days' model air loaded before the locks existed is deleted and loaded afresh, because network failures weren't recorded then.
3. Every hour with an address in `network-failed.txt` is deleted and loaded again, and days with missing radar or lightning hours are loaded once more, before `real.py closed`.
4. One run; everything it prints is kept in `closed.txt`.
5. Told beside "60% had no partners": the dropped storms had more smoke and were smaller.

Repairs, if any, are written here before the next start:
- none: the run on December 24, 2026 (08:37 UTC) went through the first time. No network failures; 32 storm hours stayed missing after the second load.
