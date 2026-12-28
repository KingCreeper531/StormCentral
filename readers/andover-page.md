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
