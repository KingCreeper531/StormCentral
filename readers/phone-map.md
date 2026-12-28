# Readers' findings: phone-map

Verdict: NOT YET

## 1. (must) Phone held sideways: when the warning comes in while you look, or you turn the phone, the place is still covered. In one measured case it was in sight before this branch and isn't now

The cure for the first reader's point 1 works only when the page is opened with the warning already there.

WORSE THAN 3089bc7ac: 740x360, English, page open and calm, then a Severe Thunderstorm Warning arrives with Omaha in the northern part of its box. Before: the dot stands at y=189, whole, in the free strip 151-224. Now: the dot is at y=132, under the orange slab (which ends at 151). It was still there 40 seconds later. With Omaha in the middle of the box: before y=209, whole; now y=157, its upper edge cut by the slab.

NOT CURED, no worse than before:
- 740x360, a Tornado Warning arrives: dot at y=176 under the red slab (ends at 189). Before it was at 247, under the foot. Opened fresh, the same warning puts it at 203, in sight.
- 667x375, a Tornado Warning arrives: dot at y=188 under the red slab (ends at 208). Not run on the old commit.
- Turned from 360x740 to 740x360 under a tornado warning: dot at 250, under the foot (starts at 224), the same on both commits.
- Turned from 375x667 to 667x375: tornado 262 and flash flood 246, both under the foot (starts at 239), the same on both commits. Opened fresh they stand at 219 and 214, in sight.
A Flash Flood Warning in English at 740x360 is right in all three cases (opened, arriving, turned).

CAUSE (code, and the numbers fit): warningFrame in src/lib/map-framing.ts now gives null when less than about 61 px are free. Because the sheet now counts as cover (`under` in severe-mode.tsx), that happens at 740x360 as soon as the slab is taller than about 98 px: 57 px are free under the severe thunderstorm slab, 19 under the tornado slab. When the warning arrives, the map is framed before the slab has been measured (camera padding 8/8). Then the real padding comes, the frame is null, and both `refine` in map-framer.ts and `showWarning` do nothing. The map stays where it is. After turning, the upright padding stays in the same way.

Pictures:
/tmp/claude-0/s/321482972071/scratchpad/pmr2-second-pics/storm-came-740x360-before.png
/tmp/claude-0/s/321482972071/scratchpad/pmr2-second-pics/storm-came-740x360-now.png
/tmp/claude-0/s/321482972071/scratchpad/pmr2-second-pics/sideways-tornado-came-and-turned.png (left before, right now; top arriving, bottom turned)
/tmp/claude-0/s/321482972071/scratchpad/pmr2-second-pics/turned-667x375-flood-now.png

**What to change:** When the map is on a warning's view and that view no longer fits (frame is null), don't leave the camera where it is. Go to what a fresh page shows: the place in the middle of the free strip, with the padding from clampPadding. That can be done in WarningFramer (refine and showWarning) or in useRadarCamera, where `framed` only calls reframe. Add tests to map-framer with a padding that grows after the first framing, and with a turned phone. Then check in the browser at 740x360 and 667x375, with the warning arriving and with the phone turned.

## 2. (should) Phone held sideways: the keyboard's place is lost in the new one-row time bar when a warning arrives, and an open Tools menu comes back by itself when it ends

740x360, English, focus on "Key" in the one-row bar, then a Tornado Warning arrives: document.activeElement becomes BODY, and it is still BODY after the warning has ended. On 3089bc7ac, focus on that bar's "More" stays on "More" both times.

667x375 with the Tools menu open: when the Tornado Warning arrives the menu goes and the focus falls to BODY. When the warning ends, the menu opens again by itself and takes the focus.

The first reader's point 3 is cured for the foot (Layers button and the line), but the same thing now happens in the bar. Cause, from reading the code: one row and two rows are two different trees in PhoneTimeBar (src/components/radar/time-bar.tsx), so all of the bar's buttons are thrown away and made new. `tools.menu` stays true meanwhile. Pause and the slider should be affected too; I didn't run those two.

Picture: /tmp/claude-0/s/321482972071/scratchpad/pmr2-second-pics/sideways-storm-came.png (rows two and three, left before the warning, right after)

**What to change:** When the bar changes its form and the focus was in it, put the focus on the bar's Pause or "More" button, as the foot now does with Layers. Close the Tools menu when the bar changes its form.

## 3. (small) "1 more nearby" now stands alone in the folded foot and doesn't say of what

412x915 in English and 320x568 in Spanish: a Flash Flood Warning over Omaha, a Tornado Warning about 30 miles northeast that isn't coming here. The folded foot says only "1 more nearby" / "1 más en la zona", small and gray beside Layers. Before, it stood under the words "Flash Flood Warning", which made clear that a warning was meant. The count is told again (point 2 is cured), but somebody who hears the foot read out gets no word for it.

Picture: /tmp/claude-0/s/321482972071/scratchpad/pmr2-second-pics/near-fold.png

**What to change:** Say "1 more warning nearby" / "1 aviso más en la zona" in the folded row. There is room for it even at 320 px.

## Checked

eb0a10f5e against 3089bc7ac, both as dev servers, in Chromium with touch, warnings fed in only inside my browser. I looked at the pictures of the cases below that matter.

THE FIRST READER'S EIGHT POINTS
1. Sideways, place under the slab: cured when the page opens with one warning in English (740x360 and 667x375, tornado and flash flood). Not cured when the warning arrives or the phone is turned (finding 1).
2. "1 more nearby": cured, in both languages.
3. Focus in the foot: cured. From Layers and from the line it ends on Layers when the warning arrives (412x915, 320x568), and it is still there after the warning ends. New gap in the one-row bar (finding 2).
4. "hasta el mar": view.ts, Broadcast, the risk panel and the Android widget now write "martes" (read in the code; the view.ts test passes).
5. Refused location: cured in English and Spanish. The search says "Location is off. Type your town or ZIP." With a tornado warning for the example town it stays closed, and the reason stands on the page.
6. Closed groups: your own layers, place signs and the single site are counted or named (read in the code). In the browser the other counts were there.
7. "1 activa": right in the code; I saw only counts above one.
8. No folding before the storm tracks answer: the new test passes.

CAN THE DOT, THE RED OUTLINE OR "TAKE COVER NOW" BE OUT OF SIGHT NOW WHERE THEY WEREN'T?
- Dot: yes, in finding 1. Otherwise as before or better in everything I ran upright (412x915, 360x640, 320x568, with none, one and two warnings).
- Outline: when the page opens, the same share or more is in sight everywhere. When the storm warning arrives at 740x360: 54% now, 66% before.
- "Take cover now" stood in full at the top in every tornado picture I looked at.
- Sideways, some cases show no dot on either commit because hardly any map is left: two warnings at the place, and the Spanish tornado warning at 740x360 and 667x375 (21 and 17 px of map).

ARRIVING, ENDING, TURNING: at 412x915 the dot stays in sight during the whole glide. After a warning ends the map goes back. Turning 412x915 to 915x412 and back is the same on both.

BUTTONS: none gone. Layers folded is 91x44 (90x44 in Spanish). The bar's buttons are 44 px or more on both commits. Everything on the page is reached with Tab at 412x915, 740x360 and 320x568 (Spanish). Sideways without a warning, Key, speed and Tools are now one press nearer. Opening Layers by keyboard works as before.

200% TEXT (the browser's own text size): 412x915, 360x640 and 740x360 with none, one and two warnings: as before or better. At 360x640 with two warnings the dot is now in sight and wasn't before. 667x375 with one: hidden on both.

THE TWO SHARED FILES: Radar on a computer (1366x768, 1024x560) has the same zoom, padding and dot on both commits. Daily's map: the dot is in the same place at 320x568, 412x915 and 1366x768, the zoom 7.79 against 7.76 on phones and equal on a computer.

Tests run: radar-phone, use-radar-camera, map-framing, view, radar-controls: 56 passed.

One correction of my own: in my first two-warning runs the second warning also counted as being at the place, because my made-up answer was wrong. I repeated five of them with a warning that is really only nearby.

Worktrees, servers and my files are removed. Only the pictures are left, in /tmp/claude-0/s/321482972071/scratchpad/pmr2-second-pics

## Not checked

- No real phone and no screen reader. Dev servers, not a finished build.
- 200% text at 320x568, in Spanish, and with an arriving warning or a turned phone.
- The first reader's other sideways sizes (760x360, 744x390, 736x414) were not run. By the sums, 760x360 should behave like 740x360.
- A severe thunderstorm warning arriving sideways in Spanish; a tornado warning arriving upright at 360x640 and 320x568 (by the sums there is enough room there).
- A warning without a drawn area (whole counties), and a warning arriving after somebody has moved the map.
- Radar on a computer at 800x600 and on a 900x412 screen: my run was stopped before them.
- Without a connection, with pictures that don't come, and on a slowed-down phone: not run for this change.
- The Android widget and Broadcast were only read, not run. The full test suite was not run.
- Pressing every switch in the Layers list again: the first reader did that, and I only opened the list.
