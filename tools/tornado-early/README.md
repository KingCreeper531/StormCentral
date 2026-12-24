# Tornado early: reading days

An experiment, not a warning. What was tried and what came out is in `ROUNDS.md`. This page is only about reading days on another machine.

A day is one job of its own: NOAA's radar grids (MRMS) and hourly model (HRRR) in, one file out. Nothing else is needed, no key and no list of tornadoes. The truth is added where the days are taken in.

1. Python 3.13 with `numpy==2.5.3 pandas==3.0.5 pyarrow==27.0.0 numba==0.68.1 opencv-python-headless==5.1.0.95 eccodes==2.51.0 requests==2.34.2`. Other versions may work: step 3 tells.
2. Hosts: `noaa-mrms-pds.s3.amazonaws.com` and `noaa-hrrr-bdp-pds.s3.amazonaws.com`.
3. First one day that was read before (about 4 minutes alone), against the same day from the first machine, if it is at hand:

       echo 2022-09-01 > one.txt
       python day.py <folder> one.txt
       python day.py check <folder> 2022-09-01 <first machine's work folder>

   It has to say "the same" four times. Without the first machine's folder: 23,821 rows in `fields`, `table` and `env`, and 4,232 in `pictures`.
4. Then a list: `python day.py <folder> to-read/1.txt`. Four days at once on 4 cores and 15 GB of memory (`PROCESSES=2` for less). Started again, it goes on where it was.
5. Out comes `<folder>/<day>.tar`, about 34 MB a day (10 to 170): fields, pictures, table with places and times, surroundings.
6. Where the learning is done: `python take.py <folder of the .tar files> <work>`.

**Where the files go isn't settled.** They are too large for a branch, and sessions may not make releases.

## The lists

`to-read/first.txt`: 119 days another path has read, first of all, by the first machine. `to-read/1.txt` to `5.txt`: the other 944 free days, dealt in turn from the reading order with its fixed start number (`days-order.txt`), so none is in two lists. Days with four or more tornadoes come early in the order: all 150 that are left are within the first 45 of each list, mixed with quieter ones. Each list, and the first part of all five together, is a fair sample within both kinds; how many free days a day stands for is weighed when learning (`learn.py`, `weights`).

No closed day, compare day or day that isn't free is in a list, and `day.py` refuses them.
