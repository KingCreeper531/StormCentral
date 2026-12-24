import { describe, expect, it, vi } from "vitest";
import "../i18n/all";
import { setTimePrefs } from "../clock";
import { translator } from "../i18n/core";
import { ES } from "../i18n/es";
import { governmentCredit, officialPictureUrl, PICTURE_WORDS, pictureText, pictureUrl, RISK_WORDS } from "./news-pictures";

/** The device's time zone, wherever the tests run. */
vi.hoisted(() => void (process.env.TZ = "America/Chicago"));

describe("whose picture it is", () => {
  it("needs a credit that names the government and nobody else", () => {
    expect(governmentCredit("NOAA/NWS Storm Prediction Center")).toBe(true);
    expect(governmentCredit("National Weather Service")).toBe(true);
    expect(governmentCredit("NASA Earth Observatory")).toBe(true);
    for (const c of [null, "", " / ", "NOAAonline", "NOAA photo by Jane Doe", "NOAA Sea Grant", "University of Iowa", "NOAA/Planet Labs", "European Space Agency"]) expect(governmentCredit(c), String(c)).toBe(false);
  });

  it("takes one word after the agency only when it's one of its offices", () => {
    for (const c of ["NOAA CIRA", "NOAA-CIRA", "NOAA CIMSS", "NASA ESA", "NASA-ESA", "NOAA Shutterstock", "NOAA iStock", "NOAA AP", "NASA/JPL-Caltech", "NOAA Smith"]) expect(governmentCredit(c), c).toBe(false);
    for (const c of ["NOAA Fisheries", "NOAA Satellites", "NOAA NESDIS", "NASA Goddard", "USGS HVO", "NOAA's Fisheries"]) expect(governmentCredit(c), c).toBe(true);
  });

  it("only takes https addresses on the government's sites", () => {
    expect(officialPictureUrl("https://www.spc.noaa.gov/a.png")).toBe("https://www.spc.noaa.gov/a.png");
    for (const u of [null, "", "http://www.noaa.gov/a.png", "https://noaa.gov.evil.example/a.png", "https://evilnoaa.gov/a.png", "https://noaa.gov:8443/a.png", "https://a:b@www.noaa.gov/a.png", "javascript:alert(1)", "/a.png"]) expect(officialPictureUrl(u), String(u)).toBeNull();
  });

  it("the phone app asks the hosted server for ours", () => {
    expect(pictureUrl("/api/news/pictures/a-large.webp")).toBe("/api/news/pictures/a-large.webp");
    expect(pictureUrl("/api/news/pictures/a-large.webp", true)).toBe("https://app.stormcentralwx.com/api/news/pictures/a-large.webp");
    expect(pictureUrl("https://www.noaa.gov/a.png", true)).toBe("https://www.noaa.gov/a.png");
  });
});

describe("the words under our maps", () => {
  const es = translator("es");
  it("fill in the day and the risk", () => {
    const vars = { date: "2026-12-23", risk: "Slight (2 of 5)" };
    expect(pictureText(PICTURE_WORDS.severe.caption, vars)).toBe("Where severe storms were forecast for Wednesday, December 23. The darker and redder the area, the higher the risk.");
    expect(pictureText(PICTURE_WORDS.severe.alt, vars, es)).toMatch(/miércoles, 23 de diciembre.*Ligero \(2 de 5\)/);
    expect(pictureText("A holiday card.", undefined, es)).toBe("A holiday card.");
  });

  it("say the hour by the clock the reader chose", () => {
    const vars = { time: "2026-12-23T21:30:00Z" };
    setTimePrefs({ clock: "24" });
    expect(pictureText(PICTURE_WORDS.radar.caption, vars)).toMatch(/December 23 at 15:30 /);
    setTimePrefs({ clock: "12" });
    expect(pictureText(PICTURE_WORDS.radar.caption, vars)).toMatch(/December 23 at 3:30.PM /);
    setTimePrefs({ clock: "auto" });
  });

  it("are all in Spanish too", () => {
    for (const words of [...Object.values(PICTURE_WORDS).flatMap((w) => [w.alt, w.caption]), ...RISK_WORDS]) expect(ES[words], words).toBeTruthy();
  });
});
