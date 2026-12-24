# Height: notes of progress
- Dec 23, 6:35 PM Eastern: third start. Two starts before me (stopped by the usage limit) left the code, data and results below. I read them all first.
- Done before me: rain totals (practice + exam), live rain hour (practice + exam), rotation (practice + exam), Alaska/Hawaii/Puerto Rico/Guam (scored),
  busy hour played back in 1 km and 500 m, plain and Stormy (tmp/replay_*.log), hail practice (data/hail_practice.txt).
- Still open: hail exam, storm tops and strongest echo against the airport radars, hail size, one process with everything in it, height.md.
- Hail practice: nearest radar, only radars within 50 km of the box needed. It lost in one case (Billings, storm right over the radar). Filling the cone above the highest beam
  with 1 dB less per km (rule fill:1) fixed it: +4.9 (+2.0 to +7.0) against NOAA in 12 cases. FROZEN for the exam: {"join":"near","within":50,"fill":1}, 1 km ("fill1").
- Tops practice (14 moments, against airport radars): NOAA's MRMS top scatter 8.1 kft, NOAA's Level III top map (LVL3_HREET, same bucket) 4.9 to 5.1, ours 5.0 to 5.5.
- EXAM hail (12 cases, 256 reports): ours fill1 95.4 against 92.9, +2.6 (+0.6 to +3.6), WON. Small files alone lose there (-2.7, not sure). data/hail_exam.txt
- EXAM tops (14 moments): 3D map + small files (m100_360+wm200) scatter 5.72 kft against 6.11 (NOAA's best top map) and 8.68 (EchoTop_18), WON. data/tops_exam.txt
- EXAM strongest echo: LOST, scatter 7.51 dB against 6.73 (+0.78, sure). data/comp_exam.txt. Next: move every scan to one time with the storms' motion, then a NEW exam draw.
- Hail in plain words (exam): ours x 0.7 has 73% of the 1 inch reports inside its 1 inch area, NOAA 72%, and flags 0.30% of the box where NOAA flags 0.51%. Size in mm: neither map beats
  always saying 1 1/4 inch (error 12.6 mm; NOAA 16.9, x0.91 15.7; ours 24.2, x0.67 15.5).
- Running: code/cases2.py (new exam draw "exam2" for strongest echo with motion), fill1b (500 m hail practice). Then code/ts/server.ts = one process at the real pace of the busy hour:
  `node out/server.mjs a 11400 10` and `b`. Then exam2, height.md.
- 500 m hail on practice: 88.1 against 88.7 in 1 km (no gain). fast.ts now has fill (checked against cube.ts, same results).
- Live hour + airport stations' own reports (rain_hour.py, L=150 nug=1.5 a=.1 f=.8), EXAM: half and half + airports 0.772 mm, NOAA with gauges 1st 0.774 (level), NOAA with gauges 2nd 0.614 (LOST). NOAA's 1st
  comes 16 min after the hour, the 2nd 57 min, radar only 3 min (bucket, Dec 21, 2026). NOAA probably uses many of the same airport stations itself.
- exam2 list done (355 volumes, 3.5 GB): data/feed_tops2.json. Server test 1 km running (tmp/server_a.log).
- MEASURED one process 1 km at the real pace of the busy hour, 10 minutes (data/server_a_plain.json): 0.26 of one core, 555 MB at most, 2.2 GB in, a volume is in the joined tables 6 s (90% 16 s) after it was done, join up to 10 s
  of clock on the crowded test computer. Next: exam2 volumes (tmp/feed_tops2.log), then server.mjs b 13800 6.
- Airport radars: NOAA's strongest echo doesn't fit them better close by than far away (data/airport.txt, code/airport.py), so no sign it uses them.
- STRONGEST ECHO, practice: beam by beam (each radar's newest turn at every angle) and moved with the storms' motion to the minute shown (code/ts/beamcalc.ts, score2.py). At the same second (45 s after the airport radar began,
  the time its map fits best) ours 6.1 dB scatter, 64% of cores; NOAA's map in the store then 7.95 and 49%; NOAA's map moved the same way 6.7 and 58%; NOAA's best map, minutes later, 5.9 and 63.5%.
  Frozen, exam2 running (tmp/bmx.log), then `score2.py comp exam2 noaalive noaamv360 noaa6 p2lives p2live`. After that: server.mjs b 13800 6, height.md (draft with @@ marks is in place), clean up.
- EXAM2 strongest echo, live (18 new moments): ours 6.55 dB / 65.1% of cores against NOAA's map in the store that second 8.36 / 47.0%: WON (sure). Against NOAA's map moved the same way: closer link and more cores (sure), scatter -0.25 (not sure).
  Looking back (NOAA's map 5 min later fits best): ours alone 6.14 against 5.87, LOST (+0.28, +0.12 to +0.44), cores level; half and half with NOAA 5.76, -0.11 (-0.27 to -0.01).
- Moving all scans costs 53 ms a radar in 1 km, 141 ms in 500 m (data/move_cost.txt). Nearest radar costs the same as the mean (data/near_cost.txt). Pieces bucket: 62 pieces a volume (data/chunks.txt).
- 500 m server run finishing (tmp/server_b.log). Then fill the @@ marks in height.md, clean up, answer.
- Dec 24, 00:50 UTC: DONE. height.md written, radar volumes deleted, results and scripts kept (height/venv, 555 MB, can go). Exam uses in exam_log.txt.
