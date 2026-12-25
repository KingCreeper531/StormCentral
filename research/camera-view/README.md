# Storms in the camera: can it be honest?

The idea: hold the phone up, and the real storm stands on the camera picture where it really is. Tried in December 2026 on
the page `/camera-trial` (linked from nowhere). `errors.py` makes the numbers.

**Short answer: not as a mark on the storm. A phone's compass is too poor for it.** With the compass most phones have, the
honest mark is wider than the picture. What stays is "look southwest", and that needs no camera.

## How far beside the storm

Degrees between the mark and the storm: half of the time within the first number, 9 times in 10 within the second. The scan
is 10 minutes old and the storm is moved on by its motion. "Hits" is how often the mark lies on the storm's rain (6 miles wide).

| Storm at | Looks this wide | Perfect compass | Good compass, 5° off | Usual compass, 15° off | Bad compass, 30° off |
|---|---|---|---|---|---|
| 5 mi | 64° | 14° / 44°, hits 81 % | 15° / 45°, 80 % | 20° / 54°, 70 % | 31° / 76°, 52 % |
| 10 mi | 35° | 7° / 21°, 85 % | 9° / 23°, 80 % | 15° / 38°, 56 % | 27° / 66°, 34 % |
| 15 mi | 23° | 5° / 14°, 86 % | 7° / 17°, 75 % | 14° / 34°, 43 % | 26° / 63°, 24 % |
| 20 mi | 18° | 4° / 10°, 86 % | 6° / 15°, 69 % | 13° / 33°, 34 % | 26° / 63°, 18 % |
| 30 mi | 12° | 2° / 7°, 86 % | 5° / 12°, 57 % | 13° / 32°, 24 % | 26° / 62°, 12 % |
| 60 mi | 6° | 1° / 3°, 86 % | 5° / 11°, 35 % | 13° / 31°, 12 % | 25° / 62°, 6 % |

- **Near, the storm's place is the trouble; far, the compass.** Only a compass within about 5° hits more often than it misses,
  and then from 10 to 30 miles. Nearer than 10 miles nobody should stand there and look.
- **The wrong storm.** On these days the next storm stood 13° to 23° away (half of them). With the usual compass the mark was nearest to
  its own storm only 36 to 46 times in 100, with a good one about 62, with a perfect one 70 to 84. (Some of these neighbors are parts of one storm.)
- **The scan's age.** The list is 8 minutes old at the middle, 13 for 1 in 10 (330 storms, one look). After 10 minutes a storm
  moved on by its motion was within 3.5 km half of the time and 8 km 9 times in 10; left where it was, 10 and 17 km. So it has to be moved on.
- **Magnetic north** is up to 16° beside true north in the lower 48 states. Phones' compasses give magnetic north to a page, so it's corrected with
  NOAA's World Magnetic Model 2025 (`src/lib/sky/magnetic.ts`, agrees with NOAA's own test values). Forgotten, it would be the largest error of all in Seattle or Maine.
- **Height** is the easy part. A top at 45,000 feet stands 40° up at 10 miles, 30° at 15, 16° at 30 and 8° at 60. Earth's curve takes
  0.1° to 0.4°, and bent light gives back a seventh of that. Two radars gave tops for the same storm 3,000 feet apart (half of the time) and 10,000 for 1 in 10, which is 2° to 6° at 15 miles.
  Phones measure tilt to about 2°.
- **The phone's own place** doesn't matter: 100 m is 0.2° at 15 miles.
- Trees and houses hide the lowest 5° to 10°, and haze often hides everything beyond 20 to 40 miles. Not counted.

Measured on five storm days and six radars (May 17, 2019; July 1, 2023; May 6 and 21, 2024; March 15, 2025), 15,000 pairs of scans.
Days with fast, long-lived storms: slow ones that form anew will do worse in place and better in motion.

### How wrong phone compasses are

I could only read what the search shows of these studies, not the studies: their sites are refused from here.

- iPhone 4, 4S and Galaxy Nexus, carried while walking: 10° to 30° on average (Blum and others, McGill, 2012).
- Apple devices as geologists' compasses: within 5° in some tests, a range of over 30° in others (paper 224959387 at core.ac.uk).
- Up to 90° in some cases (Novakova and Pavlis 2017), and over 30° (ISPRS Annals V-1-2020, 181).
- Tilt: up to 2.1° forward and 6.6° sideways on average, by phone (PMC7880912).

Nothing found measures a phone of the last few years, so 15° is my middle of old figures. **A Pixel 9 may well be better, and that would change the
answer.** Cars, fences, reinforced concrete and magnetic cases spoil any compass.

## What phones allow a page

| | Chrome on Android | Safari on iPhones | Our Android app |
|---|---|---|---|
| Camera | asks, https only | asks, https only | needs `CAMERA` in the manifest, so a new app; Capacitor then asks |
| Compass | `deviceorientationabsolute`, magnetic north | `webkitCompassHeading`, magnetic north (Apple's page) | as Chrome |
| Question for the sensors | none, unless blocked (newer ones have the same function) | yes, on a tap | none |
| **How sure the compass is** | **says nothing** | `webkitCompassAccuracy` in degrees, or "not calibrated" | a page: nothing; Android itself knows, so it needs own code in the app |
| The camera's angle | not told | not told | Android knows |

- Our site forbids the camera everywhere (`Permissions-Policy`). The branch allows it for this one page.
- Because Chrome doesn't say how good the compass is, the page compares it with the gyroscope while the phone turns. That finds metal nearby, but not
  an error that is the same all around. So "the compass isn't sure" can stay unsaid when it should be said.
- The sun corrects it: put the cross on the sun, and the page knows where that is. But under a storm's cloud there often is no sun.

Tried in Chromium 159 with its made-up camera and made-up sensors, and by calculation. Not tried: any real phone, Safari, the Android app.

## The trial page

![The compass 15 degrees wrong; corrected by the sun; 30 degrees wrong](three-compasses.jpg)

A drawing with the storm of May 17, 2019 near Culbertson, Nebraska, standing where the next scan saw it; the mark only knows the scan before.
Left: compass 15° wrong, unknown to the page, so the mark is 64° wide. Middle: corrected by the sun, 26° wide. Right: a compass that isn't sure marks nothing.

![Chromium's made-up camera with a made-up storm; and a storm too near](live-and-stopped.jpg)

- The mark is a stretch of sky, never a point: 9 times in 10 the storm's middle should be in it.
- **It doesn't start** under any warning to act on right away, with a storm within 10 miles now, at its last scan or 10 minutes from now, or when the
  warnings or storms can't be checked. The camera isn't even asked for. It checks again each minute and turns itself off.
- The picture only goes to the screen. Nothing is stored or sent. The place goes to the weather service, rounded, as everywhere in the app.

## Verdict

**Not worth building as it was meant.** The storms it would be for are the ones people should be inside for; what's left is 10 to 30 miles, and there
the usual compass misses the storm more often than it hits it. A mark that looks exact would be a lie, and the honest one fills the screen.

**Worth having instead**, with what the app already knows and no camera: a line on a storm's card such as "Look southwest, about two fists above the
horizon" (a fist at arm's length is about 10°). It is as exact as a phone's compass, and can't point at the wrong cloud.

**What could change this:** a phone whose compass is within 5° every time, also at a window and near a car. The page tells how wrong it is
when the cross is on the sun, and starts without a storm for that. One result over 10°, and the answer stays no. Only a real phone can also show
whether the horizon line stays on the horizon and how good the guess of the camera's angle (66°) is.

## Making the numbers again

    B="https://mesonet.agron.iastate.edu/cgi-bin/request/gis/nexrad_storm_attrs.py?fmt=csv"
    curl -o storms/gld19.csv "$B&sts=2019-05-17T20:00Z&ets=2019-05-18T03:00Z&radar=GLD"   # and UEX as uex19.csv
    # TLX 2024-05-06T20:00Z to 05-07T06:00Z, DMX 2024-05-21T17:00Z to 05-22T02:00Z,
    # BMX 2025-03-15T17:00Z to 03-16T05:00Z, FFC 2023-07-01T12:00Z to 07-02T04:00Z
    python3 research/camera-view/errors.py storms
