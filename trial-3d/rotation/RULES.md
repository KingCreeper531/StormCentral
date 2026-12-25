# Following a storm's rotation: the rules

Written and pushed on 2026-12-25, before any radar scan was read for it. A trial. Nothing here is live.

## What is asked
Can the rotating column in a storm be found, placed and followed from scan to scan, and how wide does the area ahead have to be?

## Days
- Only days of October 2020 to December 2022 that the tornado AI has already learned from (`measure/open-days.txt`, 609 days, 12 to 12 UTC).
- Left out: every sealed day, the builders' 120 closed days, the 200 compare days, version 1's proof days.
- The reader refuses a scan of any other day.

## Cases (`measure/cases.json`, drawn by `measure/cases.py` with a fixed seed)
- **Tornadoes: 100.** Path from NOAA's damage survey, 8 minutes or longer. Storm Events has to give the same start and end within 3 minutes. 25 each at 5 to 20, 20 to 40, 40 to 60 and 60 to 90 miles from the nearest radar. At most two of one day at one distance, five in all.
- **Rotating storms without a tornado: 100,** as many at each distance. Drawn from NOAA's list of rotation found by the radars' own computers, rank 5 or more. No official tornado within 40 km from an hour before to an hour and a half after. Half on the days of the tornadoes, half on others; half inside a Tornado Warning as far as there are enough.
- **Two parts, by day:** four days of ten to choose settings (40 and 40 cases), six to count (60 and 60). No day is in both.
- Scans: the nearest radar only. From 20 minutes before a tornado to 10 after, at most 80 minutes; 20 minutes before to 35 after a listed rotation. A case without scans in the archive is left out and named.

## The truth and its limits
- The tornado moves evenly along the surveyed line between the times that are given (start, end, county lines). Real ones speed up and slow down, and the times are rounded to a minute. At 40 mph a minute is two thirds of a mile. **So a part of every error here is the survey's.**
- Storms without a tornado have no true path. For them only "found", "lost", "jumped" and the column's own later place are counted.

## What is followed
- **A rotation** in one tilt: a peak of cyclonic shear in the unfolded wind, in echo of 20 dBZ or more, 5 km or more from the radar. Its place is the middle of the shear around the peak. Its strength is half the difference between the fastest winds on both sides.
- **A column:** a rotation in the lowest tilt with one above it in the next tilt, and so on up, each moved to the same minute with the storm's motion.
- **A track:** columns joined from one lowest tilt to the next, each looked for where the last one should be by then.
- Clockwise rotation isn't followed. It is rare, and said on the page.

## What is counted, once, on the counting part
Every case weighs the same, however long it lasted. Ranges are 95%, days drawn again 2,000 times.

1. **Found.** At each lowest scan during the tornado: is any shown column within 5 miles of the surveyed place?
2. **Followed.** Following begins at the first lowest scan during the tornado with a column within 10 km of it: the nearest one. From then on the track goes by itself.
   - **Place:** the distance from the followed column to the surveyed place at the minute the beam was there. Middle, 90 of 100, share within 1, 2 and 3 miles, at each distance from the radar.
   - **Lost:** the track ends while the tornado is still there. Following then begins again by the same rule. Counted as tornadoes that lost it at least once and as losses an hour.
   - **Jumped:** the followed column is more than 5 km from the tornado while another shown one is at least 3 km nearer, after it had been within 5 km.
   - Without a tornado: lost within 30 minutes; jumped when one step takes it more than 4 km from where the storm's motion would have carried it.
3. **Ahead.** From each scan where the tornado is followed, the place 5, 10 and 15 minutes later against the survey, if the tornado is still there then.
   - **Against it:** the same column simply moved on with the storm's motion, measured from the echo (`motionFromEcho`). The same moments, side by side.
   - Without a tornado: against the column's own later place, given apart.
4. **The area ahead.** A circle around each place ahead, and everything between them and the column.
   - The radius for each time is the 90% mark of the errors on the choosing part, with the small-sample correction, for near (under 40 miles) and far apart.
   - The page counts its 5, 10 and 15 minutes from now, not from the scan. So radii are also taken at 0 and 20 minutes after a scan, with straight lines between them, and a scan that is 4 minutes old uses the ones of 9, 14 and 19 minutes.
   - Counted: how often the tornado was inside at that minute. **The page uses the larger radius of the two parts,** so it is never narrower than anything measured.
5. **The debris sign.** In the lowest tilt, within 3 km of the column: joined gates with low correlation and high reflectivity, with strong rotation in the same scan.
   - Limits come from a short list: correlation under 0.80 or 0.85, reflectivity from 30, 35 or 40 dBZ, rotation from 15 or 20 m/s, area from 0.5, 1 or 2 square km. Picked on the choosing part: the most tornadoes found among those with no false one; if all have false ones, the fewest false.
   - **Right:** an official tornado (Storm Events, with or without a survey line) within 5 miles, on the ground or gone for at most 15 minutes. **False:** none. Both are given with their ranges.
6. **Age.** For each moment of a case: how long ago the beam passed the column in the newest lowest scan that would have been there. Delays are the ones the tornado AI's keeper measured (4 seconds in the middle, 13 at the 90% mark), plus 10 seconds to work it out.

## Which settings are chosen, and how
On the choosing part only:
- Least strength of a shown column (10, 12.5 or 15 m/s), how far from its expected place it is looked for (3, 4, 5 or 6 km), how many missed scans end a track (1, 2 or 3): the most scans with the followed column within 5 km of the tornado. Within 2 of 100 of the best, the strongest limit, then the smallest distance.
- Motion of the place ahead: a share of 0, ¼, ½, ¾ or 1 of the track's own motion over its last 10, 15 or 20 minutes, the rest the storm's: the smallest middle error at 5, 10 and 15 minutes together. Within 3 of 100 of the best, the smallest share.
- Whatever else is tried there is written into RESULT.md. **The counting part is opened once, after the settings are pushed.** A mistake in the code found afterwards is named, with both numbers.

## What the picture may say (`src/lib/pro/rotation/words.ts`, with tests)
- **"Rotation". Never "tornado",** except in two cases, and then it says which:
  1. **The National Weather Service's warning** that holds this place now says observed or radar confirmed. "Possible" or "radar indicated" isn't enough.
  2. **The debris sign** by the rule above, in the newest scan. It says that a tornado has likely done damage, not that it is still there.
- **Measured and worked out are told apart.** Between scans the place is worked out: dashed, and in words.
- **Age is always there.** After 6 minutes without a new look it is called old. After 15 nothing is drawn as the present.
- **No data, no scan, no rotation found: each says so,** and that it doesn't mean nothing is there.
- **Nobody may read "it will miss me".** The area is called where this rotation can go. Outside it, the text says that this isn't a safe place, that the area misses about one in ten, and that other storms can form.
- **Inside a Tornado Warning the first line is to take shelter now,** whatever the picture shows.
- Most rotating storms never make a tornado, and some tornadoes come without strong rotation on radar. The page says both.

## The width of the beam
Worked out for a beam of 0.95 degrees at the lowest usual tilt of 0.5 degrees, with the usual bending in air (`beam.ts`), and shown for 20, 40, 60 and 80 miles. Lower than the beam's edge nothing is seen.

## Changed after a first look at the choosing part, before the counting part was read (2026-12-25)
1. **Settings are chosen by the first track alone.** After a loss, following began again at the column nearest to the tornado. A live run can't know which one that is, and the choice of settings gained by it. So now a scan after a loss counts as not held. Both numbers are given.
2. **A check against chance.** With weak limits there are many columns in a line of storms, and one is easily near the tornado by luck. So "found" is also counted for eight places 25 km beside the tornado.
3. **The debris sign gets a distance limit,** picked with its other limits: 40, 60 or 90 miles from the radar. The false ones came mostly from far away, where the beam is wide and high.
