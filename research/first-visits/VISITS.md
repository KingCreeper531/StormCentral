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
