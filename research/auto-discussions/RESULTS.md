# Results

The rules are in RULES.md. Choosing days: 2021 to 2024, scored on years the formula wasn't fitted on. Proof days: 2025 and
2026, scored once on 2026-12-24 with the version frozen in commit 4be28b2.

## Verdict against the rules

| | Asked | Proof days | |
|---|---|---|---|
| 1 | CSI better than the best simple opponent, 90 % interval above zero | 0.227 against 0.174, better by 0.043 to 0.062 | passed |
| 2 | At least half of the areas right | 70 % | passed |
| 3 | At least half of the reports found | 63 % | passed |
| 4 | At most one area every two quiet days | 1 in 58 days | passed |
| 5 | Stated chances within 10 points | any report, wind, one place: yes. Hail: said 71 %, was 56 %. Tornado: said 49 %, was 38 % | **not for hail and tornado** |

So the areas are good enough to show, and the chances of single kinds aren't: the app leaves those numbers out.
In small groups of cases a miss can be chance, and the rules had no minimum number, so it counts as a miss.

Not tested: hourly writing (the test wrote every three hours), whether balloons and station reports improve the chance,
the hours before the window (the first 45 minutes after writing), and days when the archive differs from what was live.

## Choosing days

```
366 days, 2926 writings, 44010 reports in windows, 1890 areas
csi                                0.221 (0.208 to 0.234)
found                              0.590 (0.559 to 0.621)
right                              0.695 (0.673 to 0.716)
nothing                            0.706 (0.690 to 0.722)
  updraft swaths                           ('uh', 1, 25)            CSI 0.165 found 0.38 right 0.52; ours better by 0.056 (0.049 to 0.063)
  updraft swaths, smoothed                 ('uh25_s4', 0, 0.12)     CSI 0.170 found 0.46 right 0.66; ours better by 0.051 (0.044 to 0.058)
  supercell parameter                      ('scp', 0, 6)            CSI 0.054 found 0.28 right 0.35; ours better by 0.167 (0.157 to 0.177)
  tornado parameter                        ('stp', 0, 0.5)          CSI 0.068 found 0.24 right 0.37; ours better by 0.153 (0.145 to 0.161)
  supercell parameter with a model storm   ('scp+storm', 0, 4)      CSI 0.113 found 0.36 right 0.42; ours better by 0.108 (0.100 to 0.116)
  tornado parameter with a model storm     ('stp+storm', 0, 0.25)   CSI 0.099 found 0.32 right 0.38; ours better by 0.122 (0.114 to 0.129)
  climatology                              ('clim', 0, 4)           CSI 0.042 found 0.18 right 0.44; ours better by 0.179 (0.165 to 0.192)
  spring   93 days: CSI 0.240 found 0.68 right 0.72; 0.83 areas a writing, 2.42 different ones a day, days with none 0.23
  summer   92 days: CSI 0.209 found 0.55 right 0.68; 1.40 areas a writing, 5.11 different ones a day, days with none 0.03
  autumn   92 days: CSI 0.194 found 0.46 right 0.68; 0.21 areas a writing, 0.74 different ones a day, days with none 0.57
  winter   89 days: CSI 0.252 found 0.64 right 0.68; 0.12 areas a writing, 0.28 different ones a day, days with none 0.74
  quiet days (135): 0.12 different areas a day, 0.023 a writing
  2021: CSI 0.205 found 0.53 right 0.68
  2022: CSI 0.216 found 0.59 right 0.70
  2023: CSI 0.227 found 0.61 right 0.71
  2024: CSI 0.233 found 0.62 right 0.68
  run 12 UTC: CSI 0.168 found 0.42 right 0.60;  run 15 UTC: CSI 0.212 found 0.51 right 0.69;  run 18 UTC: CSI 0.240 found 0.67 right 0.73;  run 21 UTC: CSI 0.240 found 0.67 right 0.75;  run  0 UTC: CSI 0.224 found 0.63 right 0.70;  run  3 UTC: CSI 0.201 found 0.55 right 0.67;  run  6 UTC: CSI 0.145 found 0.39 right 0.49;  run  9 UTC: CSI 0.133 found 0.30 right 0.52;
  discussions before a watch: 667/1142 covered (0.58); first area 1.4 h before it (middle half 0.4 to 2.7), later than it 0.17
  discussions in a watch: 824/909 covered (0.91); first area 3.8 h before it (middle half 3.0 to 4.6), later than it 0.03
  watches: 558/625 covered (0.89); first area 2.2 h before it (middle half 0.9 to 3.4), later than it 0.08
  stated chance, any: said 0.18 was 0.11 (n 44); said 0.30 was 0.33 (n 342); said 0.50 was 0.49 (n 280); said 0.71 was 0.69 (n 333); said 0.86 was 0.85 (n 279); said 0.96 was 0.97 (n 612); 
  stated chance, tornado: said 0.05 was 0.05 (n 1326); said 0.30 was 0.32 (n 241); said 0.49 was 0.47 (n 163); said 0.70 was 0.80 (n 108); said 0.84 was 0.79 (n 39); 
  stated chance, hail: said 0.07 was 0.08 (n 712); said 0.29 was 0.28 (n 309); said 0.50 was 0.48 (n 265); said 0.71 was 0.69 (n 280); said 0.85 was 0.88 (n 146); said 0.95 was 0.98 (n 178); 
  stated chance, wind: said 0.15 was 0.15 (n 163); said 0.30 was 0.32 (n 374); said 0.50 was 0.48 (n 337); said 0.71 was 0.70 (n 371); said 0.85 was 0.85 (n 243); said 0.95 was 0.96 (n 402); 
```

## Proof days

```
180 days, 1440 writings, 29109 reports in windows, 1045 areas
csi                                0.227 (0.210 to 0.243)
found                              0.628 (0.592 to 0.662)
right                              0.700 (0.675 to 0.724)
nothing                            0.706 (0.686 to 0.728)
  updraft swaths                           ('uh', 1, 25)            CSI 0.170 found 0.41 right 0.52; ours better by 0.057 (0.045 to 0.069)
  updraft swaths, smoothed                 ('uh25_s4', 0, 0.12)     CSI 0.174 found 0.49 right 0.65; ours better by 0.053 (0.043 to 0.062)
  supercell parameter                      ('scp', 0, 6)            CSI 0.057 found 0.26 right 0.37; ours better by 0.170 (0.155 to 0.185)
  tornado parameter                        ('stp', 0, 0.5)          CSI 0.071 found 0.23 right 0.39; ours better by 0.156 (0.141 to 0.170)
  supercell parameter with a model storm   ('scp+storm', 0, 4)      CSI 0.114 found 0.33 right 0.43; ours better by 0.112 (0.099 to 0.126)
  tornado parameter with a model storm     ('stp+storm', 0, 0.25)   CSI 0.110 found 0.32 right 0.39; ours better by 0.117 (0.104 to 0.130)
  climatology                              ('clim', 0, 4)           CSI 0.052 found 0.20 right 0.46; ours better by 0.175 (0.159 to 0.192)
  spring   46 days: CSI 0.244 found 0.71 right 0.72; 0.92 areas a writing, 2.50 different ones a day, days with none 0.17
  summer   46 days: CSI 0.219 found 0.62 right 0.70; 1.60 areas a writing, 5.61 different ones a day, days with none 0.04
  autumn   46 days: CSI 0.146 found 0.38 right 0.61; 0.23 areas a writing, 0.87 different ones a day, days with none 0.61
  winter   42 days: CSI 0.278 found 0.53 right 0.82; 0.10 areas a writing, 0.21 different ones a day, days with none 0.79
  quiet days (58): 0.02 different areas a day, 0.004 a writing
  2025: CSI 0.219 found 0.63 right 0.67
  2026: CSI 0.234 found 0.63 right 0.72
  run 12 UTC: CSI 0.154 found 0.31 right 0.68;  run 15 UTC: CSI 0.230 found 0.55 right 0.68;  run 18 UTC: CSI 0.255 found 0.72 right 0.74;  run 21 UTC: CSI 0.243 found 0.70 right 0.72;  run  0 UTC: CSI 0.207 found 0.64 right 0.72;  run  3 UTC: CSI 0.176 found 0.53 right 0.62;  run  6 UTC: CSI 0.163 found 0.58 right 0.56;  run  9 UTC: CSI 0.191 found 0.47 right 0.61;
  discussions before a watch: 397/672 covered (0.59); first area 1.5 h before it (middle half 0.5 to 3.0), later than it 0.16
  discussions in a watch: 485/510 covered (0.95); first area 3.7 h before it (middle half 2.8 to 4.6), later than it 0.01
  watches: 334/365 covered (0.92); first area 2.2 h before it (middle half 1.1 to 3.4), later than it 0.08
  stated chance, any: said 0.18 was 0.27 (n 15); said 0.30 was 0.35 (n 200); said 0.50 was 0.53 (n 156); said 0.70 was 0.68 (n 160); said 0.86 was 0.80 (n 152); said 0.96 was 0.96 (n 362); 
  stated chance, tornado: said 0.05 was 0.05 (n 707); said 0.29 was 0.25 (n 136); said 0.49 was 0.38 (n 80); said 0.70 was 0.73 (n 73); said 0.85 was 0.91 (n 32); said 0.93 was 0.94 (n 17); 
  stated chance, hail: said 0.07 was 0.06 (n 383); said 0.29 was 0.24 (n 166); said 0.50 was 0.43 (n 146); said 0.71 was 0.56 (n 143); said 0.86 was 0.80 (n 105); said 0.95 was 0.94 (n 102); 
  stated chance, wind: said 0.15 was 0.15 (n 72); said 0.29 was 0.35 (n 224); said 0.50 was 0.52 (n 166); said 0.71 was 0.66 (n 177); said 0.85 was 0.83 (n 143); said 0.96 was 0.95 (n 263); 

one place in an area (places.py):
275819 squares in areas; said 0.30, was 0.29
said 0.18 was 0.17 (n 68233); said 0.24 was 0.24 (n 99430); said 0.35 was 0.35 (n 52842); said 0.45 was 0.44 (n 30165); said 0.54 was 0.51 (n 15512); said 0.64 was 0.58 (n 7055); said 0.74 was 0.68 (n 2140); said 0.83 was 0.81 (n 442); 
```

**Added on 2026-12-24:** whether balloons and stations improve the chance has been tested since, on other days: `measured/RESULTS.md`. They don't, by the rules set for it.
