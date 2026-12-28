# Which desktop shell takes Electron's place on Windows

Two shells are built as real apps and measured on the same computers: one in Rust (`shell/`, with wry and tao, the libraries under Tauri) and one in C++ (`shell-cpp/`, Win32 and the WebView2 SDK, no framework). Both open the same hosted page in WebView2. The Electron app 0.10.0 is measured beside them.

These rules were written before the C++ shell existed. Some of the Rust shell's and Electron's numbers (size, start, memory with Radar open, an hour out of sight) were known by then.

## 1. Out if not

1. With the window hidden for an hour, warnings keep coming: the page or the watcher in its place asks at least as often as the app does today, and a notification at the end is shown.
2. Saved places, settings, alert rules and the sign-in come over from a real 0.10.0. Where they can't, the app says so.
3. The map, 3D terrain and the loop look the same as in Electron.
4. Only the app's own page, in the main window's top frame, can use the bridge. Both pass the same tests (`shell/test/`).

## 2. Then, in this order

The earlier point decides; the next one only counts where there's no difference.

| | How it's measured | What counts as a difference |
|---|---|---|
| Memory | Private working set of all processes of the app together, web view included, after ten minutes: open on Radar, minimized, hidden in the tray | more than 10 % and more than 30 MB |
| Start | From the start of the program until the page has drawn something, the middle of five warm starts | more than 200 ms |
| Work in the tray | Processor time of all processes over ten minutes hidden | more than 5 seconds |
| Download | The installer | more than 5 MB |
| Our own code | Lines that have to be kept safe and up to date, how many of them can crash or corrupt memory, who keeps the rest up to date | judged by somebody who wrote neither |
| What's next | A native map surface under a transparent web view with shared input (WebView2's composition hosting); what the same choice means for the Mac and Linux | a clear no in one of them |

At equal results the one with less code of ours that can crash wins.

## 3. How

- Every number comes from GitHub's Windows runners, three runs each on machines of the same kind, with the middle one counted and all of them listed.
- Both are built for release, with the same switches for WebView2, and with no debugging port open while memory is measured.
- Those runners have no graphics card. Smoothness isn't decided there.
- Whoever wrote the shells doesn't judge the code. Somebody fresh reads both before the count.
