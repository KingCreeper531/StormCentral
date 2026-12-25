# Lightning in the next 30 and 60 minutes: the plan and the gate

An experiment, like `../storm-hail-wind`. Written 2026-12-24 23:40 UTC, before anything was measured. Seen before this: the file lists, and one free day (2024-05-09, two grids of each kind) to learn how they are packed; on it 1.5 of 100 cells with 80% and more were struck within 30 minutes, which is where the 10 km below come from.

## The data, in NOAA's public archive (noaa-mrms-pds)
| What | Since | Every | There after (middle, 90%) | What it says |
|---|---|---|---|---|
| LightningProbabilityNext30minGrid, ...Next60minGrid | 2022-07-21 | 2 minutes | 170, 183 s | A whole number, 1 to 95 (%), on cells of 0.01°; nothing outside storms. By its makers: a random forest on storms followed by radar, for **cloud-to-ground** lightning of that storm |
| NLDN_CG 1, 5, 15 and 30 minutes | 2020-10-14 | 1 minute | 127, 135 s | Cloud-to-ground strokes of the ground network, per km²: times the cell's size it is a whole number of strokes. The stamp is the **end** of its window (checked: six 5-minute grids make one 30-minute grid, 3 of 100 strokes apart) |
| GLM, the satellite (noaa-goes16, since 2025-04-07 goes19) | 2020 at least | 20 s | about 30 s (log of the tornado path) | Every flash seen from above, also those inside the clouds |

Not found in a public archive: LightningCast, the newer chance from satellite pictures. It is said to be good for storms that haven't had lightning yet. **So "better than MRMS's chance" would not mean better than the best NOAA has.** vlab.noaa.gov, where NOAA describes the grids, is refused by this machine's network.

## What "lightning struck here" means
- **Struck here:** at least one cloud-to-ground stroke within 10 km of the place. That is the distance at which people are told to go inside, and NOAA's number is for a storm, not for a cell.
- **Not the satellite.** It sees flashes from above and doesn't say whether they reached the ground; its picture points are kilometres wide. It is an input, and a second count ("any lightning within 10 km") to see how much the two differ.
- **No witness is needed,** by day or night. The ground network misses some strokes; that hits everybody alike.
- **"Now"** is 5 minutes after the stamp of the grid, because it takes 3 minutes to arrive and must be read. The next 30 minutes are minute 5 to 35, the next 60 minute 5 to 65.
- **Late grids** (changed before anything was counted, after the first files were read): some days NOAA's grids come 5 to 45 minutes late (2024-07-01: 20 minutes in the middle). So at "now" the newest grid counts that had really come, up to 15 minutes old; if there is none, NOAA says nothing.
- **Places:** every 0.1° in the 48 states and up to the coast.
- **First stroke:** struck here in the next 30 minutes, and no stroke within 10 km in the 30 minutes before. That is what a person needs; when it already thunders, everybody knows.

## The gate: what is measured before any model
48 free days since August 2022, drawn by chance, two of April to September for one of the others (`days.txt`), 12 times a day.
1. Do NOAA's chances come true for "struck here"? At the place itself and as the highest within 10 km.
2. Against the simplest rule: "a stroke within 10 km in the last 30 minutes" goes on. At the same ground covered.
3. How many first strokes does NOAA see coming, and how many minutes ahead? On 12 of the days, every 10 minutes from 18 to 24 UTC.
4. How different are the ground network and the satellite? On 16 of the times.

**It goes on only if** NOAA leaves room: it misses at least 3 of 10 first strokes at 50%, or its chances are off by more than 10 points somewhere between 20 and 80.

## Three ideas, written before any look
1. **What is there, moved on.** Strokes and satellite flashes of the last 10 and 30 minutes, moved with the storm's motion, their growth, and the distance to the place.
2. **Storms before their first stroke.** Radar echo at the -10 and -20 °C heights, how fast it grew in 20 minutes, and cloud tops getting colder. Only for places without lightning yet.
3. **From the storm to the place.** NOAA's chance, the storm's edge and motion, and when it gets here: a chance for the storm becomes one for a place.

**The one number for all three:** first strokes seen (of all first strokes in the next 30 minutes), covering as much ground as NOAA's chance of 50% within 10 km does. 99% range of the difference over days, blocks of 5 days, above zero, also without the three days with most strokes. Never an input: place, hour, season, warnings.

**Days set aside** as my own check before any look: `check-days.txt`, 60 free days. A final test needs new days from the keeper.

## Before any model is trained (2026-12-25 00:03 UTC)
**The safety line, whatever comes out:** thunder heard means go inside, whatever the number says. A low chance is never "safe". No text here or in the app says anything else.

**Over what a gain is:** over the MRMS chance only. NOAA's LightningCast isn't in a public archive that was found, so nothing here is "better than NOAA".

**Two outcomes, each decided by itself.** Next 30 minutes, "now" and "struck here" as above.

*A. First strokes.* As fixed: first strokes seen, of all first strokes, covering as much ground as NOAA's 50% within 10 km; 99% range of the difference above zero, also without the three days with most first strokes.

*B. An honest chance for the place.* All of these:
1. In every tenth from 10 to 90 with at least 2,000 places on at least 20 days, said and came lie at most 5 points apart.
2. It says more than the simplest honest chances: its Brier score is lower than that of (a) NOAA's chance put through one curve, and (b) one curve each for "a stroke within 10 km in the last 30 minutes" and "none"; 99% range of both differences beyond zero.
3. Shown apart for places without a stroke so far and with one, because a mean can hide that one of them is wrong.
Curves and models are always made on other days.

**Days:** `learn-days.txt`, 150 open days since August 2022, the 48 of the gate among them, two of April to September for each other one. Every day is scored by a model that hasn't learned from it or the 3 days around it. The 60 check days stay closed until one frozen version, one count.

**The tries** (at most ten, like before):
0. NOAA's chance through one curve: the measuring rod for B, not an idea.
1. Idea 1: strokes and satellite flashes, moved on.
2. Idea 2: radar at -10 and -20 °C with its growth, and cloud tops, for places without a stroke in the last 30 minutes; elsewhere it says what the simple rule's curve says.
3. Idea 3: NOAA's chance around the place and where it will be after 10, 20 and 30 minutes, the storm's edge and motion.
4. All three together in one model.
Trees for all of them, with the same settings, not tuned. A fifth try only if one of these four points to it, written down first.
