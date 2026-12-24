/**
 * Roads that are closed to cars every winter. The map data hardly says so (264 km in all of the 48 states), so this list
 * is kept by hand: without it a drive would go over Trail Ridge Road at Christmas.
 *
 * `shut` and `open` are the earliest and the latest date that was found for any year. Most sources don't say whether
 * that's a record, so a road counts as closed three weeks longer at both ends (`WIDEN_DAYS`). Where a source only has a
 * month, it's the first day of it, or the last. Positions are those of the passes in the USGS's list of names (GNIS), or
 * of a junction on the closed part; any road with the number within `NEAR_KM` of one is closed. They stand for the
 * middle of the closed part, not for its gates: who drives *to* somewhere behind a gate may still get a way there, and
 * the page says to ask the state in any case.
 *
 * Small roads the map of highways doesn't have, like the one over Kebler Pass, aren't listed: no way goes over them.
 *
 * Read from search results in December 2026, not from the pages themselves. Look at each once a year, in September.
 */
export interface Closure {
  name: string;
  state: string;
  /** Its numbers in the map data; any road at the place when there is none. */
  refs: readonly string[];
  at: readonly (readonly [lat: number, lon: number])[];
  /** "MM-DD" */
  shut: string;
  open: string;
  /** Until when it's usually closed, in words the page can say. */
  until: string;
  source: string;
}

export const WIDEN_DAYS = 21;
export const NEAR_KM = 2.5;

export const CLOSURES: readonly Closure[] = [
  { name: "Tioga Road", state: "CA", refs: ["CA 120"], at: [[37.911, -119.258], [37.8313, -119.4606], [37.8694, -119.6502]], shut: "11-01", open: "07-22", until: "late May", source: "https://www.nps.gov/yose/planyourvisit/tioga.htm" },
  { name: "Sonora Pass", state: "CA", refs: ["CA 108"], at: [[38.3277, -119.6368]], shut: "11-01", open: "06-13", until: "late May", source: "https://dot.ca.gov/caltrans-near-me/district-10" },
  { name: "Ebbetts Pass", state: "CA", refs: ["CA 4"], at: [[38.5444, -119.8118], [38.5166, -119.9093]], shut: "11-01", open: "06-30", until: "late May", source: "https://dot.ca.gov/caltrans-near-me/district-10" },
  { name: "Monitor Pass", state: "CA", refs: ["CA 89"], at: [[38.6755, -119.6204]], shut: "11-01", open: "05-31", until: "April or May", source: "https://dot.ca.gov/caltrans-near-me/district-9" },
  { name: "Lassen Volcanic National Park Highway", state: "CA", refs: [], at: [[40.4686, -121.5105]], shut: "10-18", open: "07-27", until: "June", source: "https://www.nps.gov/lavo/planyourvisit/road_conditions.htm" },
  { name: "Kings Canyon Highway to Cedar Grove", state: "CA", refs: ["CA 180"], at: [[36.7908, -118.6704]], shut: "11-01", open: "05-31", until: "late April", source: "https://www.nps.gov/seki/planyourvisit/cedargrove.htm" },
  { name: "Trail Ridge Road", state: "CO", refs: ["US 34"], at: [[40.4405, -105.7547], [40.4197, -105.8114]], shut: "10-17", open: "06-26", until: "late May", source: "https://www.nps.gov/romo/planyourvisit/trail_ridge_road.htm" },
  { name: "Independence Pass", state: "CO", refs: ["CO 82"], at: [[39.1089, -106.5639]], shut: "10-25", open: "06-05", until: "late May", source: "https://www.codot.gov/travel/colorado-mountain-passes" },
  { name: "Guanella Pass", state: "CO", refs: [], at: [[39.595, -105.7111]], shut: "11-20", open: "05-31", until: "late May", source: "https://www.codot.gov/travel/colorado-mountain-passes" },
  { name: "Beartooth Highway", state: "MT", refs: ["US 212"], at: [[44.9691, -109.4716]], shut: "09-15", open: "06-09", until: "late May", source: "https://www.mdt.mt.gov/travinfo/beartooth/" },
  { name: "Yellowstone's inner roads", state: "WY", refs: [], at: [[44.4416, -110.7197], [44.736, -110.4933], [44.4155, -110.5755], [44.6455, -110.8583], [44.726, -110.7015], [44.565, -110.3818]], shut: "11-01", open: "05-15", until: "late April or May", source: "https://www.nps.gov/yell/planyourvisit/parkroads.htm" },
  { name: "Sylvan Pass", state: "WY", refs: [], at: [[44.4655, -110.1302]], shut: "11-01", open: "05-15", until: "May", source: "https://www.nps.gov/yell/planyourvisit/parkroads.htm" },
  { name: "Dunraven Pass", state: "WY", refs: [], at: [[44.7855, -110.4541]], shut: "10-15", open: "05-31", until: "late May", source: "https://www.nps.gov/yell/planyourvisit/parkroads.htm" },
  { name: "Teton Park Road", state: "WY", refs: [], at: [[43.7522, -110.7224]], shut: "11-01", open: "05-01", until: "May 1", source: "https://www.nps.gov/grte/planyourvisit/road-conditions.htm" },
  { name: "Snowy Range Road", state: "WY", refs: ["WY 130"], at: [[41.3441, -106.302]], shut: "10-20", open: "05-31", until: "late May", source: "https://www.dot.state.wy.us/home/news_info/seasonal_closures.html" },
  { name: "Battle Pass", state: "WY", refs: ["WY 70"], at: [[41.1555, -106.9826]], shut: "11-15", open: "06-09", until: "late May", source: "https://www.dot.state.wy.us/home/news_info/seasonal_closures.html" },
  { name: "US 14A over the Bighorn Mountains", state: "WY", refs: ["US 14"], at: [[44.803, -107.9]], shut: "11-01", open: "05-31", until: "late May", source: "https://www.dot.state.wy.us/home/news_info/seasonal_closures.html" },
  { name: "Going-to-the-Sun Road", state: "MT", refs: [], at: [[48.6966, -113.7182]], shut: "09-25", open: "07-13", until: "June or July", source: "https://www.nps.gov/glac/planyourvisit/goingtothesunroad.htm" },
  { name: "North Cascades Highway", state: "WA", refs: ["WA 20"], at: [[48.5179, -120.7348], [48.524, -120.6543]], shut: "10-17", open: "06-14", until: "May", source: "https://wsdot.wa.gov/travel/roads-bridges/mountain-passes/north-cascades-highway" },
  { name: "Chinook Pass", state: "WA", refs: ["WA 410"], at: [[46.8721, -121.5156]], shut: "10-24", open: "07-12", until: "late May", source: "https://wsdot.com/travel/real-time/mountainpasses/chinook" },
  { name: "Cayuse Pass", state: "WA", refs: ["WA 123", "WA 410"], at: [[46.8671, -121.5387]], shut: "10-07", open: "06-21", until: "May", source: "https://wsdot.com/travel/real-time/mountainpasses/cayuse" },
  { name: "Mount Baker Highway to Artist Point", state: "WA", refs: ["WA 542"], at: [[48.8518, -121.6851]], shut: "10-15", open: "07-15", until: "early July", source: "https://wsdot.com/travel/real-time/mountainpasses/mt-baker-highway" },
  { name: "McKenzie Pass", state: "OR", refs: ["OR 242"], at: [[44.2598, -121.8098]], shut: "10-18", open: "07-29", until: "mid June", source: "https://www.oregon.gov/odot/regions/pages/mckenzie-highway.aspx" },
  { name: "Crater Lake's Rim Drive", state: "OR", refs: [], at: [[42.9124, -122.0717], [42.98, -122.13]], shut: "10-13", open: "07-15", until: "June or July", source: "https://www.nps.gov/crla/planyourvisit/rimdrivestatus.htm" },
  { name: "Cascade Lakes Highway", state: "OR", refs: [], at: [[43.9742, -121.8025]], shut: "11-14", open: "06-05", until: "late May", source: "https://www.deschutes.org/road/page/cascade-lakes-highway" },
  { name: "Mirror Lake Highway", state: "UT", refs: ["UT 150"], at: [[40.6883, -110.8979], [40.7233, -110.8652]], shut: "11-30", open: "06-25", until: "late May", source: "https://udottraffic.utah.gov/" },
  { name: "Cedar Breaks Scenic Byway", state: "UT", refs: ["UT 148"], at: [[37.6333, -112.8424]], shut: "11-15", open: "06-01", until: "mid May", source: "https://udottraffic.utah.gov/" },
  { name: "Guardsman Pass", state: "UT", refs: [], at: [[40.6063, -111.5549]], shut: "10-20", open: "05-31", until: "late May", source: "https://udottraffic.utah.gov/" },
  { name: "Alpine Loop", state: "UT", refs: ["UT 92"], at: [[40.415, -111.605]], shut: "11-01", open: "05-31", until: "late May", source: "https://udottraffic.utah.gov/" },
  { name: "Monte Cristo Highway", state: "UT", refs: ["UT 39"], at: [[41.4215, -111.5176]], shut: "11-20", open: "06-07", until: "May", source: "https://udottraffic.utah.gov/" },
  { name: "Big Mountain Pass", state: "UT", refs: ["UT 65"], at: [[40.8286, -111.6538]], shut: "11-01", open: "06-30", until: "May or June", source: "https://udottraffic.utah.gov/" },
  { name: "Grand Canyon North Rim Highway", state: "AZ", refs: ["AZ 67"], at: [[36.4192, -112.133]], shut: "11-30", open: "05-15", until: "mid May", source: "https://www.nps.gov/grca/planyourvisit/north-rim.htm" },
  { name: "Smugglers' Notch", state: "VT", refs: ["VT 108"], at: [[44.5553, -72.7957]], shut: "11-01", open: "05-15", until: "May", source: "https://vtrans.vermont.gov/" },
  { name: "Whiteface Veterans' Memorial Highway", state: "NY", refs: ["NY 431"], at: [[44.3659, -73.9031]], shut: "10-10", open: "05-20", until: "mid May", source: "https://whiteface.com/activities/whiteface-veterans-memorial-highway/" },
];

/** Closed every winter too, but where exactly wasn't found: a way that uses one of these roads says so. */
export const NOT_PLACED: readonly { name: string; state: string; ref: string; shut: string; open: string }[] = [
  { name: "June Lake Loop", state: "CA", ref: "CA 158", shut: "11-01", open: "04-15" },
  { name: "the road to Big Lake", state: "AZ", ref: "AZ 261", shut: "12-01", open: "04-30" },
  { name: "the road to Big Lake", state: "AZ", ref: "AZ 273", shut: "12-01", open: "04-30" },
  { name: "Needles Highway", state: "SD", ref: "SD 87", shut: "10-01", open: "05-31" },
  { name: "Highland Scenic Highway", state: "WV", ref: "WV 150", shut: "11-01", open: "04-30" },
];

const DAY = 86_400_000;
/** Day of the year of "MM-DD", in a year without a leap day. */
const dayOf = (md: string) => (Date.UTC(2001, Number(md.slice(0, 2)) - 1, Number(md.slice(3))) - Date.UTC(2001, 0, 1)) / DAY;

/** Whether a road counts as closed on a day (epoch ms, by the day in UTC): from three weeks before it was ever found closed to three weeks after it was ever found still closed. */
export function closedOn({ shut, open }: { shut: string; open: string }, at: number, widen = WIDEN_DAYS): boolean {
  const d = new Date(at);
  const day = (Date.UTC(2001, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(2001, 0, 1)) / DAY;
  const from = dayOf(shut) - widen;
  const length = dayOf(open) + widen + 365 - from;
  return length >= 365 || (day - from + 730) % 365 <= length;
}
