import { describe, expect, it } from "vitest";
import { mergeNews, MAX_ITEMS, NEWS_SOURCES, sameStory, topicsOf } from "./news";
import { articleBlocks, decodeEntities, parseNewsFeed, safeUrl, type RawNewsItem } from "./news-parse";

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

  it("reads Atom, taking the page link rather than the self link", () => {
    expect(parseNewsFeed(ATOM)).toEqual([
      {
        title: "Smoke from Canadian wildfires drifts south",
        url: "https://example.org/smoke",
        published: "2026-11-27T12:00:00.000Z",
        publisher: null,
        summary: "Satellites tracked a plume of smoke from fires in Alberta as it spread across the northern Plains and the Great Lakes.",
        body: null,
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
  const item = (over: Partial<RawNewsItem>): RawNewsItem => ({ title: "Storms hit Texas", url: "https://a.example/1", published: "2026-11-29T12:00:00Z", publisher: null, summary: null, body: null, ...over });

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
    const many = Array.from({ length: MAX_ITEMS + 20 }, (_, i) => item({ title: `alpha${i} bravo${i} charlie${i} delta${i}`, url: `https://a.example/${i}` }));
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
    expect(blocks[1]!.text).toBe("What's next");
    expect(blocks[3]!.text).toBe("Check weather.gov.");
    expect(blocks[4]!.text).toBe("Follow NWS on Bluesky.");
    expect(blocks.some((b) => /Getty|fall weather/.test(b.text))).toBe(false);
  });

  it("calls a short text a teaser, not the article", () => {
    expect(articleBlocks(para(3))).toBeNull();
    expect(articleBlocks(`&lt;p&gt;${"Escaped HTML paragraphs count too. ".repeat(40)}&lt;/p&gt;`)).toHaveLength(1);
  });

  it("serves the full text only for public-domain sources", () => {
    const NOW = Date.parse("2026-11-30T12:00:00Z");
    const body = [{ type: "p" as const, text: "Full text." }];
    const raw = (url: string): RawNewsItem => ({ title: `Storm story ${url}`, url, published: "2026-11-29T12:00:00Z", publisher: null, summary: null, body });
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

describe("Storm Central's own stories", async () => {
  const { ownStoryItems } = await import("./news");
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
    const out = mergeNews([{ source: google, items: [{ title: "Rare high flash flood risk for Southern California coast Tuesday - KTLA", url: "https://ktla.example/1", published: "2026-11-30T18:00:00Z", publisher: "KTLA", summary: null, body: null }] }], NOW, own);
    expect(out.map((i) => i.publisher)).toEqual(["Storm Central"]);
  });
});
