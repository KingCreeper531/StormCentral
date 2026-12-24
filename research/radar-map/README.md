# Our own radar map against NOAA's: the test and its code

Everything here is test code and reports. Nothing in this folder runs in the app.

- [RESULT.md](RESULT.md): what held up in the final, separate check. Start here.
- [SCORECARD.md](SCORECARD.md): how a win is measured, and with which stations.
- [reach.md](reach.md): what is rain and what isn't, mountains, far places. Its last part lists the steps to build it.
- [fresh.md](fresh.md): moving scans to the present, borders between radars.
- [height.md](height.md): the 3D map: hail, storm tops, rain of a day.
- `models/`: the small decision model (`small22.json`), the forest (`F_ours.json`) and the days they were chosen on (`days.json`).
- `stick/` (the scorer), `reach/`, `fresh/`, `height/` and `proof/` (the separate check) hold the code. `$REPO` in it stands for this repository's folder.

Not here because of their size: the tables of what mountains hide and of places that always echo (52 MB; `reach/code/tables.py` makes them again), and the saved radar files (all public, from NOAA's archives on Amazon S3).
