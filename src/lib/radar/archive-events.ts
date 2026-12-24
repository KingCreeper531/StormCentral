// In a file of its own: only the archive's date picker needs the list, and that comes later than every page's start.
export interface ArchiveEvent {
  id: string;
  name: string;
  /** When to look (UTC). */
  at: string;
  /** Where, and the radar that saw it. */
  lat: number;
  lon: number;
  site: string;
}

/** Storms worth looking back at: the moment each was at its worst. */
export const ARCHIVE_EVENTS: readonly ArchiveEvent[] = [
  { id: "moore-1999", name: "Bridge Creek–Moore tornado (1999)", at: "1999-05-04T00:00Z", lat: 35.33, lon: -97.49, site: "KTLX" },
  { id: "katrina-2005", name: "Hurricane Katrina landfall (2005)", at: "2005-08-29T11:10Z", lat: 29.3, lon: -89.6, site: "KLIX" },
  { id: "tuscaloosa-2011", name: "Tuscaloosa–Birmingham tornado (2011)", at: "2011-04-27T22:10Z", lat: 33.21, lon: -87.57, site: "KBMX" },
  { id: "joplin-2011", name: "Joplin tornado (2011)", at: "2011-05-22T22:40Z", lat: 37.08, lon: -94.51, site: "KSGF" },
  { id: "moore-2013", name: "Moore tornado (2013)", at: "2013-05-20T20:00Z", lat: 35.33, lon: -97.49, site: "KTLX" },
  { id: "el-reno-2013", name: "El Reno tornado (2013)", at: "2013-05-31T23:20Z", lat: 35.5, lon: -98.0, site: "KTLX" },
  { id: "harvey-2017", name: "Hurricane Harvey landfall (2017)", at: "2017-08-26T03:00Z", lat: 28.0, lon: -97.0, site: "KCRP" },
  { id: "derecho-2020", name: "Iowa derecho (2020)", at: "2020-08-10T17:45Z", lat: 41.98, lon: -91.67, site: "KDVN" },
  { id: "mayfield-2021", name: "Mayfield, Kentucky tornado (2021)", at: "2021-12-11T03:30Z", lat: 36.74, lon: -88.64, site: "KPAH" },
  { id: "ian-2022", name: "Hurricane Ian landfall (2022)", at: "2022-09-28T19:05Z", lat: 26.6, lon: -82.2, site: "KTBW" },
  { id: "rolling-fork-2023", name: "Rolling Fork tornado (2023)", at: "2023-03-25T01:10Z", lat: 32.9, lon: -90.88, site: "KDGX" },
];
