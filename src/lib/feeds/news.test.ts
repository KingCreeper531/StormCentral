import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeNews, MAX_ITEMS, namedEvents, namesEvent, NEWS_SOURCES, officeStoryItems, ownStoryItems, sameStory, topicsOf, type NewsItem } from "./news";
import { articleBlocks, decodeEntities, isFeed, parseNewsFeed, safeUrl, type RawNewsItem } from "./news-parse";
import { spcOutlook } from "./news-spc";

const GOOGLE = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>weather - Google News</title>
<item><title>Tornado rips through Oklahoma town overnight - KOCO</title><link>https://news.google.com/rss/articles/abc?oc=5</link>
<guid isPermaLink="false">abc</guid><pubDate>Sun, 29 Nov 2026 14:00:00 GMT</pubDate>
<description>&lt;a href="https://news.google.com/rss/articles/abc"&gt;Tornado rips through Oklahoma town overnight&lt;/a&gt;&amp;nbsp;&amp;nbsp;&lt;font color="#6f6f6f"&gt;KOCO&lt;/font&gt;</description>
<source url="https://www.koco.com">KOCO</source></item>
<item><title>Hurricane season ends with record Pacific storms &amp;#8211; NPR - NPR</title><link>https://news.google.com/rss/articles/def</link>
<pubDate>Sat, 28 Nov 2026 09:30:00 GMT</pubDate><source url="https://www.npr.org">NPR</source></item>
<item><title>Bad link</title><link>javascript:alert(1)</link><pubDate>Sat, 28 Nov 2026 09:30:00 GMT</pubDate></item>
</channel></rss>`;

const NOAA = `<rss version="2.0" xml:base="https://www.noaa.gov/"><channel><title>NOAA</title>
<item><title>Thanksgiving week weather: Potent coastal storms, rain and snow to impact travel</title>
<link>https://www.noaa.gov/news/thanksgiving-week-weather</link>
<description><![CDATA[<div>Thanksgiving week weather: Potent coastal storms, rain and snow to impact travel</div><figure><img src="x.jpg"><figcaption>A car on a mountain road. (Image credit: Getty Images)</figcaption></figure><p>November 24, 2026</p><p>As millions of Americans hit the roads, rails and skies, the weather will likely bring major holiday headaches to both sides of the country.</p>]]></description>
<pubDate>Tue, 24 Nov 2026 19:25:33 +0000</pubDate></item>
<item><title>Status and trends of U.S. fisheries and economic impacts</title><link>https://www.noaa.gov/news/fisheries</link>
<pubDate>Mon, 23 Nov 2026 16:16:01 +0000</pubDate></item>
</channel></rss>`;

const ATOM = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Hazards</title>
<entry><title type="html">Smoke from Canadian wildfires drifts south</title>
<link rel="self" href="https://example.org/api/1"/><link rel="alternate" type="text/html" href="https://example.org/smoke"/>
<published>2026-11-27T12:00:00Z</published><summary>Satellites tracked a plume of smoke from fires in Alberta as it spread across the northern Plains and the Great Lakes.</summary></entry>
</feed>`;

describe("parseNewsFeed", () => {
  it("reads RSS: titles, links, times, publishers, and only http(s) links", () => {
    const items = parseNewsFeed(GOOGLE);
    expect(items.map((i) => i.title)).toEqual(["Tornado rips through Oklahoma town overnight - KOCO", "Hurricane season ends with record Pacific storms – NPR - NPR"]);
    expect(items[0]).toMatchObject({ url: "https://news.google.com/rss/articles/abc?oc=5", published: "2026-11-29T14:00:00.000Z", publisher: "KOCO", summary: null });
  });

  it("drops the repeated headline, photo captions and the dateline from a summary", () => {
    const [first] = parseNewsFeed(NOAA, "https://www.noaa.gov/");
    expect(first!.summary).toBe("As millions of Americans hit the roads, rails and skies, the weather will likely bring major holiday headaches to both sides of the country.");
  });

  it("never takes a NOAA page's tags for its text", () => {
    const field = (name: string, text: string) => `<div class="c-field c-field--name-${name} c-field--label-hidden"><div class="c-field__content"><div class="c-field__item">${text}</div></div></div>`;
    const page = (...fields: string[]) => {
      const html = [field("title", "A new outlook from our coasts"), field("field-publication-date", "<time>December 21, 2026</time>"), ...fields, field("field-node-focus-area", "<a>Research</a> <a>Weather</a>"), field("field-tags", "<a>tides and currents</a> <a>flooding</a> <a>forecasts</a>"), field("field-sidebar-next-to-intro", "0"), field("field-suppress-hero-image", "Off")].join("\n");
      return parseNewsFeed(`<rss><channel><item><title>A new outlook from our coasts</title><link>https://www.noaa.gov/news/a</link><description><![CDATA[${html}]]></description><pubDate>Mon, 21 Dec 2026 17:00:00 +0000</pubDate></item></channel></rss>`)[0]!;
    };
    expect(page().summary).toBeNull();
    // They still say that it's about the weather, and what about it.
    const [kept] = mergeNews([{ source: NEWS_SOURCES.find((s) => s.id === "noaa")!, items: [page()] }], Date.parse("2026-12-22T12:00:00Z"));
    expect(kept).toMatchObject({ summary: null, topics: ["flood", "science"] });
    expect(JSON.stringify(kept)).not.toContain("tides and currents");
    expect(page(field("field-subtitle", "An outlook for the coast, six months ahead, from NOAA's tide gauges")).summary).toBe("An outlook for the coast, six months ahead, from NOAA's tide gauges");
    expect(page(field("field-subtitle", "A subtitle."), field("field-body", "<p>December 21, 2026 The outlook shows where high tides could flood streets this winter.</p>")).summary).toBe("The outlook shows where high tides could flood streets this winter.");
  });

  it("reads Atom, taking the page link rather than the self link", () => {
    expect(parseNewsFeed(ATOM)).toEqual([
      {
        title: "Smoke from Canadian wildfires drifts south",
        url: "https://example.org/smoke",
        published: "2026-11-27T12:00:00.000Z",
        publisher: null,
        summary: "Satellites tracked a plume of smoke from fires in Alberta as it spread across the northern Plains and the Great Lakes.",
        body: null,
        picture: null,
      },
    ]);
  });

  it("decodes entities and refuses unsafe links", () => {
    expect(decodeEntities("Storms &amp; floods &#8217;til &#x2014; now")).toBe("Storms & floods ’til — now");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("data:text/html,x")).toBeNull();
    expect(safeUrl("/news/x", "https://www.noaa.gov/")).toBe("https://www.noaa.gov/news/x");
    expect(safeUrl("not a url")).toBeNull();
  });
});

describe("topics", () => {
  it("tags stories by what they're about", () => {
    expect(topicsOf("Tornado rips through Oklahoma town")).toEqual(["severe"]);
    expect(topicsOf("Hurricane Melissa makes landfall")).toEqual(["tropical"]);
    expect(topicsOf("Lake-effect snow buries Buffalo")).toEqual(["winter"]);
    expect(topicsOf("Flash flooding swamps Atlanta streets")).toEqual(["flood"]);
    expect(topicsOf("Wildfire smoke drifts south")).toEqual(["fire"]);
    expect(topicsOf("Stock markets rally")).toEqual([]);
  });

  it("knows two outlets' headlines about the same story", () => {
    expect(sameStory("Tornado rips through Oklahoma town overnight", "Overnight tornado rips through small Oklahoma town")).toBe(true);
    expect(sameStory("Tornado rips through Oklahoma town overnight", "Blizzard warning for the Dakotas")).toBe(false);
  });
});

describe("mergeNews", () => {
  const NOW = Date.parse("2026-11-30T12:00:00Z");
  const src = (id: string) => NEWS_SOURCES.find((s) => s.id === id)!;
  const item = (over: Partial<RawNewsItem>): RawNewsItem => ({ title: "Storms hit Texas", url: "https://a.example/1", published: "2026-11-29T12:00:00Z", publisher: null, summary: null, body: null, picture: null, ...over });

  it("merges the sources newest first, keeps weather only from mixed feeds, and drops the publisher from Google's titles", () => {
    const out = mergeNews(
      [
        { source: src("google"), items: parseNewsFeed(GOOGLE) },
        { source: src("noaa"), items: parseNewsFeed(NOAA, "https://www.noaa.gov/") },
      ],
      NOW,
    );
    expect(out.map((i) => [i.publisher, i.title])).toEqual([
      ["KOCO", "Tornado rips through Oklahoma town overnight"],
      ["NPR", "Hurricane season ends with record Pacific storms – NPR"],
      ["NOAA", "Thanksgiving week weather: Potent coastal storms, rain and snow to impact travel"],
    ]);
    expect(out[0]!.topics).toEqual(["severe"]);
    expect(new Set(out.map((i) => i.id)).size).toBe(out.length);
  });

  it("keeps NASA's stories about the weather and climate, not the rest of its science", () => {
    const out = mergeNews(
      [
        {
          source: src("nasa"),
          items: [
            item({ title: "NASA Learned How to Fly Spacecraft for Decades on Single Tank of Fuel", url: "https://n.example/1", summary: "LRO has virtually eliminated the need to fire its thrusters." }),
            item({ title: "Scientists study ice clouds and wind on Mars", url: "https://n.example/2" }),
            item({ title: "Satellite sees the smoke of Utah's wildfires", url: "https://n.example/3" }),
          ],
        },
      ],
      NOW,
    );
    expect(out.map((i) => [i.publisher, i.title])).toEqual([["NASA", "Satellite sees the smoke of Utah's wildfires"]]);
  });

  it("keeps one item per story, and nothing undated, a week old or far in the future", () => {
    const out = mergeNews(
      [
        {
          source: src("google"),
          items: [
            item({ title: "Tornado rips through Oklahoma town overnight", url: "https://a.example/1" }),
            item({ title: "Overnight tornado rips through small Oklahoma town", url: "https://b.example/2", published: "2026-11-29T11:00:00Z" }),
            item({ title: "Undated", url: "https://c.example/3", published: null }),
            item({ title: "Old storm news", url: "https://d.example/4", published: "2026-11-20T00:00:00Z" }),
            item({ title: "Future storm news", url: "https://e.example/5", published: "2026-12-05T00:00:00Z" }),
          ],
        },
      ],
      NOW,
    );
    expect(out.map((i) => i.url)).toEqual(["https://a.example/1"]);
  });

  it("serves at most MAX_ITEMS", () => {
    // Headlines with no words in common, so none counts as the same story.
    const many = Array.from({ length: MAX_ITEMS + 20 }, (_, i) => item({ title: `alpha${i} bravo${i} charlie${i} delta${i}`, url: `https://a.example/${i}`, summary: "A winter storm." }));
    expect(mergeNews([{ source: src("nasa"), items: many }], NOW).length).toBe(MAX_ITEMS);
  });
});

describe("full articles", () => {
  const para = (n: number) => `<p>${"The storm brought heavy rain and gusty winds to the coast. ".repeat(n)}</p>`;
  // NOAA's feed carries the whole page body in Drupal fields: only the body field is the story.
  const noaa = `<div class="c-field c-field--name-title"><div>Storm story</div></div>
    <div class="c-field c-field--name-field-image"><figure><img src="x.jpg"><figcaption>A photo (Image credit: Getty Images)</figcaption></figure></div>
    <div class="c-field c-field--name-field-body"><p>November 24, 2026</p>${para(10)}<h2>What's next</h2>${para(10)}
    <ul><li>Check <a href="https://weather.gov">weather.gov</a> .</li><li>Follow NWS on <a href="#">Bluesky <span class="visually-hidden">offsite link</span></a> .</li></ul></div>
    <div class="c-field c-field--name-field-tags"><p>Weather forecasts fall weather</p></div>`;

  it("keeps the body: paragraphs, headings and list items, not the photo, caption, dateline or tags", () => {
    const blocks = articleBlocks(noaa)!;
    expect(blocks.map((b) => b.type)).toEqual(["p", "h", "p", "li", "li"]);
    expect(blocks[1]).toEqual({ type: "h", text: "What's next" });
    expect(blocks[3]).toEqual({ type: "li", text: "Check weather.gov." });
    expect(blocks[4]).toEqual({ type: "li", text: "Follow NWS on Bluesky." });
    expect(JSON.stringify(blocks)).not.toMatch(/Getty|fall weather/);
  });

  it("calls a short text a teaser, not the article", () => {
    expect(articleBlocks(para(3))).toBeNull();
    expect(articleBlocks(`&lt;p&gt;${"Escaped HTML paragraphs count too. ".repeat(40)}&lt;/p&gt;`)).toHaveLength(1);
  });

  it("serves the full text only for public-domain sources", () => {
    const NOW = Date.parse("2026-11-30T12:00:00Z");
    const body = [{ type: "p" as const, text: "Full text." }];
    const raw = (url: string): RawNewsItem => ({ title: `Storm story ${url}`, url, published: "2026-11-29T12:00:00Z", publisher: null, summary: null, body, picture: null });
    const out = mergeNews(
      [
        { source: NEWS_SOURCES.find((s) => s.id === "noaa")!, items: [raw("https://www.noaa.gov/news/a")] },
        { source: NEWS_SOURCES.find((s) => s.id === "yale")!, items: [{ ...raw("https://yale.example/b"), title: "Heat wave drought story b" }] },
      ],
      NOW,
    );
    expect(out.find((i) => i.source === "noaa")!.body).toEqual(body);
    expect(out.find((i) => i.source === "yale")!.body).toBeNull();
  });
});

describe("Storm Central's own stories", () => {
  const NOW = Date.parse("2026-11-30T20:00:00Z");
  const file = {
    stories: [
      {
        id: "2026-11-30-rare-high-flash-flood-risk",
        headline: "Rare high flash flood risk for Southern California coast on Tuesday",
        dek: "The Weather Prediction Center has a rare High Risk of Excessive Rainfall.",
        topic: "flood",
        region: "Southern California",
        importance: 5,
        paragraphs: ["One.", "Two."],
        published: "2026-11-30T16:43:00Z",
        sourceLinks: [{ name: "NOAA Weather Prediction Center", url: "https://www.wpc.ncep.noaa.gov/" }, { name: "Bad", url: "javascript:alert(1)" }],
      },
      { id: "../etc/passwd", headline: "Bad id", paragraphs: [], published: "2026-11-30T16:43:00Z" },
    ],
  };

  it("become news items read on our site, credited to their data, with unsafe ids and links dropped", () => {
    const [item, ...rest] = ownStoryItems(file);
    expect(rest).toEqual([]);
    expect(item).toMatchObject({
      source: "stormcentral",
      publisher: "Storm Central",
      url: "https://www.stormcentralwx.com/article?id=2026-11-30-rare-high-flash-flood-risk",
      body: [{ type: "p", text: "One." }, { type: "p", text: "Two." }],
      sourceLinks: [{ name: "NOAA Weather Prediction Center", url: "https://www.wpc.ncep.noaa.gov/" }],
    });
    expect(item!.topics[0]).toBe("flood");
    expect(ownStoryItems(null)).toEqual([]);
  });

  it("come first when an outlet covers the same news", () => {
    const own = ownStoryItems(file);
    const google = NEWS_SOURCES.find((s) => s.id === "google")!;
    const out = mergeNews([{ source: google, items: [{ title: "Rare high flash flood risk for Southern California coast Tuesday - KTLA", url: "https://ktla.example/1", published: "2026-11-30T18:00:00Z", publisher: "KTLA", summary: null, body: null, picture: null }] }], NOW, own);
    expect(out.map((i) => i.publisher)).toEqual(["Storm Central"]);
  });
});

describe("pictures from a feed", () => {
  const figure = (credit: string, name = "storm") => `<figure role="group"><div class="c-field"><img srcset="https://www.noaa.gov/styles/325/${name}.webp?h=1&amp;itok=a 325w, https://www.noaa.gov/styles/428/${name}.webp?h=1&amp;itok=b 428w, https://www.noaa.gov/styles/856/${name}.webp?h=1&amp;itok=d 856w, https://www.noaa.gov/styles/1275/${name}.webp?h=1&amp;itok=c 1275w" width="1275" height="717" src="https://www.noaa.gov/${name}.jpg" alt="Snow &quot;devils&quot; > a road." title="Snow on a road. (Image credit: ${credit})"></div>
    <figcaption><p>A snowy road in Iowa. <span class="credit">(Image credit: ${credit})</span></p><a>Download Image</a></figcaption></figure>`;
  const words = `<p>${"The storm brought heavy snow and gusty winds to the Plains. ".repeat(20)}</p>`;
  const feed = (html: string) => `<rss><channel><item><title>Storm story</title><link>https://www.noaa.gov/news/a</link><pubDate>Tue, 24 Nov 2026 19:25:33 +0000</pubDate><description><![CDATA[${html}]]></description></item></channel></rss>`;
  const first = (html: string) => parseNewsFeed(feed(html), "https://www.noaa.gov/")[0]!;
  const top = (html: string) => `<div class="c-field c-field--name-field-image">${html}</div><div class="c-field c-field--name-field-body">`;

  it("takes the government's own, with its size, credit, caption and a small copy", () => {
    expect(first(`${top(figure("NOAA"))}${words}</div>`).picture).toEqual({
      src: "https://www.noaa.gov/styles/1275/storm.webp?h=1&itok=c",
      medium: "https://www.noaa.gov/styles/856/storm.webp?h=1&itok=d",
      small: "https://www.noaa.gov/styles/325/storm.webp?h=1&itok=a",
      width: 1275,
      height: 717,
      alt: 'Snow "devils" > a road.',
      caption: "A snowy road in Iowa.",
      credit: "NOAA",
      creditUrl: null,
    });
  });

  it("leaves out every picture that anyone else had a part in", () => {
    for (const credit of ["M. Rodriguez/Getty Images", "NOAA/CIRA", "NOAA NESDIS/CIMSS", "NOAA Fisheries/David Huff", "Courtesy of the Cooperative Science Centers", "NOAA via AP", "NOAA John Smith", "NASA, ESA", "John Smith"])
      expect(first(`${top(figure(credit))}${words}</div>`).picture, credit).toBeNull();
    expect(first(`${top(figure("NOAA").replace(/\(Image credit: NOAA\)/g, ""))}${words}</div>`).picture).toBeNull();
    // One caption names the agency, the other a photographer.
    expect(first(`${top(figure("NOAA").replace("(Image credit: NOAA)</span>", "(Image credit: Jane Doe)</span>"))}${words}</div>`).picture).toBeNull();
  });

  it("takes agencies' offices, and several agencies together", () => {
    for (const credit of ["NOAA Fisheries", "NOAA/NWS", "NOAA NESDIS", "NOAA and NASA", "NOAA Monterey Bay National Marine Sanctuary", "NOAA's National Weather Service", "U.S. Coast Guard", "USGS"])
      expect(first(`${top(figure(credit))}${words}</div>`).picture?.credit, credit).toBe(credit);
  });

  it("only loads pictures from the government's own sites", () => {
    const html = figure("NOAA").replaceAll("https://www.noaa.gov/", "https://noaa.gov.evil.example/");
    expect(first(`${top(html)}${words}</div>`).picture).toBeNull();
  });

  it("keeps pictures in the text where they stand, and drops the others with their captions", () => {
    const body = first(`${top(figure("Jo Doe/Getty Images", "lead"))}${words}${figure("NOAA")}<h2>Next</h2>${figure("NOAA/CIRA", "sat")}${words.replace("storm", "wind")}</div>`).body!;
    expect(body.map((b) => b.type)).toEqual(["p", "picture", "h", "p"]);
    expect(JSON.stringify(body)).not.toMatch(/Getty|CIRA|Download/);
  });

  it("knows a feed from the web page that took its place", () => {
    expect(isFeed('<?xml version="1.0"?>\n<rss version="2.0">')).toBe(true);
    expect(isFeed('<feed xmlns="http://www.w3.org/2005/Atom">')).toBe(true);
    expect(isFeed("<!doctype html><html><head>")).toBe(false);
  });
});

describe("pictures and events of our own stories", () => {
  const picture = { file: "a1b2c3", width: 1200, height: 817, alt: "A map.", caption: "The map.", credit: "NOAA/NWS Storm Prediction Center", creditUrl: "https://www.spc.noaa.gov/x.png", vars: { date: "2026-11-30" } };
  const story = (over: object) => ({ id: "s1", headline: "Severe storms likely in Texas Monday", dek: "", topic: "severe", region: "Texas", importance: 4, paragraphs: ["One.", "Two.", "Three."], published: "2026-11-30T16:43:00Z", sourceLinks: [], ...over });

  it("the first goes on top, the second into the text", () => {
    const [item] = ownStoryItems({ stories: [story({ pictures: [picture, { ...picture, file: "d4" }] })] });
    expect(item!.picture).toMatchObject({ src: "/api/news/pictures/a1b2c3-large.webp", medium: "/api/news/pictures/a1b2c3-medium.webp", small: "/api/news/pictures/a1b2c3-small.webp", width: 1200, height: 817, vars: { date: "2026-11-30" } });
    expect(item!.body!.map((b) => b.type)).toEqual(["p", "p", "picture", "p"]);
  });

  it("a story without one, or with a broken one, stays a story", () => {
    for (const pictures of [undefined, null, "x", [], [null], [{ ...picture, file: "../../etc" }], [{ ...picture, width: 0 }], [{ ...picture, credit: "" }]]) {
      const [item] = ownStoryItems({ stories: [story({ pictures })] });
      expect(item!.picture).toBeNull();
      expect(item!.body).toHaveLength(3);
    }
  });

  it("knows a story elsewhere about the same storm or fire, and never guesses", () => {
    const events = namedEvents({ stories: [story({ id: "old", published: "2026-11-29T00:00:00Z", events: ["storm:Ida"] }), story({ id: "new", events: ["storm:Ida", "fire:River Fire:Utah", "fire:Aspen Acres Fire:Colorado"] })] });
    expect(events.get("storm:Ida")).toBe("new");
    expect(namesEvent("Hurricane Ida kills 3 in Louisiana", "storm:Ida")).toBe(true);
    expect(namesEvent("Ida Grove cleans up after storm", "storm:Ida")).toBe(false);
    expect(namesEvent("Hurricane Idalia nears Florida", "storm:Ida")).toBe(false);
    expect(namesEvent("Homes burn as River Fire grows in Utah", "fire:River Fire:Utah")).toBe(true);
    expect(namesEvent("River Fire forces evacuations in Oregon", "fire:River Fire:Utah")).toBe(false);
    // Long names are taken more than once too: without the state nobody can say which fire it is.
    expect(namesEvent("Crews gain on Aspen Acres Fire", "fire:Aspen Acres Fire:Colorado")).toBe(false);
    expect(namesEvent("Crews gain on Colorado's Aspen Acres Fire", "fire:Aspen Acres Fire:Colorado")).toBe(true);
    expect(namesEvent("Cedar Creek Fire in Oregon grows to 20,000 acres", "fire:Cedar Creek Fire:Texas")).toBe(false);
    expect(namesEvent("Cedar Creek Fire in Oregon draws crews from Texas", "fire:Cedar Creek Fire:Texas")).toBe(false);
    expect(namesEvent("River Fire grows in West Virginia", "fire:River Fire:Virginia")).toBe(false);
    expect(namesEvent("River Fire grows in West Virginia", "fire:River Fire:West Virginia")).toBe(true);
    for (const body of ["Department", "Dept.", "District", "Protection District", "Station 4", "and Rescue", "Chief"])
      expect(namesEvent(`Aspen Acres Fire ${body} rescues family from flood in Colorado`, "fire:Aspen Acres Fire:Colorado"), body).toBe(false);
    expect(namedEvents(null).size).toBe(0);
  });
});

describe("the Weather Service's picture stories", () => {
  const office = { id: "nws-MPX-1", publisher: "NWS Twin Cities, MN", title: "Heavy snow tonight", paragraphs: ["Six to nine inches of snow."], published: "2026-11-30T10:00:00Z", ends: "2026-12-01T10:00:00Z", url: "https://www.weather.gov/mpx", picture: { file: "ab", width: 1200, height: 675, alt: "A snow map.", caption: null, credit: "National Weather Service", creditUrl: null } };
  it("are read here, with the picture and a link to the office", () => {
    expect(officeStoryItems({ offices: [office] })[0]).toMatchObject({ title: "Heavy snow tonight", source: "nws", publisher: "NWS Twin Cities, MN", summary: "Six to nine inches of snow.", topics: ["winter"], picture: { src: "/api/news/pictures/ab-large.webp" }, ends: "2026-12-01T10:00:00.000Z" });
  });
  it("are left out when anything about them is off", () => {
    for (const over of [{ id: "a/b" }, { url: "https://evil.example/" }, { published: "x" }, { ends: "" }, { paragraphs: [] }]) expect(officeStoryItems({ offices: [{ ...office, ...over }] })).toEqual([]);
    expect(officeStoryItems({})).toEqual([]);
  });
});

describe("places in the list", () => {
  const NOW = Date.parse("2026-11-30T12:00:00Z");
  const at = (i: number) => new Date(NOW - (i + 1) * 60_000).toISOString();
  const unlike = (k: string, i: number) => `${k}alpha${i} ${k}bravo${i} ${k}charlie${i} ${k}delta${i}`;
  const own = (n: number): NewsItem[] => Array.from({ length: n }, (_, i) => ({ id: `o${i}`, title: unlike("o", i), url: `https://o.example/${i}`, published: at(i), publisher: "Storm Central", source: "stormcentral", summary: null, topics: [], body: [{ type: "p", text: "x" }], picture: null }));
  const raw = (k: string, n: number, title = (i: number) => unlike(k, i)): RawNewsItem[] => Array.from({ length: n }, (_, i) => ({ title: title(i), url: `https://${k}.example/${i}`, published: at(i + 500), publisher: null, summary: "A winter storm.", body: null, picture: null }));
  const src = (id: string) => NEWS_SOURCES.find((s) => s.id === id)!;
  const count = (items: NewsItem[], id: string) => items.filter((i) => i.source === id).length;

  it("a week of our own stories leaves room for official ones and for news that's elsewhere", () => {
    const out = mergeNews([{ source: src("google"), items: raw("g", 40) }, { source: src("nasa"), items: raw("n", 40) }], NOW, own(60));
    expect(out).toHaveLength(MAX_ITEMS);
    expect(count(out, "google")).toBe(12);
    expect(count(out, "nasa")).toBe(18);
    expect(count(out, "stormcentral")).toBe(30);
    // Still newest first, whoever wrote it.
    expect(out.map((i) => i.published)).toEqual(out.map((i) => i.published).sort().reverse());
  });

  it("news of damage and deaths keeps its place over newer headlines", () => {
    const items = [...raw("g", 30), ...raw("h", 1, () => "Tornado kills two in Oklahoma")].map((i) => (i.title.startsWith("Tornado") ? { ...i, published: at(5000) } : i));
    expect(mergeNews([{ source: src("google"), items }], NOW, own(60)).some((i) => i.title === "Tornado kills two in Oklahoma")).toBe(true);
  });

  it("with little of our own to read, more of what's elsewhere fills the list", () => {
    expect(count(mergeNews([{ source: src("google"), items: raw("g", 40) }], NOW, own(3)), "google")).toBe(27);
  });

  it("drops trial pages and forecasts that are over", () => {
    const official = (ends: string): NewsItem => ({ ...own(1)[0]!, id: ends, title: unlike("f", 1), source: "nws", ends });
    const test = raw("t", 1, () => "Test NOAA storm News Item");
    expect(mergeNews([{ source: src("noaa"), items: test }], NOW, [], { official: [official("2026-11-30T11:00:00Z")] })).toEqual([]);
    expect(mergeNews([], NOW, [], { official: [official("2026-11-30T13:00:00Z")] })).toHaveLength(1);
  });

  it("points from an outlet's story to ours about the same storm", () => {
    const items = raw("g", 1, () => "Hurricane Ida kills 3 in Louisiana");
    expect(mergeNews([{ source: src("google"), items }], NOW, [], { events: new Map([["storm:Ida", "s1"]]) })[0]!.ours).toBe("s1");
  });
});

describe("one story by its address", () => {
  const NOW = Date.parse("2026-11-30T12:00:00Z");
  const word = (i: number) => `${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`;
  const story = (i: number, published = NOW - i * 3 * 3_600_000) => ({ id: `story-${i}`, headline: `Alpha${word(i)} bravo${word(i)} charlie${word(i)} delta${word(i)}`, dek: "Rain.", paragraphs: ["Rain fell."], topic: "flood", published: new Date(published).toISOString(), sourceLinks: [] });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("is found as long as it exists, also when the list has no place for it", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    vi.resetModules();
    // A busy week: 55 of our own, the last one 6.75 days old, and plenty from everyone else.
    const nasa = Array.from({ length: 40 }, (_, i) => `<item><title>Golf${word(i)} hotel${word(i)} india${word(i)} juliet${word(i)} storm</title><link>https://science.nasa.gov/${i}</link><description>A winter storm seen from space by a satellite.</description><pubDate>${new Date(NOW - i * 60_000).toUTCString()}</pubDate></item>`).join("");
    const stories = [...Array.from({ length: 55 }, (_, i) => story(i)), story(99, NOW - 8 * 86_400_000)];
    vi.stubGlobal("fetch", async (url: string | URL) => (String(url).includes("stories.json") ? Response.json({ stories }) : new Response(String(url).includes("nasa.gov") ? `<rss version="2.0"><channel><title>x</title>${nasa}</channel></rss>` : "", { status: String(url).includes("nasa.gov") ? 200 : 503 })));
    const { newsFeed } = await import("./news");
    const list = (await newsFeed.load(new URLSearchParams())) as { items: NewsItem[] };
    const one = async (id: string) => ((await newsFeed.load(new URLSearchParams({ id }))) as { item: NewsItem | null }).item;
    expect(list.items).toHaveLength(MAX_ITEMS);
    expect(list.items.some((i) => i.id === "story-54")).toBe(false);
    expect(await one("story-54")).toMatchObject({ id: "story-54", body: [{ type: "p", text: "Rain fell." }] });
    expect(await one("story-0")).toEqual(list.items.find((i) => i.id === "story-0"));
    // Over a week old, and never there.
    expect(await one("story-99")).toBeNull();
    expect(await one("nothing")).toBeNull();
  });
});

describe("the Storm Prediction Center's outlook", () => {
  const feed = (risk: string) => `<rss version="2.0"><channel><item><title>SPC Tornado Watch 736</title><description><![CDATA[<pre>x</pre>]]></description></item>
<item><link>https://www.spc.noaa.gov/products/outlook/day1otlk_2000.html</link><title>SPC Nov 30, 2026 2000 UTC Day 1 Convective Outlook</title><description>SPC 2000Z Day 1 Outlook
<![CDATA[<br /><a href="https://www.spc.noaa.gov/products/outlook/day1otlk.html"><img src="https://www.spc.noaa.gov/products/outlook/day1otlk.png" /></a><pre>
Day 1 Convective Outlook
NWS Storm Prediction Center Norman OK
0159 PM CST Mon Nov 30 2026

Valid 302000Z - 011200Z

...THERE IS ${risk} RISK OF SEVERE THUNDERSTORMS ACROSS THE
SOUTHERN PLAINS...

...SUMMARY...
Scattered severe storms are expected this evening. Large hail, damaging
gusts &amp; a few tornadoes are possible.

...Southern Plains..
Dewpoints in the mid 60s F and strong shear will support supercells, with hail over 2 inches
the main threat. Storms should weaken after midnight as the boundary layer cools.

..Smith/Jones.. 11/30/2026
</pre>]]></description><pubDate>Mon, 30 Nov 2026 19:59:00 +0000</pubDate></item></channel></rss>`;

  it("is shown whole, in the forecasters' words, with the map kept for that hour", () => {
    const item = spcOutlook(feed("AN ENHANCED"))!;
    expect(item).toMatchObject({
      id: "spc-day1-20261130",
      title: "Severe storm outlook for Monday: enhanced risk, level 3 of 5",
      url: "https://www.spc.noaa.gov/products/outlook/archive/2026/day1otlk_20261130_2000.html",
      published: "2026-11-30T19:59:00.000Z",
      ends: "2026-12-01T12:00:00.000Z",
      summary: "Scattered severe storms are expected this evening. Large hail, damaging gusts & a few tornadoes are possible.",
      picture: { src: "https://www.spc.noaa.gov/products/outlook/archive/2026/day1otlk_20261130_2000_prt.png", vars: { date: "2026-11-30", risk: "Enhanced (3 of 5)" } },
    });
    expect(item.body!.map((b) => b.type)).toEqual(["p", "h", "p", "h", "p"]);
    expect(JSON.stringify(item.body)).not.toMatch(/Smith/);
  });

  it("keeps its address when the day's next one comes out, the night's too", () => {
    const night = feed("A SLIGHT").replace("Valid 302000Z", "Valid 010100Z").replace("Mon, 30 Nov 2026 19:59:00", "Tue, 01 Dec 2026 00:58:00");
    expect(spcOutlook(night)!.id).toBe("spc-day1-20261130");
    const next = feed("A SLIGHT").replace("Valid 302000Z - 011200Z", "Valid 011200Z - 021200Z").replace("Mon, 30 Nov 2026 19:59:00", "Tue, 01 Dec 2026 05:58:00");
    expect(spcOutlook(next)!.id).toBe("spc-day1-20261201");
  });

  it("stays out on quiet days and when the feed changes", () => {
    expect(spcOutlook(feed("A MARGINAL"))).toBeNull();
    expect(spcOutlook("<rss></rss>")).toBeNull();
    expect(spcOutlook(feed("A SLIGHT").replace("Valid 302000Z", "Valid soon"))).toBeNull();
  });
});
