# Does a storm come to me? Rules, written before any count (2026-12-24)
Data: IEM archive of NEXRAD storm cells (nexrad_storm_attrs.py), all US radars, 12 UTC to 12 UTC.
Find days: 2022-03-30 2022-06-13 2022-07-23 2023-03-31 2023-06-15 2023-07-29 2024-04-26 2024-05-06 2024-07-15 2024-08-05 2024-12-28 2025-03-15
Proof days (once, after the words are fixed): 2025-04-02 2025-05-16 2025-06-20 2025-07-08 2025-08-09 2025-09-22 2026-04-17 2026-05-18 2026-06-10 2026-07-14 2026-08-20 2026-10-15 (2026 by the calendar, not looked at)
Claim: at scan time + 5 min, for a made-up place 5 to 60 mi from where the cell should be then, any direction, from the cell's own motion.
Truth 1: did the SAME cell (radar + id, no gap over 20 min) come within 10 mi (16.1 km) of the place in the next 60 min. Tracks that end sooner count as far as they go; also given for tracks followed 45+ min.
Truth 2: did ANY cell of 50+ dBZ of any radar come within 10 mi in that hour (new storms form).
Goal: "moving away" wrong in at most 1 of 20 by truth 1, overall and on every group of days big enough (summer/spring). If not: milder words.

## The words, fixed after the find days (before the proof days were fetched)
Position moved on to now; "ahead" = the closest point still lies in front; miss = distance of its straight path from the place.
1 toward: ahead, miss <= 10 km, there within 60 min (exactly when the card gives its minutes) -> "Coming toward you"
2 unknown: no motion, or under 1 kt with none -> "Not known yet which way it moves"
3 slow: under 10 kt and not 1 -> "Moving slowly: where it goes isn't certain"
4 near: closest point behind, now within 15 mi -> "Near you now, moving away"
5 away: closest point behind, farther than 15 mi -> "Moving away from you"
6 toward-late: ahead, miss <= 10 km, over 60 min -> "Moving toward you, more than an hour away"
7 pass: ahead, miss > 10 km, within 60 min -> "Passes about 12 mi south of you"
8 pass-late: the same, over 60 min -> "Passes south of you, in more than an hour"
Goals on the proof days, tracks followed 45+ min: away came within 10 mi <= 5% on every day; toward came >= 75%; pass (followed past the closest point): miss within 5 mi >= 80%, side right >= 95%.

## The listed time taken 2 minutes later (2026-12-24, before these days were fetched)
New days: 2022-05-04 2022-08-03 2023-05-12 2023-08-07 2024-03-14 2024-05-21 2024-06-25 2025-04-29 2025-06-08 2026-03-15 2026-05-05 2026-07-28
A. Where the same radar's lowest scan shows the core, against where the app would put it, up to 30 minutes after the listed time (lag.py; the busiest 2 radars of each day): with the 2 minutes the error in the middle should be nearer 0 at every lead.
B. The first line's words, on a real clock (a listed place holds 2 minutes after its time): the same goals as before, old and new way side by side.
