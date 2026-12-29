Test tools, not part of the app. Paths are fixed: put `desktop` at /tmp/bench/aw, `page` at /tmp/bench/ll.

- desktop: the desktop app put away and opened again on Linux (Xvfb, D-Bus, openbox), against a made-up weather service. `bash run.sh c.mjs click`. a, h and k only alone (one port). f: warnings issued during 33 rounds, count with cnt.py. bw: a page that isn't ours after the computer moved (needs a copy of `desktop` whose where.mjs reads WHERE_FILE).
- desktop/installer-in-wine.sh: the Windows installer in Wine, six cases. Wine's powershell.exe has to be replaced by the one made from ps.nsi. TMPDIR and XDG_RUNTIME_DIR must be unset.
- page: what each page loads first (ll.ts, why.ts, run from the repository's root), and slow lines measured (cmp.cjs, net.cjs; its recordings aren't here).
