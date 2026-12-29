import { expect, it } from "vitest";
import { BR_HEIGHT, BR_WIDTH, toBrazil } from "@/lib/radar/own/brazil";
import { CLEAR, levelOf, UNSEEN } from "@/lib/radar/own/levels";
import { BRAZIL, BRAZIL_SITES, lay, newestScans, readScan } from "./brazil";

const T = Date.UTC(2026, 11, 28, 20, 0);
const item = (site: string, minutes: number, assets: object) => {
  const [owner, radar] = site.split("/") as [string, string];
  return { properties: { owner, radar, datetime: new Date(T - minutes * 60_000).toISOString() }, assets };
};
const plain = (n: number) => ({ cappi3km: { href: `https://data.inpe.br/plain/${n}.nc`, "bdc:size": 1009052 } });

/** Made up, in the shape of the old kind of file: 500 by 500 numbers from the south, 40 dBZ in 20 by 20 km, 100 km north of the radar. */
function plainFile(): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(1_009_052);
  const v = new DataView(bytes.buffer);
  v.setUint32(0, 0x43444602);
  // Round the radar of Gama, a kilometer apart.
  for (let i = 0; i < 500; i++) {
    v.setFloat64(9052 - 8 - 8000 + i * 8, -48.03 + ((i - 249.5) * 1) / (111.32 * Math.cos((15.95 * Math.PI) / 180)));
    v.setFloat64(9052 - 8 - 4000 + i * 8, -15.95 + (i - 249.5) / 110.6);
  }
  for (let y = 0; y < 500; y++) for (let x = 0; x < 500; x++) v.setFloat32(9052 + (y * 500 + x) * 4, y >= 340 && y < 360 && x >= 240 && x < 260 ? 40 : -9999.9);
  return bytes;
}

it("takes each radar's newest scan, the smaller of its files, and nothing else", () => {
  const small = { cappi15l: { href: "https://data.inpe.br/15/a.nc", "bdc:size": 90_000 }, ...plain(1) };
  const large = { cappi15l: { href: "https://data.inpe.br/15/b.nc", "bdc:size": 5_000_000 }, ...plain(2) };
  const got = newestScans([
    item("decea/gama", 10, plain(9)),
    item("decea/gama", 0, small),
    item("decea/cangucu", 5, large),
    item("sipam/manaus", 0, { thumbnail: { href: "https://data.inpe.br/m.png" } }),
    item("somebody/else", 0, plain(3)),
    item("cemaden/salvador", 0, { cappi3km: { href: "https://example.com/x.nc" } }),
  ]);
  expect(got).toEqual([
    { site: "decea/gama", url: "https://data.inpe.br/15/a.nc", packed: true },
    { site: "decea/cangucu", url: "https://data.inpe.br/plain/2.nc", packed: false },
  ]);
});

it("lays a scan where it belongs: its echo north of the radar, dry around it, unseen past its reach", async () => {
  const scan = await readScan(plainFile(), false);
  const px = new Uint8Array(BR_WIDTH * BR_HEIGHT);
  const gama = BRAZIL_SITES["decea/gama"];
  lay(scan, gama.km, px);
  const at = (lat: number, lon: number) => {
    const [x, y] = toBrazil(lat, lon) as [number, number];
    return px[Math.floor(y) * BR_WIDTH + Math.floor(x)];
  };
  const deg = (km: number) => km / 110.6;
  expect([at(gama.lat + deg(100), gama.lon), at(gama.lat - deg(100), gama.lon), at(gama.lat + deg(150), gama.lon), at(gama.lat + deg(245), gama.lon)]).toEqual([levelOf(40), CLEAR, CLEAR, UNSEEN]);
  // A radar that sees less far: past that it's unseen, but for an echo.
  px.fill(UNSEEN);
  lay(scan, 90, px);
  expect([at(gama.lat + deg(100), gama.lon), at(gama.lat - deg(80), gama.lon), at(gama.lat - deg(100), gama.lon)]).toEqual([levelOf(40), CLEAR, UNSEEN]);
  await expect(readScan(new Uint8Array(2000), false)).rejects.toThrow();
});

it("makes a picture of what can be had, and none of nothing", async () => {
  const asked: string[] = [];
  const get = (items: object[]) => async (url: string) => {
    asked.push(url);
    if (url.includes("/items?")) return new TextEncoder().encode(JSON.stringify({ features: items }));
    if (url.endsWith("/2.nc")) throw new Error("gone");
    return plainFile();
  };
  const px = () => new Uint8Array(BR_WIDTH * BR_HEIGHT);
  const radars = await BRAZIL.read(T, px(), get([item("decea/gama", 0, plain(1)), item("decea/saoroque", 0, plain(1)), item("cemaden/salvador", 0, plain(1)), item("inea/macae", 5, plain(2))]));
  expect(radars).toEqual([toBrazil(-15.95, -48.03), toBrazil(-23.57, -47.1), toBrazil(-12.88, -38.32)]);
  // Half of them gone: rather none for now.
  await expect(BRAZIL.read(T, px(), get([item("decea/gama", 0, plain(1)), item("inea/macae", 5, plain(2))]))).rejects.toThrow("most of");
  expect(decodeURIComponent(asked[0]!)).toContain("datetime=2026-12-28T19:45:00Z/2026-12-28T20:00:00Z");
  await expect(BRAZIL.read(T, px(), get([]))).rejects.toThrow("most of");
});

it("offers a moment only when most of the working radars are in it, and stays with the one before while the catalogue stands still", async () => {
  const now = T + 25 * 60_000;
  const all = ["decea/gama", "decea/saoroque", "inea/macae", "sdcsc/chapeco"];
  const list = async (items: object[]) => {
    const times = await BRAZIL.list(now, T - 60 * 60_000, async () => new TextEncoder().encode(JSON.stringify({ features: items })));
    return [new Date(Math.max(...times)).toISOString().slice(11, 16), new Date(Math.min(...times)).toISOString().slice(11, 16)];
  };
  expect(await list(all.map((s) => item(s, 0, plain(1))))).toEqual(["20:00", "19:00"]);
  // Three of four are in it.
  expect(await list([...all.slice(1).map((s) => item(s, 5, plain(1))), item(all[0]!, 40, plain(1))])).toEqual(["20:00", "19:00"]);
  // One new scan, the others from half an hour before.
  expect(await list([item(all[0]!, 0, plain(1)), ...all.map((s) => item(s, 30, plain(1)))])).toEqual(["19:40", "19:00"]);
  // Nothing for over an hour: nothing to show.
  await expect(list(all.map((s) => item(s, 60, plain(1))))).rejects.toThrow("no radar");
  await expect(list([])).rejects.toThrow("no radar");
});
