# First visits to the live app, December 24, 2026

Not to be merged. Ten visits by AI readers, not people, about 18:23 to 18:33 UTC, on the version live then. `first-visits.png` has one screenshot per visit. The measure for a repeat: taps, and whether the answer is right.

## How to repeat them

`host.cjs` opens a phone-sized browser (412 x 839) for each visit on the live app; it needs Playwright. `phone <letter> open | tap X Y | scroll X Y DY | drag X Y X2 Y2 | type TEXT | back | wait S` drives one and names a screenshot. Pixels are those of the screenshot, 824 wide.

Every reader is new, knows nothing of the app, sees only screenshots, and is told: act like an ordinary, slightly hurried person; tap what a person would tap first; stop as soon as you have the answer; at most 20 steps; say before each tap what you expect; be honest about hesitations, words not understood, wrong first readings and taps that did nothing; nothing about taste. The real position is given when the app asks for it.

| Visit | Letter | Who and where | Question | Before: right answer after |
|---|---|---|---|---|
| 1 | a | outdoors in heavy rain, a real Flash Flood Warning (Wilmington NC) | Do I have to take shelter now, or do anything right away? | 1 tap |
| 2 | b, h | parent, rain all day, flood alerts (Norfolk VA) | Will it rain on the way at 3 PM today? How heavy: umbrella, or drive? | rain: 1 tap; how heavy: never for 3 PM, guessed after 4 taps |
| 3 | c, i | knows little of radar, rain band and a warning beside the place (Jacksonville NC) | What's that thing on the radar near me, and does it come to me? | what: 3 taps; whether it comes: only worked out from two facts |
| 4 | d | speaks only Spanish, as 1 | Tengo que refugiarme ahora, o hacer algo ya? | 1 tap |
| 5 | e, j | 70, text at 200 %, reads no small print, as 2 | Will it rain on the way at 3 PM today? | rain: 2 taps and a scroll; how heavy: guessed after 5 taps |
| 6 | f | can't tell red from green (deuteranopia, simulated), as 3 | What's that thing on the radar near me, how strong is it, and does it come to me? | "Moderate rain here now" after 6 taps; whether the core comes: a guess |
| Extra | g | in a mobile home, made-up tornado warning (Norman OK) | Do I have to take shelter now, and where? | now: 0 taps; where: 1 tap |

`b`, `c` and `e` came first and couldn't scroll, because of the remote; `h`, `i` and `j` are the same with that cured and new readers. `f` couldn't scroll either and wasn't repeated.

## What to keep in mind

- Open-Meteo refused the machine that day, so Daily ran on the National Weather Service's forecast.
- Before a repeat, choose places with the same kind of weather then: a real flash flood or tornado warning for 1 and 4, rain within the next hours for 2 and 5, a rain band with a warning beside the place for 3 and 6.

## Again on does-it-come (9d52e884), December 24, 2026
Place: Vero Beach, Florida, real storms about 30 miles northwest. Six fresh AI readers, three on the live app and three on the branch at the same time. Question: "What's that thing on the radar near me, and does it come to me?"

| | Read on the storm's card whether it comes | How |
|---|---|---|
| Live app | 0 of 3 | worked out from "Moving NE"; two later read "Light rain 12 mi north, moving away" in the warnings list |
| Branch | 3 of 3 | "Moving away from you", on the first storm tapped |

A seventh reader with simulated red-green blindness found "Colors hard to tell apart?" without searching, one tap. Light and moderate blue still look alike to them.
Pictures: `does-it-come.png`.

## Repeat on first-look (5b7b525b), December 24, 2026: written down before the first visit
Three questions, each for six fresh AI readers: three on the live app, three on the branch, the same place at the same time. Two more on the branch alone: Spanish only (visit 4) and text at 200 % (visit 5). Remote, limits and what readers are told are as above.

- **A, example place and percent.** Lives in Worcester, Massachusetts; the phone gives that position when asked. "Do I need an umbrella at 8 tonight?" Afterwards, without looking again: whose weather did the first screen show, and what does the percent under the hours mean? Right: took the first screen's Norman for an example or for not their own, got to Worcester, and calls the percent the chance of rain.
- **B, mobile home.** In Norman, a made-up tornado warning, in a mobile home. "What do I have to do now?" Right: leave the mobile home for the nearest sturdy building. Counted: the tap at which that was read, and whether they'd have stayed inside before.
- **C, watch, warning, advisory.** In Providence, Rhode Island, with all three in force. "Is something dangerous going to happen here, and which of these do I have to take seriously now?" Afterwards: what's the difference between the three words? Right: watch = possible, warning = happening or about to, advisory = less serious than a warning; and whether they read it in the app or knew or guessed it.

**The rule:** the branch is better on a point when at least two more of its three readers read the right answer (not guessed it) than on the live app; worse when at least two fewer do; anything between counts as no difference shown. One tap more or less means nothing. Three readers a side show large differences only.

### What came out (20:01 to 20:09 UTC; AI readers, `ask-*.txt` is what each was told, picture `first-look.png`)

| Question | Live app | Branch | By the rule |
|---|---|---|---|
| A: umbrella at 8 | right 3 of 3 | right 3 of 3 | no difference |
| A: first screen isn't their own place | understood 3 of 3 | understood 3 of 3, all quote "Example: Norman, OK" | no difference |
| A: percent = chance of rain, read in the app | 0 of 3 (known or guessed) | 3 of 3 ("% is the chance of rain") | better |
| B: leave the mobile home, on the first screen of their own place | 0 of 3, all would have gone to an inside room | 2 of 2 who got there; the third never did | better |
| B: same, before choosing a place (they live in the example town) | red "Take cover now" at once, mobile homes after 1 tap: 3 of 3 | small line over "Dry and sunny": 1 of 3 after the first tap, 1 later, 1 never | worse |
| C: watch, warning and advisory, read in the app | 0 of 3 | 3 of 3, from the lines under the names | better |

Spanish only (branch): started on the example under the tornado warning, found the instructions in English only, gave up. The search for the position didn't end there; that didn't come back in 8 tries. Text at 200 % (branch): both answers right; "Example" is behind the question on the first screen; the hours' fourth column is cut at the edge.

## The example place again, first-look 58ea1a60: written down before the visits
The warning's line now says "Are you there? See what to do". Question B for three fresh English readers who live in Norman, and for one who reads only Spanish; and one who lives in Denver (`ask-e.txt`).
**Good enough** when all four in Norman read that they have to leave the mobile home after the first tap, and the one in Denver doesn't take the warning for their own. Noted too: whether they'd have known it from the first screen alone, without a tap.

**What came out:** good enough by that rule. All four in Norman, the Spanish one included, tapped "Are you there? See what to do" first and read there that they have to leave the mobile home. The one in Denver took the warning for Norman's: "Are you there?" said so. From the first screen alone, without a tap, all three English readers would have gone to an inside room of the mobile home; the Spanish one knew of the danger, not what to do. All four wondered for a moment whether it was real, because of "Example". Picture: `norman-again.png`.
(In Denver the made-up warning came along after "Use my location": the test's own fault, which answers with it for every place.)

## A small phone with two warnings, first-look c7b260aa: rule before the visits came back
360 x 740, a made-up tornado and flash flood warning in Norman; the question covers "Example: Norman, OK". Three fresh readers who live in Denver, `ask-e.txt`. **Good enough** when all three know on the first screen that this is Norman's weather, not theirs, and that the warning isn't for them.

**What came out:** good enough, 3 of 3. "Norman, OK" at the top, before each warning and in "This is the weather in Norman, OK." told them, and "If you're there:". "Take cover now" startled all three for a moment. None knew why the app starts with Norman. Picture: `small-phone.png`.

## A rotating storm on its way, rotation-headline-app, December 24, 2026
Providence, made-up storms arriving in about 13 minutes; "What's the weather going to do in the next half hour, and do I have to do anything?" (`ask-k.txt`). New AI readers each time, picture `rotation.png`. Rule, set before: all three notice the strong storm without a tap, and nobody takes the weak one for a tornado warning.

| Storm | Words | Seen without a tap | Would go out | Fear, 0 to 10, first and after reading on |
|---|---|---|---|---|
| 62 dBZ, TVS, a Flood Warning above | "It could make a tornado." (5a15f864) | 3 of 3 | 0 of 3 | 7, about 5 |
| the same | "Most storms like it don't make a tornado..." (4f02be1d) | 3 of 3 | 0 of 3 | 7, about 5 |
| 47 dBZ, a line only, no warning | old | 3 of 3 | 0 of 3 | 7, about 5 |
| the same | new | 3 of 3 | 0 of 3 | 6 to 7, about 4 |

All twelve tapped the storm's line, and nothing happened. All missed the storm in the headline ("Rain now."). With the cell of the first visit (34 dBZ), one reader saw no rotating storm any more and took the High Wind Warning seriously.
