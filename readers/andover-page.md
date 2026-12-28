# The Andover section of the photo tornadoes' page (f23e0a5c4)

# Reader: Facts and words: /one-photo with Andover (origin/andover-photo-page f23e0a5c4)

I read the whole difference and every sentence on /one-photo: description, headings, alt texts, slider and turn words, the label in the pictures, the discoveries entry and the README. I also looked at the still and at 12 of the 72 pictures. No sentence is false. Nothing blocks, but I would fix the first four points before it goes live. They are changes of words only.

FACTS THAT HOLD
- Date: April 29, 2022 is the local date. The tornado ran 8:10 to 8:31 PM CDT (NWS Wichita event page; survey statement, corrected 16:42 and 16:44 UTC on May 2). The first version, 202205021626, wrongly says April 28, so cite the corrected one or the event page. NOAA's Storm Events file agrees on April 29.
- Rating: EF3 in all sources. The page doesn't state it, which is fine.
- "Hurt three people": right. The survey says 3 people were hurt directly and 0 died. Storm Events says 2 in Sedgwick County and 1 in Butler County. Three more were hurt during the rescue.
- "Badly damaged many houses": the survey says "Numerous houses received EF2 or EF3 damage" (see point 2).
- "Filmed it over the town": holds. City Hall is in Andover, and I laid the makers' distances on the surveyed track. At the chosen moment the tornado was among houses in the south of town, whether the film runs at double or real speed.

THE THREE STUDENTS
They died that night in a car crash on Interstate 35 at Tonkawa, Oklahoma, on the way home from chasing. The page says nothing that clashes with it: it never says that nobody died. It doesn't need to mention them. If a line about deaths is ever added, write "no one in it died", as the app's practice page does, not "nobody died that night".

CREDIT AND LINK
- "Video: City of Andover, Kansas" fits the city's words "with the City of Andover credit". It stands under the still and in every picture I looked at.
- Wikimedia Commons' page for the East Camera film names exactly this YouTube address as its source and the City of Andover, Kansas, as author.

SIZE, SPEED, WIND, BACK SIDE
The page gives no size, speed or wind for Andover. The back is called a guess in the intro, the label, the turn words and the list. Only "narrow" in the alt texts hints at a size (point 6).

NOT CHECKED
- YouTube itself is blocked here, so I didn't see that the link opens, the channel's name or the film.
- I took the city's email as quoted to me. I don't know whether the city was told that a 3D picture would be made from the video.
- News sites were blocked, so I read them only as search summaries.
- "12 miles east of the town" for the ground comes from the makers' README. The exact place isn't written down there.
- I didn't check code, layout, phones or a real screen reader, nor the older facts about Dimmitt and Lakeview.

I changed nothing in the repository and removed my own files.

## (misleads a little) The ground: "We don't claim the tornadoes stood right there" is too soft for Andover, where you know it didn't

The page: "aerial photos of the land near the three places ... We don't claim the tornadoes stood right there." The makers' README (origin/tornado-3d-research, one-photo/README.md) says: "The ground is farmland about 12 miles east of the town." The surveyed track crosses Andover and ends near Benton. A visitor sees a tornado over empty fields and may think that is roughly where it was. In truth it was among houses. Twelve miles is also not what most people call "near". The old text named the places ("south of Dimmitt and southwest of Lakeview"); the new one no longer does.

**Proposed:** "The ground. It comes from aerial photos by the U.S. Geological Survey, taken at another time: farmland south of Dimmitt, southwest of Lakeview, and about 12 miles east of Andover. We don't claim the first two stood right there. The Andover tornado didn't: it went through the town."

## (misleads a little) "Badly damaged many houses" leaves out that homes were destroyed

NOAA's Storm Events (NCEI file d2022_c20261119). Event 1016768, Sedgwick County: "a manufactured home was completely destroyed, with two occupants inside", both seriously hurt, and 22 homes affected. Event 1016769, Butler County: 205 damaged or destroyed structures, about 180 of them residences. Somebody who lost a house would find "badly damaged" careless. This also comes only after four sentences about the lean, the size and the sky, and "We left out the town" follows right behind it.

**Proposed:** Put it second, right after "City Hall's camera filmed it over the town.": "It hurt three people and damaged or destroyed many homes, by NOAA's record." (The same words as for Dimmitt.) End with: "Our picture shows empty fields instead of the town."

## (misleads a little) The cone is called only "dust", but at that moment the tornado was among houses

"Dust at its foot" stands in three alt texts and in the list under "From the photo or video", so it is told as seen. By the makers' own numbers (2.6 km at 175 s, 30 m per second of film) the foot was near 37.673, -97.128 at 180 s. The survey's damage points there are homes about 50 to 100 m away: EF1, EF2, and "Multiple houses in a row similar" (EF2). If the film runs at real speed, it was near 37.681, -97.121, with an EF3 home about 120 m away. The trees hide this, so the rule about no house being hit in a picture is kept. But the cone very likely holds pieces of homes. My position is worked out from their numbers, not seen.

**Proposed:** For Andover write "dust and debris": in the still's alt text ("a cone of dust and debris at its foot"), in the two alt texts of the computer picture, and in the list ("the dust and debris at its foot"). The owner should also know that the chosen moment is one over homes.

## (misleads a little) The discoveries page still says the city's film "seems to run faster than real time", and speaks of a size

website/discoveries.html, lines 1873-1874, in the entry just above this one: "One real tornado (Kansas, April 29, 2022) gave a rough size from one camera and the surveyed path. That film seems to run faster than real time. If it doesn't, the sizes are only about half." It is the same film. The new page says "We don't say how big it was", and the city has since written that to its knowledge nothing was sped up. The sentence was there before this branch, but the branch edits this file and now names the city one entry further down.

**Proposed:** "With one real tornado (Andover, Kansas, April 29, 2022) one camera wasn't enough: we couldn't be sure how fast the film runs, so we give no size."

## (misleads a little) "9 to 14 percent" comes from tests where the size was nearly known; for Andover it isn't

how_wrong.py and its table: 9% (20%) with the size known to 3%, 14% (30%) with the size known to 15%. For Andover the makers' README says the sizes may be off by about half. Under "How far off can it be?" a visitor will apply 9 to 14 percent to all three. This was already so for Lakeview; Andover makes it two of three.

**Proposed:** Add one sentence: "In that test we knew the size to within 15 percent. For Lakeview and Andover we don't know it, so this is only about their shape."

## (small) Alt texts call it "narrow", which sounds like a size

"Pale, narrow tornado" stands in three alt texts, so only people using a screen reader hear it. The survey gives a path up to 440 yards wide, and its map note speaks of 300 to 400 yards on average. The page says it gives no size.

**Proposed:** "Pale tornado that looks thin here, with ...", or leave "narrow" out.

## (small) The reason for giving no size is hard to follow

"We don't say how big it was, because we couldn't be sure how fast the video runs." A visitor can't see what the video's speed has to do with size, and it sounds like doubt about the city's video. The makers' README has the plain reason: "One camera can't measure distance."

**Proposed:** "One camera can't show how far away it was, so we don't say how big it was."

## (small) The link says only "Video"

<a href="https://www.youtube.com/watch?v=hBB_yOXU4QA">Video</a>. Somebody going from link to link with a screen reader hears just "Video, link", and nothing says that it leads to YouTube.

**Proposed:** "Video: City of Andover, Kansas (<a>watch the city's video on YouTube</a>). Shown with the city's permission. ..."

## (small) The low trees on the horizon are made up, but no list says so

All 12 Andover pictures I looked at show small, evenly spaced clumps of trees along the horizon. The renderer draws them itself (woods() in one.cpp). The page says the trees near Andover were left out and that the ground comes from aerial photos. The renderer is shared, so this most likely goes for the two older tornadoes too; I didn't compare them closely.

**Proposed:** Under "A guess", write "the sky, clouds, light and the far trees there".

## (small) "It shows one side only" in the description points at nothing clear

Description and og:description: "... from a single photo or one moment of a video. It shows one side only; the back is a guess." After "Three tornadoes", "It" is unclear in a search result or a shared link. Also, the discoveries entry still says "the sides the photo doesn't show", while /one-photo now says "a photo".

**Proposed:** "A photo or a moment of video shows one side only; the back is a guess." In discoveries.html, write "a photo" as well.

# Reader: Andover tornado on /one-photo: how it looks and works (branch andover-photo-page, f23e0a5c4)

Nothing here blocks it. I would cure the first two findings before it goes live; the rest can follow.

HOW: I served the branch's website folder on port 3396 with the site's own short addresses and headers, and drove it with Chromium (headless, software drawing) at 390x844, 320x568, 844x390 and 1440x900. The site is dark only (color-scheme dark), and asking for light changes nothing.

LOADING: Before a tap the page makes 11 or 12 requests and loads about 201 to 207 KB in all. No .bin file loads before a tap, also not after scrolling to the end. A tap loads one file each: Dimmitt 2,193 KB, Lakeview 1,890 KB, Andover 2,056 KB. The sizes on the buttons (2.2, 1.9, 2.1 MB) are right. On a slow line the button counts up to 99% and then opens (11 s at 200 KB/s). There were no console errors.

TURNING: All three tornadoes behave the same with a mouse drag, a swipe, the arrow keys, Home, End, Page Up and the slider. There are no left and right buttons on the page, for any of the three. The slider stops at 0 and 355 degrees; dragging goes all the way round. Focus is clearly visible on the button and the slider, and after opening with the keyboard the focus moves to the slider.
- Scrolling with a thumb that starts on the picture works and does not turn the tornado (390, 320 and 844 wide). A slanted swipe scrolls and turns 1 or 2 pictures.
- Nothing moves by itself, so "reduce motion" has nothing to stop. Forced colors are fine.

LABELS (all 72 stepped through):
- View 0: "The side in the video", green dot.
- 5 to 15 and 345 to 355 degrees: "Close to the side in the video, but the sky and the cloud are a guess", orange ring.
- 20 to 340 degrees: "A guess: the video doesn't show this side".
These are the same rules as Lakeview, with "video" instead of "photo".

FAILURES: For a broken line, a 404, half a file and an empty file it says "The pictures didn't load. Please try again.", and the next tap works. If the still pictures are missing, their descriptions show and the button works. I also tested without JavaScript but did not look closely at that picture. After the back button the page is as at first (buttons there, nothing opened).

SEVERAL AT ONCE: Two opened at the same time in 0.8 s. The browser process used 156 MB before, 408 MB with one open, 598 MB after turning it all round, and 642 MB with all three open and turned. The third adds little.

200%: With the browser's text size doubled nothing runs over the edge at any size and the button still fits. Only headings and small notes grow; body text stays 16 px, as before this branch. A 720-wide window (desktop zoom of 200%) is fine.

THE VIEWS: I looked at all 72 small, at 14 in full size (0, 1, 6, 12, 18, 24, 30, 36, 42, 48, 54, 60, 66, 71), and at the ground strip of all 72 brightened. The tornado keeps its shape and place all the way round. I saw no person, face, letters, plate or house being hit. The credit is in all 72.
- The sky's jump from view 0 to the next is clear but does not look broken: average change 31 of 255 against 47 for Lakeview. The tornado stays put and the label explains it.

DISCOVERIES PAGE: It says "three", and no "two tornadoes" is left on the site.

TESTS: npx vitest run website offline-page lifeboat: 4 files, 54 tests passed, the versions test among them.

NOT CHECKED: a real phone, Safari or Firefox, a real screen reader, and Safari's memory limits. Also not checked: the YouTube link (this machine's network refuses YouTube, so I left it), the facts in the text (three hurt, City Hall's camera, date), and whether the ground really is near Andover.

I removed my worktree and stopped my server. Branches are untouched. Pictures are in /tmp/claude-0/s/321482972071/scratchpad/andread/pics.

## (misleads a little) The dust in "The side in the video" is narrower and much darker than in the video

I laid the page's own still over view 0 at the best-fitting size (pics/still-vs-view0-aligned.png). At five heights the computer's dust is 0.77, 0.90, 0.79, 0.69 and 0.55 times as wide as the dust in the still. At its widest it is nearly twice as dark against the sky (114 against 63 of 255). It also has a round, closed top, while in the video the pale dust fades into the cloud. Leftovers of the real dust show as gray smears on both sides of the computer's dust. Yet the label says "The side in the video" with a green dot, and the text lists "Each tornado's outline, the dust at its foot" under "From the photo or video". The two pictures stand beside each other, so people can see it. Lakeview's outline fits its photo much better (pics/lake-still-vs-0.png).

**Proposed:** Best: make the 72 pictures again with the dust as pale and as wide as in the still, and take the leftover smears out of view 0. Otherwise say it, for example in the Andover text: "Our dust came out darker and narrower than in the video."

## (misleads a little) The ground shows roads and farms beside the tornado, so people can guess a size the page says it doesn't give

The text says "We don't say how big it was". But views 33 to 56 (165 to 280 degrees) show roads, farm roofs, a driveway and rows of trees from the aerial photo close to the tornado's foot. Examples are view 36 (road and farm) and view 54 (a road that runs straight at the foot); see pics/ground-3.png, pics/ground-4.png and pics/farms.png. Anyone knows about how wide a road is. Lakeview's ground is nearly black and gives no such hint.

**Proposed:** Add one sentence to the Andover text, for example: "The roads and fields under it don't show its size either." Or use a ground there without roads and farms.

## (small) The credit inside the picture is very small on a phone, and once the tornado is open you can't pinch to enlarge it

"Video: City of Andover, Kansas. It shows one side only; the back is a guess." is one long line. By my estimate its letters come to about 9 px at 390 wide and 7 px at 320; the other two tornadoes' line is about 15% larger. It is sharp and readable for good eyes in every view (white on near-black). The page also gives the credit at normal size, but only under the next picture (the still). Before the tap a pinch enlarges the page; after opening the page stays at 1x and the pinch turns the tornado instead (measured: view 0 to 22). The blocked pinch was there before, for all three (touch-action: pan-y in styles.css).

**Proposed:** Put the credit as normal text under "Our computer picture" too, or make the line in the picture only "Video: City of Andover, Kansas" in larger letters. In styles.css use touch-action: pan-y pinch-zoom for .turn.on.

## (small) On wide screens and sideways phones the button covers the tornado's foot

At 1440x900, at 844x390 and at 200% zoom the button "Turn the Andover tornado (2.1 MB)" hides the lower dust and the place where it meets the ground (pics/focus-btn-2.png, pics/before-andover-844.png). styles.css already moves the button below the picture on narrow screens for this very reason. At Lakeview the button sits just under the foot; at Dimmitt it covers part of it.

**Proposed:** Put the button below the picture at every width, or in a lower corner.

## (small) The slider jumps down under the thumb when the label gets a second line

At 390 wide the slider sits 275 px down in view 0, 300 px in views 1 to 3 and 275 px again from view 4. At 320 wide it moves from 235 to 261 px. Lakeview does the same today, so it isn't new, but Andover adds a second place.

**Proposed:** Give .turn-side room for two lines on narrow screens (min-height of two lines).

## (small) "We left out the trees and buildings" isn't quite what the pictures show

The horizon has a row of small dark bumps like trees at almost even distances in all 72 views (all three tornadoes have it). The ground has flat farm roofs and dark groves from the aerial photo in many views (pics/farms.png). None of them is being hit.

**Proposed:** Say "the trees and buildings in the video", and add that the ground is flat, as seen from a plane, with fields, roads and a few farms.

## (small) Old weak spot: a wrong file with status 200 freezes the page

Not from this branch. When I answered the request for andover-turn.bin with an HTML page and status 200, the tab stopped answering for over 30 seconds. turn.js reads the first four letters as the number of pictures and starts a list of over a billion. All other failures I tried are handled well.

**Proposed:** In turn.js, stop with the normal "didn't load" message when the number of pictures is over, say, 360 or the sizes don't add up to the file.
