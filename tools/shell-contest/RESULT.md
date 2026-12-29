# What came of it

Measured on 28 December 2026 by the rules in `RULES.md`. **The desktop app stays on Electron, and puts its page away in the tray.** Both shells stay on this branch as they were measured; neither is finished.

## Memory

Private working set of all processes together, in MB, on GitHub's Windows machines (windows-2022), ten minutes in each state. The middle of three rounds, all three in brackets.

| | Open on Radar | Minimized | In the tray |
|---|---|---|---|
| Electron 0.10.0 | 221 (217, 221, 223) | 217 (210, 217, 219) | 256 (247, 256, 257) |
| Electron, page put away | 231 (222, 231, 543) | 146 (145, 146, 164) | 36 (30, 36, 37) |
| Rust (`shell/`) | 299 (271, 299, 406) | 160 (158, 160, 161) | 6 (5, 6, 6) |
| C++ (`shell-cpp/`) | 291 (291, 291, 417) | 151 (147, 151, 163) | 6 (6, 6, 7) |

## The rest

| | Electron, page put away | Rust | C++ |
|---|---|---|---|
| Page drawn after the start, ms | 511 (477, 511, 550) | 463 (374, 463, 674) | 469 (456, 469, 554) |
| First window, ms | 500 | 112 | 177 |
| Processor in the tray, ten minutes | 1 s (1, 1, 5) | 0 s | 0 s |
| Installer | 195 MB (0.10.0) | 6.4 MB | 5.0 MB |

Electron 0.10.0 takes 54 s (37, 54, 63) of processor in ten minutes in the tray.

Rust and C++ are level by every number, so the code decided. Somebody who wrote neither read both and would rather keep the Rust one for years: 4,259 lines, 35 of them `unsafe`, against 5,132 lines and about 88 with raw memory. Against Electron with its page put away, both take about 60 to 70 MB more while the app is open, are level when minimized, and save the last 30 MB in the tray, on Windows only.

## Doubts

- In each round the app that was measured first took much more while open (406, 417 and 543 MB, and 1,100 to 1,300 s of processor instead of 39 to 83). Each was first once, so the middle value leaves it out. Nobody looked for the cause.
- Single runs of five minutes had given more for Electron 0.10.0: 328 open, 268 minimized, 286 in the tray.
- Electron 0.10.0 ran on machines of its own, the other three beside each other.
- These machines have no graphics card. Nobody measured on one that has, on Windows 10, or with several monitors.
- The Rust shell isn't for the Mac: Apple's web view stops asking for warnings when it's hidden.

## What passed

The tests in `shell/test/`, for both: the bridge only for the app's own page, taking over places, settings, alert rules and the sign-in from a real 0.10.0, a computer without WebView2, the Store's package, and an hour out of sight (longest pause between two questions 64 s).

## What would have to be cured first

In both:
1. An open question box holds back every warning.
2. A notification that Windows refuses counts as told.
3. Two copies run when one was started as administrator.
4. An app removed while an update waits is installed again.
5. The watcher can be ended between telling of a warning and noting it: it would be told twice.
6. Notification numbers begin anew when the page is loaded again.
7. The update's file isn't checked again right before it runs, nor the signature of Microsoft's WebView2 installer.
8. The faults that were cured in Electron's put-away page after these were built: they are the same watcher (`src/native/desktop/watch.ts`), but not the same shell around it.

Only in Rust: a damaged storage file of the old app ends the program while it takes over (`moving.rs`), and a browser process that died stays dead (`main.rs`). wry has no way to put a picture of our own under the page (WebView2's composition hosting).

Only in C++: its watcher never got the forecast (six runs of six), so no custom alert came with the page away.

Nothing warns yet of known holes in the libraries that either is built with.
