# Which civil emergency messages order people to leave?

A Civil Emergency Message or a Local Area Emergency can be about an evacuation or about a phone that's out of order: only its text
says. `src/lib/civil-orders.ts` (Android: `CivilOrders.java`) reads it. Its sentences come from every one of the two kinds that the
Iowa Environmental Mesonet has from January 2010 to December 23, 2026: 1,496, of which 1,346 differ, by 105 offices. The 406 with
words of evacuating, sheltering, leaving or higher ground were read; the other 940 were gone through by word search and first lines.
December 29, 2026.

Of the 1,496 the rule has 78 as ordered, 89 as told to leave, 34 as told to shelter, 27 as lifted, and 1,268 as none of these.

| Texts | | Missed | Wrongly |
|---|---|---|---|
| The two kinds, read: 171 order something, 15 can be read either way (not counted) | the rule was made from them | 0 | 1 |
| Evacuation Immediate, 276 | not made from them, first try | about 23 (8%) | |
| Fire, Civil Danger and Hazardous Materials Warnings, 582 | not made from them, first try | none seen; not all read | 9 of about 250 |
| 911 Telephone Outage, 409 | not made from them | | 0 |

Both lots showed sentences that the rule has learned since. So of new messages it will miss a few in a hundred, and those keep
their own name and rank. The one it gets wrong tells people to take pets inside in a winter storm.

- *Ordered* is only what says so: mandatory, ordered, must leave, Go. An "evacuation notice" isn't: two of them only recommended it. Only what is ordered is called "Evacuation Ordered".
- *Told to leave*: "asked", "advised", "urged" or "recommended" to, "evacuate immediately", "evacuation notice", "move to higher ground now". Same rank, but the
  message keeps its own name. *Told to shelter* likewise.
- *Not*: voluntary, "be ready to", "if you're told to", evacuation warnings and advisories, levels 1 and 2, shelters that open, tests,
  and places only to be avoided because others are leaving them.
- *Lifted*: no rank, and no sound. Where one part is lifted and another isn't, the order stands (Kimble County, April 29, 2011).
- Not known: other languages than English; lists that come without the text; a message that lifts an order without naming the
  one that gave it leaves that one up until it runs out, as it could be about another fire.
