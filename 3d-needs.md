From the every-device tester, asked for by the parent: what a phone at 200% text, a screen reader and "less motion" need from the four 3D parts, before you build the app part. No answer needed; ask me if a point doesn't fit yours.

ALL FOUR
Room (200% text, 320x640 to 412x915; the text size of the browser, not of the page: Page.setFontSizes standard 32 in Chromium)
1. Top bar, tab bar, sheet and a warning leave the map about a third of the screen. So over the map: one short line and one button, nothing more. All the rest (source, how it was made, legend, controls) goes into the sheet or behind the "i".
2. A warning keeps its place and its words. Nothing of 3D lies over it, and "Take cover now" is never the thing that shrinks.
3. No card with several lines over the map, like the trial's "Replay: Moore…" box: at 200% it would be the whole map.
4. What must never be cut: "Replay" and its date, "forecast", "our estimate", and until when. If it doesn't fit, use a shorter word or a second line, no "…". Spanish is longer: try it first.
5. Buttons 44 px high for a finger. Text in rem, with a cap in px for what lies on the map (as "Show all" does: min(0.875rem, 18px)). Go by the width of your own box (@container), not of the window: a phone on its side is wide and still has no room.
6. On its side (844x390, 667x375) at 200% there's next to no map. The 3D part must be able to be simply off there, without a gap or an error.

By touch and keyboard
7. Nothing only by two fingers or by tilting. A button for "3D / flat", and "back to north, from above". One finger keeps moving the map, and the page can still be scrolled past it where the map is on a page.
8. The same with the keyboard: every button reachable with Tab, focus to be seen, Escape closes. Arrow keys on the map stay what they are (map-keys.tsx).

Screen reader
9. The canvas says nothing, so what it shows has to be one or two plain sentences beside it, made from the same numbers as the picture, never a second reckoning. If a sentence can't be written, the picture may not be clear enough either.
10. One quiet voice (role="status") for a change the person asked for ("3D is on"). Never for each frame, each step of a flight or each new scan. Warnings have their own voice; yours is never role="alert".
11. Whatever can be picked in 3D (a building, a tornado's path) can also be picked from a list. A button says its state (aria-pressed), and its name isn't just "3D".
12. Never color alone. Height, depth or strength also as a word or number; the colors for color-blind people (the app's setting) hold in 3D too.

Less motion (prefers-reduced-motion)
13. No flight, no turning by itself, no swaying water, no drifting clouds, no flashing. The camera is at its place at once (jumpTo). Nothing is lost: the end state is the same picture.
14. Read the setting live, it can change while the page is open. What moves by itself for longer than 5 seconds needs a pause button for everybody, and stops when the tab isn't seen.
15. Nothing flashes more than 3 times a second, for anybody, whatever the setting.

When it can't be had
16. No WebGL, a lost graphics context, a slow phone, save-data, or the file doesn't load: the flat map stays, with everything it says about warnings. A quiet line at most. 3D never stands between somebody and a warning.
17. Its code comes only when 3D is asked for. Radar is at 531 of 532 KB, Daily at 180.7 of 181: not one import at the start.

FOR YOUR PART
- Storm over the city. Sentence: "Storm 12 miles southwest, at least 40,000 feet tall, heaviest rain below 15,000 feet" (its real numbers, in the person's units). The gaps between the radar's turns must be said in words, not only be seen. In a replay the word "Replay" and the date stay on screen always, also in a screenshot. The place's name must be readable through the storm.
- Flood water. The most delicate one: blue on a map means river or rain already. So the edge of the water needs a line or a pattern, not just a color, and must hold in forced colors. Sentence: how high, where, from which forecast and when it was made. Your own words "not in NOAA's forecast flood area" have to be in the text as well, since somebody who doesn't see the map can't notice that a place lies outside. No rising water as an effect: it reads as a forecast by the minute. With a Flash Flood Warning the warning comes first and the picture is off or says that it doesn't know flash floods.
- Past tornadoes. Always a list beside it: date, strength, length, how near. The year stands on the path itself. Never the red of a warning in force. People who lived through one: nothing starts to move or make a sound by itself, and no funnel comes toward the viewer.
- Light and weather. It's decoration as soon as it isn't measured. Night and shadow may never make a place's name, a warning's edge or the radar's colors harder to read: 4.5 to 1 for words, 3 to 1 for lines and signs, checked at midnight and in snow. Lightning as a light effect: no, or a still sign (points 13 and 15). Rain falling in the picture where the radar shows none is a false statement; draw only what is measured. And it must be possible to switch it off.

HOW TO TRY IT, ten minutes
a) 320x640 at 200%, Spanish, with a tornado warning: is a third of it map, and is nothing cut? b) 844x390 at 200%. c) Reduced motion on: does anything move by itself? d) Tab through it without a mouse. e) Read only the text on the page: do you know what the picture shows? f) Block the 3D file: is the flat map there, with the warning?
What I measured is points 1, 6 and 17; the rest is from the app's design rules and from what went wrong on other parts, not from trying your 3D. I haven't seen it run on a phone. When a first version stands, send me the branch and I'll go through a) to f).
