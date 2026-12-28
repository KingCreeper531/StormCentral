/**
 * The network as the emulator sees it (.github/workflows/android-seen.yml): a proxy that passes everything on, but for two
 * addresses. The app's own site is this version's server on the same machine, and the National Weather Service's list of
 * alerts has what `set` asked for, so the app's own checks find a warning and tell of it.
 *
 * Only a build made there trusts its certificate: prepare.sh puts it into the debug build, and nothing of it is in the
 * repository or in any build people get.
 */
import { readFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import tls from "node:tls";

const [KEYS, SITE, SERVER = "http://127.0.0.1:3000", PORT = "8899"] = [process.env.KEYS, process.env.SITE_HOST, process.env.SERVER, process.env.PORT];
const NWS = "api.weather.gov";

let on = [];
/** Each warning set is a new one, with a number of its own: one that was over and comes again under its old number isn't news. */
let number = 0;
/** As the service writes them, by the place's own clock: "2026-12-25T08:57:00-06:00". Notifications go by the offset written there. */
const at = (min) => {
  const t = Math.floor(Date.now() / 60_000 + min) * 60_000;
  const [, sign, h] = /GMT([+-])(\d\d)/.exec(new Date(t).toLocaleString("en-US", { timeZone: "America/Chicago", timeZoneName: "longOffset" }));
  return new Date(t + (sign === "-" ? -1 : 1) * Number(h) * 3_600_000).toISOString().replace(".000Z", `${sign}${h}:00`);
};
const day = (iso) => new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric" });
const said = (iso) => `${day(iso)} at ${clock(iso).replace(" ", "")}`;
const box = (d) => ({ type: "Polygon", coordinates: [[[-97.44 - d, 35.22 - d], [-97.44 + d, 35.22 - d], [-97.44 + d, 35.22 + d], [-97.44 - d, 35.22 + d], [-97.44 - d, 35.22 - d]]] });
const clock = (iso) => new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit", timeZoneName: "short" });

/** Made up, in the form and the words the service uses. The times are those of the run. */
const ALERTS = {
  tornado: () => {
    const [sent, ends] = [at(-1), at(34)];
    return {
      event: "Tornado Warning", sent, ends, severity: "Extreme", urgency: "Immediate", certainty: "Observed", geometry: box(0.12), code: "TO.W", area: "Cleveland, OK",
      description: `TORNOR\n\nThe National Weather Service in Norman has issued a\n\n* Tornado Warning for...\nCentral Cleveland County in central Oklahoma...\n\n* Until ${clock(ends)}.\n\n* At ${clock(sent)}, a severe thunderstorm capable of producing a tornado\nwas located over Newcastle, moving east at 35 mph.\n\nHAZARD...Tornado and quarter size hail.\n\nSOURCE...Radar indicated rotation.\n\nIMPACT...Flying debris will be dangerous to those caught without\nshelter. Mobile homes will be damaged or destroyed.\n\n* This dangerous storm will be near...\nNorman around ${clock(at(9))}.`,
      instruction: "TAKE COVER NOW! Move to a basement or an interior room on the lowest\nfloor of a sturdy building. Avoid windows. If you are outdoors, in a\nmobile home, or in a vehicle, move to the closest substantial shelter\nand protect yourself from flying debris.",
      parameters: { tornadoDetection: ["RADAR INDICATED"], maxHailSize: ["1.00"], eventMotionDescription: [`${sent}...storm...270DEG...30KT...35.24,-97.6`] },
    };
  },
  flood: () => {
    const [sent, ends] = [at(-3), at(60 * 26)];
    return {
      event: "Flood Warning", sent, ends, severity: "Severe", urgency: "Expected", certainty: "Likely", geometry: box(0.2), code: "FL.W", area: "Cleveland, OK; McClain, OK",
      description: "...The Flood Warning continues for the following rivers in Oklahoma...\n\nCanadian River At Purcell affecting McClain and Cleveland Counties.\n\n* WHAT...Moderate flooding is occurring and moderate flooding is\nforecast.\n\n* WHERE...Canadian River at Purcell.\n\n* WHEN...Until tomorrow afternoon.\n\n* IMPACTS...At 12.0 feet, Moderate flooding occurs. Farmland and some\ncounty roads along the river are under water.\n\n* ADDITIONAL DETAILS...\n- At 6:45 AM the stage was 12.3 feet.\n- Forecast...The river is expected to crest at 12.9 feet this evening.\n- Flood stage is 9.0 feet.",
      instruction: "Turn around, don't drown when encountering flooded roads. Most flood\ndeaths occur in vehicles.",
      parameters: {},
    };
  },
};
function feature(kind) {
  const { geometry, code, area, parameters, ...p } = ALERTS[kind]();
  const id = `urn:oid:2.49.0.1.840.0.0000000000000000000000000000000000000000.${String(number).padStart(3, "0")}${kind === "tornado" ? 1 : 2}.1`;
  const stamp = (iso) => new Date(iso).toISOString().replace(/[-:]/g, "").slice(2, 13) + "Z";
  return {
    id: `https://${NWS}/alerts/${id}`, type: "Feature", geometry,
    properties: {
      "@id": `https://${NWS}/alerts/${id}`, "@type": "wx:Alert", id, areaDesc: area, geocode: { SAME: ["040027"], UGC: ["OKC027"] }, affectedZones: [`https://${NWS}/zones/county/OKC027`], references: [],
      effective: p.sent, onset: p.sent, expires: p.ends, status: "Actual", messageType: "Alert", category: "Met", sender: "w-nws.webmaster@noaa.gov", senderName: "NWS Norman OK", response: "Shelter",
      headline: `${p.event} issued ${said(p.sent)} until ${said(p.ends)} by NWS Norman OK`, ...p, parameters: { VTEC: [`/O.NEW.KOUN.${code}.${String(number).padStart(4, "0")}.${stamp(p.sent)}-${stamp(p.ends)}/`], ...parameters },
    },
  };
}
const list = () => JSON.stringify({ "@context": [], type: "FeatureCollection", features: on.filter((k) => k in ALERTS).map(feature), title: "Current watches, warnings, and advisories", updated: at(0) });

const pass = (base, req, res, host) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", async () => {
    try {
      const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !["connection", "proxy-connection", "accept-encoding", "content-length", "transfer-encoding", "host"].includes(k)));
      const r = await fetch(base + req.url, { method: req.method, headers: host ? { ...headers, "x-forwarded-host": host, "x-forwarded-proto": "https" } : headers, body: chunks.length ? Buffer.concat(chunks) : undefined, redirect: "manual" });
      const out = Object.fromEntries([...r.headers].filter(([k]) => !["content-encoding", "content-length", "transfer-encoding", "connection"].includes(k)));
      res.writeHead(r.status, out).end(Buffer.from(await r.arrayBuffer()));
    } catch (err) {
      res.writeHead(502).end(String(err));
    }
  });
};
function answer(req, res) {
  const host = (req.headers.host ?? "").split(":")[0];
  console.log(new Date().toISOString().slice(11, 19), host, req.method, req.url.slice(0, 160));
  if (host === SITE) return pass(SERVER, req, res, SITE);
  // One alert by its own address, and a place's list and the country's: the same few either way.
  // Only for Android's own check (AlertsWorker.UA): whoever else asks gets no list, so what the widget has can't be from them.
  const own = /^StormCentral\/0\.4 /.test(req.headers["user-agent"] ?? "");
  if (req.url.startsWith("/alerts")) console.log("list asked for by", req.headers["user-agent"]);
  if (on.includes("native") && !own && req.url.startsWith("/alerts")) return res.writeHead(503, { "access-control-allow-origin": "*" }).end();
  if (on.includes("down") && req.url.startsWith("/alerts")) return res.writeHead(503, { "access-control-allow-origin": "*" }).end();
  if (/^\/alerts(\/active)?(\/count)?(\?|$)/.test(req.url)) return res.writeHead(200, { "content-type": "application/geo+json", "access-control-allow-origin": "*", date: new Date().toUTCString() }).end(list());
  if (req.url.startsWith("/alerts/urn")) {
    const one = on.map(feature).find((f) => req.url.includes(f.properties.id));
    return res.writeHead(one ? 200 : 404, { "content-type": "application/geo+json", "access-control-allow-origin": "*" }).end(JSON.stringify(one ?? {}));
  }
  return pass(`https://${NWS}`, req, res);
}

const inside = http.createServer(answer);
const cert = { cert: readFileSync(`${KEYS}/leaf.pem`), key: readFileSync(`${KEYS}/leaf.key`) };
const proxy = http.createServer((req, res) => {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  if (pathname === "/set") {
    on = (searchParams.get("on") ?? "").split(",").filter((k) => k in ALERTS || k === "down" || k === "native");
    number++;
    return res.end(on.join() || "nothing");
  }
  // This version's own server asks for the same list (server-fetch.cjs).
  if (pathname.startsWith("/nws/")) {
    req.url = req.url.slice(4);
    req.headers.host = NWS;
    return answer(req, res);
  }
  res.writeHead(404).end();
});
proxy.on("connect", (req, socket, head) => {
  const [host, port] = req.url.split(":");
  socket.on("error", () => {});
  if (host === NWS || host === SITE) {
    socket.write("HTTP/1.1 200 OK\r\n\r\n");
    const secure = new tls.TLSSocket(socket, { isServer: true, ...cert });
    secure.on("error", (e) => console.log("tls", host, e.message));
    if (head.length) socket.unshift(head);
    return inside.emit("connection", secure);
  }
  const out = net.connect(Number(port) || 443, host, () => {
    socket.write("HTTP/1.1 200 OK\r\n\r\n");
    out.write(head);
    out.pipe(socket).pipe(out);
  });
  out.on("error", () => socket.destroy());
  socket.on("close", () => out.destroy());
});
proxy.listen(Number(PORT), () => console.log(`stand-in on ${PORT}: ${SITE} is ${SERVER}`));
