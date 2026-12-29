# Which civil emergency messages order people to leave?

A Civil Emergency Message or a Local Area Emergency can be about an evacuation or about a phone that's out of order: only its text
says. `src/lib/civil-orders.ts` (Android: `CivilOrders.java`) reads it. Its sentences come from every one of the two kinds that the
Iowa Environmental Mesonet has from January 2010 to December 23, 2026: 1,496, of which 1,346 differ, by 105 offices. The 406 with
words of evacuating, sheltering, leaving or higher ground were read; the other 940 were gone through by word search and first lines.
December 29, 2026.

Of the 1,496 the rule has 78 as ordered, 89 as told to leave, 36 as told to shelter, 25 as lifted, and 1,268 as none of these.

| Texts | | Missed | Wrongly |
|---|---|---|---|
| The two kinds, read: 171 order something, 15 can be read either way (not counted) | the rule was made from them | 0 | 1 |
| Evacuation Immediate, 276 | not made from them, first try | about 23 (8%) | |
| Fire, Civil Danger and Hazardous Materials Warnings, 582 | not made from them, first try | none seen; not all read | 9 of about 250 |
| 911 Telephone Outage, 409 | not made from them | | 0 |

**The older ones.** A second reader, who hadn't seen the rule, went through the two kinds from before 2010 (1,632 by their count): the
rule as it was then missed 23 of 251 orders (9%) and had 33 wrongly. The worst were "evacuation has NOT been ordered", told as an
order, and an order that still stood, taken for lifted ("may return except those living on Salter Pond Road"). It was mended with
these texts, and every message that changed was read: 56 of all 3,323 from 1995 to 2026, and 17 of the 1,422 of other kinds. Of the 1,827 of them as the archive sends them (some twice) it then had 87
as ordered, 90 as told to leave, 105 as told to shelter and 38 as lifted (after the next step 87, 86, 104 and 39). Judged again with that
reader's own list, it missed 1 of the 251 and had 17 wrongly.

**Made to mislead it.** `made-up.txt` has 571 sentences that a third reader and the author thought out, each with its right answer. Of those that
lift an order, deny one or only think of one, 99 of the first 540 came out as ordered or told to leave before this; none is now, and 3 of the 31 later
ones. In all 492 are right; most of the others are real orders, said beside a "not" or a lift, that it leaves alone. That's on purpose: an
order not recognized still rings by its own name, one that was never given sends people out of their homes. So beside a "not" or
a lift the name of an order alone counts for nothing, only words that tell people what to do. In the 3,323 real ones five answers
changed by this, none since 2010 (a smell of gas that somebody may notice is no order; a shelter order that was lifted is lifted).

All of these lots showed sentences that the rule has learned since. So of new messages it will miss a few in a hundred, and those keep
their own name and rank. The one it gets wrong tells people to take pets inside in a winter storm.

- *Ordered* is only what says so: mandatory, ordered, must leave, Go. An "evacuation notice" isn't: two of them only recommended it. Only what is ordered is called "Evacuation Ordered".
- *Told to leave*: "asked", "advised", "urged" or "recommended" to, "evacuate immediately", "evacuation notice", "is being evacuated" (a place, not one building), "move to higher ground now". Same rank, but the
  message keeps its own name. *Told to shelter* likewise.
- *Not*: voluntary, "be ready to", "if you're told to", evacuation warnings and advisories, levels 1 and 2, shelters that open, tests,
  and places only to be avoided because others are leaving them.
- *Lifted*: no rank. It rings like any other message, for a sentence misread may cost a place in the list but never the sound. Where one part is lifted and another isn't, the order stands (Kimble County, April 29, 2011).
- Not known: other languages than English; lists that come without the text; a message that lifts an order without naming the
  one that gave it leaves that one up until it runs out, as it could be about another fire.
