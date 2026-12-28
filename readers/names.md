# Readers' findings: names

Verdict: NOT YET

## 1. (must) A warning for Missouri alone puts "Kansas City, KS" on the map as a named town (and the other way round; also Salem, NH for Massachusetts)

src/lib/warned-towns.ts, townsOnMap: when two places of one name both have 10,000 people or more and lie in different states, meant() now gives back both. clear.length is then 2, so the line `clear.length || !states.length ? clear : meant(... states ...)` never asks which states are warned. Seen in the finished app: flash flood warning WGUS53 KEAX 161849 (Jul 16 2026), codes MOC095 only, text "Kansas City, Lee's Summit, Raytown and Unity Village" -> the map shows a dot and "Kansas City, KS" next to "Kansas City, MO", though nothing in Kansas is warned. In the archive 18 warnings do this. Among them are three tornado warnings: WFUS53 KEAX 031924 (Jun 3 2025; the wrong city is 5.5 km outside the outline), 240156 (Apr 23 2026; 11.8 km) and 140146 (Jun 13 2026; 8.2 km). The other way round: WWUS53 KEAX 140154 (Oct 13 2026), for Kansas only, shows "Kansas City, MO". "Salem, NH" stands there for Massachusetts-only warnings WGUS51 KBOX 181403, WUUS51 KBOX 162058 and 162147. It contradicts ARCHITECTURE.md ("the state the warning is for tells which is meant") and the comment in warned-towns.test.ts line 67. That test calls townsOnMap without the states, so it doesn't notice.

**What to change:** When more than one place is left and the warned states are known, first keep only those in a warned state, and show both only if more than one still remains. Test it with the states given: Kansas City with ["MO"] must give only Kansas City, MO; with ["MO","KS"] both.

## 2. (should) The lit stretch of interstate can lie mostly outside the warned area while the warned part of the same road stays dark

Some weather offices count miles differently from the exit signs. The code lights the text's numbers by the signs' miles and only asks that each point is within 4 km of the outline (BESIDE_KM in src/lib/map/road-miles.ts). Seen in the finished app: (1) tornado warning WFUS53 KDVN 212356 (Aug 21 2026), "Interstate 180 between mile markers 7 and 11": by the exits the road is inside the outline from mile 3.1 to 7.9, so 3.1 of the 4 lit miles lie south of the outline, and miles 3 to 7 inside it stay dark. (2) WUUS54 KTSA 230325 (Dec 22 2026), I-44 miles 284 to 305: inside is 289.1 to 310.1, so 5 miles outside are lit and the last 5 warned miles are dark. The same on I-44 in Oklahoma with WUUS54 KTSA 150437 (192 to 197 against 196.2 to 202.3; 4.2 of 5 miles outside) and tornado warning WFUS54 KTSA 230306 (258 to 266 against 262.4 to 271.9). In Pennsylvania on I-80: WUUS51 KPHI 071925 (295 to 299, 3.8 of 4 miles outside). The branch's miles agree with the signs (exit 289 at Vinita sits at mile 289.0); the text's numbers differ. How often: 25 of 9,448 lit stretches have more than 3 miles outside, 34 more than 2. A driver reads the unlit warned piece as not meant.

**What to change:** Besides the 4 km sideways, also require that most of the stretch is inside: for example, light nothing when more than about 2 miles, or more than a third of it, lie outside the outline. Or, when the office's numbers are clearly shifted, light the part of the named road that is inside the outline. An updated text whose outline shrank (WWUS53 KSGF 122302, I-44 miles 173 to 183, 6.6 miles outside) is then covered too.

## 3. (should) A county's name can push away a hurricane's name and strength, and then stands beside its dot as if it were the storm's name

The hurricane's words (trop-names, trop-labels in tropical-layer.tsx) give way when there is no room. The new county names are in the same slot and were laid over them (layer order read in the finished app: trop-labels, trop-names, county-names); the bright counties of an open warning and the exits lie higher still. Test with a made-up storm, local only, at 32.06 N 81.57 W, just west of Bryan County's label in Georgia. At zoom 9.3 and 10.2 "Testname H3" is gone and "BRYAN" stands to the right of the hurricane's dot. With the new names switched off, the storm's name is back at once. The same happens with a warning open. It needs the hurricane's middle within about 10 km of a county's label, at zoom 9 to 11.6, which happens at landfall.

**What to change:** Put the quiet county names below the hurricane's layers, and give trop-names and trop-labels their room before county-names-lit and exits (for example in SLOTS.words, as was done for "Rotating").

## 4. (small) "Business Interstate 40" is read as Interstate 40

NWS Flagstaff writes "Business Interstate 40 near mile marker 146" and "between 286 and 289" (11 real warnings, e.g. WGUS55 KFGZ 011851 -> stretch 145.5 to 146.5 of I-40 lit). In all 11 that piece also lies inside the I-40 stretch the same text names, so nothing wrong showed. Unproven: a text that names only the business road would light the interstate beside it.

**What to change:** In the pattern in road-miles.ts, skip an interstate that has "Business" (or "Loop", "Spur") directly before it.

## Checked

REAL WARNINGS: all archived texts of about 116 offices, June 2023 to December 2026 (tornado, severe thunderstorm, flash flood and snow squall warnings and their updates), run through the branch's own code.

Stretches: 12,135 named, 9,448 lit, 2,687 left dark. Lit ends against the points where the road crosses the outline: median difference under 1 mile. I also compared a random 60 by eye with text and outline; no lit one was wrong. The bad ones are in the findings.

Your questions on roads:
- "12 and 8" is read as 8 to 12.
- Exits numbered in sequence (New York I-90 and I-87, New Hampshire, Vermont) stay dark. New York I-81 and I-88 have new mile-based exits while offices still write the old numbers: 73 of 76 stay dark, the 3 lit ones are right.
- A road shared by two warned states with no state in the text stays dark.
- I-270 in Maryland, I-435, 255, 526, 295 and 265 were right in all samples looked at.
- An updated text with a smaller outline is held only by the 4 km rule (second finding).

Towns: 47,908 warnings, 375,629 names shown. 622 lie alone in a state that isn't warned; I looked at about 85 kinds, and all are border towns the text really lists. Wrong are only the 18 in the first finding.

FINISHED APP in the browser (one production build):
- Dark, light, Spanish, tilted 3D, and a phone with large text. "Rotating" and the listed towns were never pushed away by exits or county names (compared with the names switched off). By the layer order the spotter label is safe too. The person's own place is drawn above the map and stays. The new names are thin words and lines over the rain and don't cover it.
- Without the name files: no error, the map and the towns work, only counties, exits and the stretch are missing. Files 8 seconds late: they appear by themselves. A file that needs over 15 seconds is given up (tested with 20 seconds: nothing had come after about 45). Without the town lookup: only the towns are missing.

SIZES, zipped: about 14 KB of code for everybody who opens Radar. The county file (31 KB) loads from zoom 7 on. Exits load from about zoom 10.7, one square of at most 7 KB at a time (92 KB for the whole country). The miles of one state (at most 18 KB) load only when an open warning names a stretch. All are kept for a year.

The branch's tests for road miles, towns and county names pass (24 of 24). My server, worktree, build and downloaded texts are removed; nothing on the branch was changed.

## Not checked

The full test suite, and the other test files of the branch (styles, place search). A real phone or real graphics hardware: all pictures came from a software-drawn browser. "Rotating" together with an open warning on the phone with large text: a warning without rotating storms, and rotating storms without an open warning, were looked at separately. A spotter's own warning label beside an exit or county name: only by the order of the layers. Large text: only the page's text was enlarged; by the code the words on the map have fixed sizes. Canada has no such names. Texts with old low exit numbers on New York's I-81 and I-88 near Binghamton could light too short a piece; I found no real case. I-516 in Savannah, "3 to 9", lights 3.9 miles instead of 6, because the exits there are close together; not followed further. Whether file requests come back by themselves after a long time without a network was not tried.
