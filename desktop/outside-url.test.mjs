import { describe, expect, it } from "vitest";
import { addressParts, barColors, outsideUrl, parseOutsideRequest, screenRequest } from "./outside-url.mjs";

describe("outsideUrl", () => {
  it("takes https addresses, and makes a plain http one https", () => {
    expect(outsideUrl("https://www.khou.com/article/1?x=1#a")).toBe("https://www.khou.com/article/1?x=1#a");
    expect(outsideUrl("http://www.khou.com/article/1")).toBe("https://www.khou.com/article/1");
  });
  it("refuses everything else", () => {
    for (const url of ["javascript:alert(1)", "file:///etc/passwd", "data:text/html,x", "stormcentral://x", "http://www.khou.com:8080/", "https://user:pw@www.khou.com/", "mailto:a@example.com", "not a url", "", null, 7, {}]) expect(outsideUrl(url), String(url)).toBeNull();
  });
  it("refuses this computer and the home network", () => {
    for (const host of ["localhost", "app.localhost", "127.0.0.1", "127.1", "0.0.0.0", "10.0.0.4", "172.16.0.1", "172.31.255.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "[::1]", "[::]", "[fe80::1]", "[fd00::1]", "[::ffff:127.0.0.1]", "router", "printer.local", "nas.home.arpa", "x.internal"]) expect(outsideUrl(`https://${host}/`), host).toBeNull();
    for (const host of ["172.32.0.1", "11.0.0.1", "8.8.8.8", "fdic.gov", "[2606:4700::1111]", "localhost.example.com"]) expect(outsideUrl(`https://${host}/`), host).not.toBeNull();
  });
});

describe("screenRequest", () => {
  it("lets the page load from https", () => {
    expect(screenRequest("https://cdn.example.com/a.js", "script")).toEqual({});
    expect(screenRequest("wss://live.example.com/", "webSocket")).toEqual({});
    expect(screenRequest("data:image/png;base64,AA", "image")).toEqual({});
    expect(screenRequest("blob:https://example.com/1", "media")).toEqual({});
  });
  it("moves a page without https to https, and stops its files", () => {
    expect(screenRequest("http://example.com/a", "mainFrame")).toEqual({ redirectURL: "https://example.com/a" });
    expect(screenRequest("http://example.com/a.js", "script")).toEqual({ cancel: true });
  });
  it("keeps it away from the app's own server, this computer and the home network", () => {
    for (const url of ["http://127.0.0.1:3111/api/account", "http://localhost:3111/", "ws://127.0.0.1:3111/", "https://192.168.1.1/", "file:///etc/passwd", "chrome://settings", "devtools://x"]) for (const type of ["mainFrame", "subFrame", "xhr", "webSocket", "image"]) expect(screenRequest(url, type), url).toEqual({ cancel: true });
  });
});

describe("addressParts", () => {
  it("sets the site apart from the rest", () => {
    expect(addressParts("https://www.khou.com/article/1?x=1")).toEqual({ host: "www.khou.com", rest: "/article/1?x=1" });
    expect(addressParts("https://www.khou.com/")).toEqual({ host: "www.khou.com", rest: "" });
  });
  it("spells out a look-alike name", () => {
    expect(addressParts("https://kh\u043Eu.com/").host).toMatch(/^xn--/);
  });
});

describe("parseOutsideRequest", () => {
  it("copies what it knows and ignores the rest", () => {
    expect(parseOutsideRequest({ url: "https://www.khou.com/a", bar: "#101C34", lang: "es", preload: "x" })).toEqual({ url: "https://www.khou.com/a", bar: "#101C34", lang: "es" });
    expect(parseOutsideRequest({ url: "https://www.khou.com/a", bar: "red;}</style>", lang: "xx" })).toEqual({ url: "https://www.khou.com/a", bar: null, lang: "en" });
    for (const bad of [null, "https://www.khou.com/", {}, { url: "file:///x" }]) expect(parseOutsideRequest(bad)).toBeNull();
  });
});

describe("barColors", () => {
  it("writes light on dark and dark on light", () => {
    expect(barColors("#101c34").ink).toBe("#ffffff");
    expect(barColors("#f4f1e8").ink).toBe("#14171c");
    expect(barColors(null).back).toBe("#101c34");
  });
});
