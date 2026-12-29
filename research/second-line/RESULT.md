Measured December 29, 2026 on GitHub's Ubuntu 24.04 (`run.sh`, 180 s each): two network namespaces, 55 ms each way, 500 Mbit/s,
loss in each direction, the SSH of `vps/line.sh`. Ten forecast questions a second (9 KB), and every five seconds 48 radar tiles at
once (4 to 44 KB, 1 MB together), a new burst only after the last one is done. How long the forecast's answer took while a burst
was under way, in ms, half of them / 95 of 100:

| Loss each way, congestion control | no tiles | tiles on the same line | tiles on a line of their own | a burst, same line | a burst, own line |
| --- | --- | --- | --- | --- | --- |
| 0, cubic | 198 / 240 | 181 / 241 | 202 / 242 | 320 / 455 | 895 / 897 |
| 0, bbr | 203 / 242 | 333 / 1736 | 205 / 248 | 535 / 2277 | 453 / 688 |
| 0.5 %, cubic | 198 / 242 | 1835 / 3943 | 200 / 267 | 3651 / 5891 | 3020 / 5340 |
| 0.5 %, bbr | 207 / 362 | 695 / 2476 | 210 / 461 | 894 / 3128 | 525 / 1230 |
| 2 %, cubic | 242 / 862 | 7668 / 28000 (given up) | 307 / 2135 | 13263 / 19270 | 8359 / 10351 |
| 2 %, bbr | 219 / 548 | 884 / 3144 | 223 / 460 | 1433 / 4170 | 887 / 5526 |

One run of each. The bursts are more than one viewer makes and there's no Cloudflare in it. The real line's loss isn't known.
