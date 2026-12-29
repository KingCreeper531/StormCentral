# The biggest warning days: results

Run on 2026-12-25 with the app at 44ed623c, by [FAULTS.md](FAULTS.md). The first day has [its own page](2011-04-27.md).

| Day | Warnings | Most at once | Minutes a warning was in effect | Lost, late, too long | Wrong place, order or end | Notifications due and given |
|---|---|---|---|---|---|---|
| April 27, 2011 | 1,504 | 88 | 78,595 | 0 | 0 | 1,569 |
| May 20, 2013 | 557 | 44 | 21,384 | 0 | 0 | 149 |
| December 10, 2021 | 385 | 32 | 15,247 | 0 | 0 | 278 |
| August 26 to 29, 2017 | 582 | 21 | 55,847 | 0 | 0 | 854 |
| September 26 and 27, 2024 | 509 | 61 | 76,570 | 0 | 0 | 389 |
| December 21 to 24, 2022, by zones | 590, with watches and advisories | – | 229,008 looks at 150 zones, every 5 minutes | 0 | 0 | 237 |
| the same days, snow squalls | 23 | 4 | 422 | 0 | 0 | 16 |

Places within 100 m of a line are left out. On August 27, 2017 a tornado that was seen stood above a flash flood emergency at one place for 12 minutes. That is the app's rule (`isTornadoNow`), so it isn't counted.

## Faults
1. **Mended: special marine warnings were lost** while the archive stands in (April 27, 2011).
2. **Mended: the night alarm stayed silent for a flood emergency** declared inside a sentence and without the tag: KRLX.FF.W.0050, September 27, 2024. Over the first five days ten more messages count now, all of them real emergencies; none that only mentions one does.
3. **Open: a warning that only mentions an emergency is called one** on the page and in notifications: 2 on Harvey's days and 7 on Helene's ("may be issued", "remains in effect for Jackson County"). **Once it hid the real one:** KGSP.FF.W.0066 said on September 26, 2024 at 5:54 PM that an emergency "will be issued" for Mountain Island Lake. The app told of a "Flash Flood Emergency" at once. When it was really declared, at 6:09 AM the next day, nothing more was told, because that danger had been told already. (The table's reader goes by the words alone too, so it doesn't show this.)
4. **No cure needed: an emergency before its time in the look back.** Only the archive's 2011 data does that. On December 10, 2021 it is right before, during and after, at three moments.

## The first page of a place
On a slowed phone (6 times) most of the first call's extra time is building the first clock format, about 175 ms. The first comparison of two names while sorting and the rule for test messages come after it. No cure was made.

## Not tested
The map's drawing, Special Weather Statements, river floods, hurricane and storm surge warnings by zones, Canada, browsers' push, Spanish, a phone. Of Android only `NightRulesTest`, run with plain Java and not in the app. In the winter run, how the real server lists a bulletin that has run out before its warning (5,043 of the 229,008 looks): I took it as still listed.

## Hurricane Ian, September 26 to 30, 2022

What goes by zones, river and areal floods, special weather statements: 5,200 messages, 225 places, looked at every five
minutes from the 26th, 12:00Z to the 30th, 12:00Z. 99,919 times something was in effect at a place.

**One fault, and it's in every hurricane message: an end that isn't there.** Hurricane, tropical storm and storm surge
warnings and watches have no end. Their event line says so (`-000000T0000Z/`), and the weather service's server sends
`ends: null`. What it does send is when the *bulletin* runs out, some hours later, and the app takes that for the warning's
end, because it knows "no end" only by the words "until further notice", which these bulletins don't have.

- The page said an end for all of them, at every place: hurricane warnings at 17 of 17 places, tropical storm warnings at 90 of 90, storm surge warnings at 7 of 7, and the watches. "Hurricane Warning, until 10:30 AM EDT" in Tampa Bay's zones, while it went on.
- All 114 notifications of these warnings said one: "Hurricane Warning: … Until 1:15 PM. HURRICANE WARNING IN EFFECT".
- River floods without an end read right on the page, which has their words. Their notifications don't: 39 of 51 said both, "Until Fri 2:15 AM. FLOOD WARNING IN EFFECT FROM THIS MORNING UNTIL FURTHER NOTICE". By the code Android does the same (`WarningText.body`); it wasn't run on these days.

Not changed: it's wording. The cure would be to know "no end" by the event line too, and to say "until further notice" in
the notifications as the page does.

Everything else held: nothing missing from the page's lists and nothing too much, no watch or statement above a warning, all
8,003 ends that do exist right, and with them every beginning, every warning told once. Two differences aren't the app's:

- St. Johns River near Sanford, the 30th, 02:13Z: the bulletin's code says moderate, its words say minor. The app goes by the words, and tells of moderate flooding when they do.
- One test place lies exactly on the line of an advisory (KMFL.FA.Y.0258).

219 looks fell in the hours between a bulletin that had run out and the next one. The weather service's list has no such
warning then, and neither has the page. None was told about again when it came back.

Not looked at: when hurricane warnings and other ones without an end begin, whether an end is said of the statements rightly, the Hurricane Center's own bulletins, the local statements
(HLS), Spanish. The messages are put together from the bulletins as the weather service's server sends them today: that
`ends` is null is taken from a recorded flood message without an end, not from a recorded hurricane warning.

    tropical.py read <folder> 2022-09-26 truth.json places.json, tropical.ts, tropical.py compare

**After the cure (branch `no-end`)**, the same run: no end said where there is none (59,939 looks before), all 114
notifications of storm warnings say "Until further notice.", still 218 notifications in all.

## Two winter weeks: February 11 to 18, 2021, and January 27 to February 4, 2022

9,802 and 5,943 messages by zones (winter storm, blizzard, ice storm, wind chill, wind, freeze), 240 places in each week
that had a warning, looked at every five minutes, and once more by a phone that only looks every six hours. Our server's
news minute by minute, for every zone.

**One fault: the notification of a warning that was cancelled, replaced or lowered stays.** 385 times, 6 hours in the
middle and up to 51, 3,321 hours in all.

- Hartford, January 28, 2022: "Winter Storm Warning" beside the Blizzard Warning that had replaced it, for 33 hours.
- Oklahoma, February 14, 2021: a winter storm warning cancelled in the evening stood there until the next evening.
- And the other side of it: a warning put back in force after it was cancelled was told to nobody, for it still counted as told (TXZ183, February 17, 2021).

Why: a message drops off the weather service's list when it runs out, hours before its warning ends. So the app leaves up
what is missing, since the next bulletin may be late, and it couldn't tell that from a cancellation. The cure (branch
`taken-back`) notes until when each warning's last message runs. Missing before that, it was taken back; after that, it's late.

| | before | after |
|---|---|---|
| stays more than ten minutes after its warning is over | 385 | 17 |
| hours in all | 3,321 | 148 |
| notifications told | 745 | 746: the one put back in force |

The 17: the cancellation came after the last bulletin had run out already. By the list that's the same as a late one. A
phone that looks every six hours has more of these left (106 before, 83 after), since between two looks the message has often run out.

Everything else held: nothing missing from the page's lists and nothing too much in 690,153 looks, every end and beginning
right, no watch above a warning, every warning told once, on the sleeping phone too; our server named each of 6,628 pairs
of a zone and a warning once, within a minute. It's the same whether a message that has run out stays listed or not.

Not the app's: eight places had two warnings of one name at once, and this tool can't tell their notifications apart.

Not looked at: Special Weather Statements, snow squalls in these weeks (three bulletins), frost and fog, watches as
notifications ("everything" in the settings), Spanish. Android by its rule classes only, not on these weeks.

## Snow squalls on phones asleep, November 2018 to December 2022

892 warnings, each at a place in the middle of its first outline. They last 48 minutes in the middle, 16 to 127.

**By our server's message, no fault.** Whatever the browser had slept, everyone who woke while the warning was on heard it
once, with the right end; nobody heard a sound for one that was over or had left the place.

| asleep from before the warning | still on when it wakes | told with a sound | over or gone when it wakes, and said so without one |
|---|---|---|---|
| 3 minutes | 892 | 892 | 0 |
| 10 | 890 | 890 | 2 |
| 20 | 877 | 877 | 11 |
| 40 | 552 | 552 | 49 |
| 60 | 128 | 128 | 41 |
| 120 | 1 | 1 | 0 |

The others who slept past the end got nothing: the message runs out with the warning.

**By the phone's own look** (Android without our server's message):

| looks every | told after, in the middle | at most | never told | not told in the warning's first half |
|---|---|---|---|---|
| 15 minutes | 6 | 12 | 0.1% | 1% |
| 30 | 12 | 24 | 1.9% | 16% |
| 60 | 24 | 48 | 19.6% | 50% |

Android lets the app look every 15 minutes at best, and a phone that lies still less often. So for squalls it's our
server's message that counts.

The tool's own mistake first: it had dated the last days of each month a month early, which looked like 100 wrong ends.

Not looked at: a real phone or browser asleep, how often Android really lets the app look, and a push service that is slow
or drops a message; a phone that moves; places at the edge of a warning; warnings whose outline is only drawn over the
place later.

## Special Weather Statements on phones asleep

912 statements: 482 on June 13 and 14, 2022, 280 on February 17 and 18, 2022, 150 on December 22 and 23, 2022. 702 have an
outline, 210 go by zones. Each at a place in the middle of it, with every later one there in the next four hours.

**None of the faults written down before.** Whoever woke while a statement was on heard it once, with the right end. None
sounded after it had run out. None was told to somebody with the usual settings, and none was called more than it is.

| asleep from before the first | statements still on when it wakes | told with a sound |
|---|---|---|
| 10 minutes | 925 | all |
| 30 | 758 | all |
| 60 | 358 | all |
| 120 | 241 | all |

A phone's own look every 15 minutes told every statement that was on at one of its looks, once: 1,130.

Counted: 702 places with an outlined statement. 566 heard one sound in the four hours, 112 two, 24 three to five. In 55
cases the second came while the first was still on: the weather service links none of them to the one before, so each is news.

**One thing that wasn't on the list: the notification doesn't say what the statement is about.** By our server's message,
and by Android's own look, it reads "Until 9 AM. Special Weather Statement issued December 25 at 4:06AM EST by NWS
Greenville-Spartanburg SC". The weather service's own headline, which the page has, says "PATCHY BLACK ICE THIS MORNING".
Left as it is until the wording is decided.

Not looked at: a real phone or browser asleep, statements for a place that moves, Spanish.

## How often a phone rings on a bad day

Usual settings, looked at every minute, with the code of `taken-back` (1bc83684). 3,266 rings. The places stand in the middle of
warnings on the worst days there were, so this is much more than most people ever hear.

| days | places | rings | a place's day with a ring: middle | worst one in ten | most |
|---|---|---|---|---|---|
| April 27, 2011 | 157 | 906 | 3 | 11 | 22 |
| May 20, 2013 | 48 | 90 | 1 | 5 | 6 |
| August 26 to 29, 2017 (Harvey) | 40 | 910 | 5 | 13 | 38 |
| December 10, 2021 | 56 | 144 | 2 | 4 | 6 |
| September 26 and 27, 2024 (Helene) | 55 | 261 | 3 | 5 | 9 |
| December 21 to 24, 2022 | 240 | 244 | 1 | 2 | 2 |
| February 11 to 18, 2021 | 240 | 414 | 1 | 2 | 4 |
| January 27 to February 4, 2022 | 240 | 297 | 1 | 1 | 2 |

What each ring said to somebody who had heard the ones before (FAULTS.md has what the words mean):

| kind | rings | first | worse | again within an hour | only longer | nothing new |
|---|---|---|---|---|---|---|
| Flood Warning | 638 | 126 | 1 | 19 | 272 | 220 |
| Flash Flood Warning | 602 | 246 | 86 | 51 | 209 | 10 |
| Tornado Warning | 547 | 283 | 68 | 67 | 116 | 13 |
| Winter Storm Warning | 446 | 439 | 0 | 0 | 6 | 1 |
| Severe Thunderstorm Warning | 423 | 299 | 9 | 38 | 71 | 6 |
| Wind Chill Warning | 210 | 202 | 0 | 1 | 6 | 1 |
| Hard Freeze Warning | 124 | 107 | 0 | 0 | 13 | 4 |
| all others | 275 | 185 | 38 | 21 | 30 | 1 |

(One more ring stood for several warnings at once: 3,266 with it.)

**One kind rings often and says little: the Flood Warning, 492 of 638.** Each river gauge has a warning of its own, and
many are for the whole county. In Houston on August 27, 2017 one place got 30 of them, one after the other, through the
night, each only "Flood Warning: Home" with another creek.

**A rule that would help, not built:** a Flood Warning makes no sound while another Flood Warning that was told is on at the
place. It's still shown, silently. It rings all the same when it's worse (moderate, major), when it's the first with an
outline around the place, and when none is on any more. Flash flood warnings, tornado warnings and everything else stay
as they are.

- It would keep 441 rings silent. Harvey: 910 to 547, at night 504 to 239, the worst one in ten 13 to 8, the most 38 to 13. April 2011: 906 to 850. The winter weeks: none.
- What is lost: the sound for another river, and for a later end. The new one ended 3 minutes later in the middle; one in ten more than 4½ hours later.

No rule for the others: a new tornado or flash flood warning in place of one that's on often comes in its last minutes (85 of
116, 138 of 209), and says that it goes on for half an hour or three hours more. That's worth a sound. A thunderstorm
warning's is the same (55 of 71). In winter a place's day has one ring.

Along the way: a winter storm warning in Ohio (OHZ011) was put back in force on December 24, 2022, after a blizzard warning
had replaced it. With `taken-back` that's told again; with the code before, it was told to nobody.

Not counted: watches and advisories (they don't ring with the usual settings), warnings for the coast, heat and fire, a phone
that moves or has several places, and looks further apart than a minute. A place's zone is today's; in 2011 a few were different.

## Fewer sounds for floods

Branch `quiet-floods`: a Flood Warning is shown without a sound while another one that rang is still on at the place and this
one is no worse. It rings when it's worse, when it's the first with an outline around the place, and for major flooding
always, but for a second gauge of the same river within the hour. The five storm days, with each river's level written in
the way today's bulletins say it (the old ones don't), before (`taken-back`) and after:

| days | rings | of floods | most on one day at a place | at night |
|---|---|---|---|---|
| April 27, 2011 | 932 to 877 | 161 to 107 | 22 to 20 | 278 to 253 |
| May 20, 2013 | 92 to 89 | 11 to 8 | 7 to 6 | 15 to 15 |
| Harvey | 924 to 562 | 453 to 91 | 38 to 13 | 505 to 244 |
| December 10, 2021 | 144 to 144 | none | 6 to 6 | 73 to 73 |
| Helene | 261 to 244 | 55 to 38 | 9 to 9 | 88 to 88 |

**The first word of moderate or major flooding came without a sound 0 times**, by the gauges' own codes, which the app
doesn't read. No first flood was silent, no first outline, no major flooding of a river that hadn't rung as major within
the hour. Every warning is still shown, and no other kind rings less. With the rule broken on purpose the check finds it.

A dam or a levee that fails, and a flood the bulletin itself calls catastrophic or life-threatening, always rings.

With the old bulletins as they were sent, there is no line that the app can read the level or the cause from, and then it
rings: nothing changes before 2020 (Harvey 910 and 910). Today 122 of 123 gauge warnings can be read.

Not looked at: browsers and Android on these days (tests only), a real phone.
