# Lightning in the next 30 minutes: tries to prove it wrong

Fresh reading of `tools/storm-lightning` (branch storm-ai-hail-wind, frozen at cc65b4df), before its 60 check days were opened. Only open days were used: 50 of the 150 (`sample.txt`), their tables made again from NOAA's archives with the author's `look.py`. First strokes seen, of 100, 99% ranges; days count equally here. On these days NOAA's MRMS chance (50% within 10 km) sees 20.4 [18.9 to 21.8].

| Test | Seen | More than the MRMS chance |
|---|---|---|
| The same recipe, learned again | 46.3 | +25.9 [22.9 to 29.0] |
| Nothing learned within 14 days instead of 3 | 46.1 | +25.8 [22.8 to 28.9] |
| The same ground for each day | 45.7 | +25.4 [23.7 to 27.2] |
| **The same ground at each moment** | 44.7 | +24.3 [22.7 to 26.0] |
| Learned on another day's answers | 13.3 | -7.0 [-10.1 to -3.7] |
| Right model, another day's answers | 2.3 | -0.1 [-0.5 to 0.4] |
| The frozen model, 17 days at least 3 days from its learning days | 47.0 | +25.2 [20.3 to 29.2] |
| **The MRMS chance only moved along with the storm, nothing learned** | 34.1 | +13.8 [11.0 to 16.6] |

- **Nothing from after "now"** was found: on 3 open days the store was asked again for the upload time of each file read (`audit.py`, 2,588 files). All were there 30 seconds or more before the moment.
- **About half of the gain** is the MRMS chance put where the storm will be: its highest within 10 km of where the air was 0, 10, 20 and 30 minutes upstream. The model is ahead of that by 12.1 [10.7 to 13.6].
- Said and came by the frozen model on the 21 days next to none of its learning days: 55 > 51, 65 > 60, 75 > 71, 85 > 82. It says too much in the middle.

Run: `PEOPLE=<census tracts> python prove.py <tools> <tables>`, the same for `frozen.py` and `diff.py`; `audit.py <tools> <day>`.
