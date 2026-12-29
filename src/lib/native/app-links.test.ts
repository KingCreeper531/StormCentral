import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { followAppLinks, LINK_HOSTS, linkedPage } from "./app-links";

const root = path.resolve(import.meta.dirname, "../../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

const plugin = vi.hoisted(() => ({ addListener: vi.fn() }));
vi.mock("@capacitor/app", () => ({ App: plugin }));
afterEach(() => vi.unstubAllGlobals());

describe("links that open the Android app", () => {
  it("are the website's and its backup's, in the manifest as here", () => {
    const filter = /<intent-filter android:autoVerify="true">([\s\S]*?)<\/intent-filter>/.exec(read("android/app/src/main/AndroidManifest.xml"))?.[1] ?? "";
    const hosts = [...filter.matchAll(/android:scheme="https" android:host="([^"]+)"/g)].map((m) => m[1]);
    expect(hosts).toEqual(LINK_HOSTS);
    expect(hosts).toContain("app.stormcentralwx.com");
  });

  it("are those to every page, and none to /api/: that's the browser's, as Google leads back there", () => {
    const filter = /<intent-filter android:autoVerify="true">([\s\S]*?)<\/intent-filter>/.exec(read("android/app/src/main/AndroidManifest.xml"))![1]!;
    const prefixes = [...filter.matchAll(/android:pathPrefix="([^"]+)"/g)].map((m) => m[1]!);
    const whole = [...filter.matchAll(/android:path="([^"]*)"/g)].map((m) => m[1]!);
    expect(filter.match(/android:path/g)).toHaveLength(prefixes.length + whole.length);
    const opens = (page: string) => whole.includes(page) || prefixes.some((p) => page.startsWith(p));
    const folders = readdirSync(path.join(root, "src/app"), { withFileTypes: true }).filter((f) => f.isDirectory() && f.name !== "api");
    expect(folders.length).toBeGreaterThan(15);
    for (const page of ["", "/", "/radar", ...folders.map((f) => `/${f.name}`)]) expect([page, opens(page)]).toEqual([page, true]);
    for (const other of ["/api", "/api/", "/api/auth/google/callback", "/api/media/1"]) expect([other, opens(other)]).toEqual([other, false]);
  });

  it("are vouched for by the file Android asks the site for", () => {
    const [statement, ...more] = JSON.parse(read("public/.well-known/assetlinks.json"));
    expect(more).toEqual([]);
    expect(statement.relation).toContain("delegate_permission/common.handle_all_urls");
    expect(read("android/app/build.gradle")).toContain(`applicationId "${statement.target.package_name}"`);
    for (const print of statement.target.sha256_cert_fingerprints) expect(print).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });
});

describe("linkedPage", () => {
  it("keeps the whole address of a page", () => {
    expect(linkedPage("https://app.stormcentralwx.com/reset-password?token=abc")).toBe("/reset-password?token=abc");
    expect(linkedPage("https://app.stormcentralwx.com/?mode=severe&lat=35.2&lon=-97.4#x")).toBe("/?mode=severe&lat=35.2&lon=-97.4#x");
    expect(linkedPage("https://storm-central-pi.vercel.app/community")).toBe("/community");
  });

  it("goes nowhere for the bare address, other sites, and what isn't a page", () => {
    for (const link of [
      "https://app.stormcentralwx.com",
      "https://app.stormcentralwx.com/",
      "http://app.stormcentralwx.com/alerts",
      "https://app.stormcentralwx.com.example.com/alerts",
      "https://example.com/alerts",
      "https://app.stormcentralwx.com//example.com/alerts",
      "https://app.stormcentralwx.com/\\example.com",
      "https://app.stormcentralwx.com/api/media/1",
      "javascript:alert(1)",
      "nonsense",
    ])
      expect(linkedPage(link), link).toBeNull();
  });
});

it("leads /radar, which people write by hand, to Radar with its place", () => {
  expect(linkedPage("https://app.stormcentralwx.com/radar")).toBe("/?mode=severe");
  expect(linkedPage("https://app.stormcentralwx.com/radar?lat=44.9778&lon=-93.265&name=Minneapolis%2C%20MN")).toBe("/?lat=44.9778&lon=-93.265&name=Minneapolis%2C+MN&mode=severe");
  expect(linkedPage("https://app.stormcentralwx.com/radar-scores")).toBe("/radar-scores");
});

describe("followAppLinks", () => {
  it("does nothing outside the app, and goes to each link's page inside it", async () => {
    const go = vi.fn();
    vi.stubGlobal("window", {});
    await followAppLinks(go);
    expect(plugin.addListener).not.toHaveBeenCalled();

    vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true } });
    await followAppLinks(go);
    await followAppLinks(go); // React's development mode asks twice
    expect(plugin.addListener).toHaveBeenCalledTimes(1);
    const [event, opened] = plugin.addListener.mock.calls[0]!;
    expect(event).toBe("appUrlOpen");
    opened({ url: "https://app.stormcentralwx.com/" });
    expect(go).not.toHaveBeenCalled();
    opened({ url: "https://app.stormcentralwx.com/alerts" });
    expect(go.mock.calls).toEqual([["/alerts"]]);
  });
});
