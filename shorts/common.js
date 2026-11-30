/*
 * Shared drawing for the Storm Central Shorts: a 1080x1920 canvas, the hook
 * that gives way to a header bar, a question card, maps (US or world) with a camera, city labels,
 * panels and the end card. Each Short's page (outlook.html, recap.html,
 * weekly.html, tropical.html) builds its scenes on window.SC and defines
 * window.render(t) and window.DUR. render.ts injects window.DATA first.
 *
 * Everything that matters stays above y = 1460: YouTube's buttons and caption
 * cover the bottom of a Short.
 */
(() => {
  const W = 1080, H = 1920;
  const ctx = document.getElementById("c").getContext("2d");
  const D = window.DATA;
  const logo = new Image();
  logo.src = D.logo;

  // ── helpers ────────────────────────────────────────────────────────────
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const seg = (t, a, b) => clamp((t - a) / (b - a)); // 0..1 progress of t through [a, b]
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);
  const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const lerp = (a, b, x) => a + (b - a) * x;
  /** Fades in over [a, a+0.6] and out over [b-0.5, b]. */
  const window_ = (t, a, b) => easeOut(seg(t, a, a + 0.6)) * (1 - easeOut(seg(t, b - 0.5, b)));
  const C = {
    bg: "#03060d", panel: "#0b1120", line: "rgba(255,255,255,0.10)", ink: "#f2f4f8", ink2: "#a9b1bf", ink3: "#7d8594",
    accent: "#5b9cf6", land: "#111a2c", water: "#070d19", state: "rgba(200,215,240,0.22)",
    tornado: "#ff453a", wind: "#4c8dff", hail: "#30d158",
  };
  // Each post's accent and the glow behind the map rotate (variety.ts), so no two in a row look the same.
  const V = D.variety || {};
  if (V.accent) C.accent = V.accent;
  const GLOW = V.glow || "#0b1a36";
  /** The question for the page's question card (and the narrator), or the page's own. */
  const ask = (fallback) => V.question || fallback;
  const RISK_COLORS = { MARGINAL: "#66A366", SLIGHT: "#FFE066", ENHANCED: "#FFA366", MODERATE: "#E06666", HIGH: "#EE99EE" };
  const FONT = "SC Inter";

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function text(s, x, y, { size = 40, weight = 600, color = C.ink, align = "left", alpha = 1, spacing = 0 } = {}) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.font = `${weight} ${size}px "${FONT}"`;
    ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "alphabetic";
    if (spacing) ctx.letterSpacing = `${spacing}px`;
    ctx.fillText(s, x, y);
    ctx.restore();
  }
  function wrap(s, maxW, font) {
    ctx.font = font;
    const words = s.split(/\s+/), lines = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width > maxW && line) { lines.push(line); line = w; } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }
  /** The largest size (down to `min`) at which `s` wraps into `maxH`; returns { size, lines }. */
  function fitText(s, maxW, maxH, { max = 46, min = 32, weight = 600, leading = 1.3 } = {}) {
    let size = max, lines = [];
    for (; size >= min; size -= 2) {
      lines = wrap(s, maxW, `${weight} ${size}px "${FONT}"`);
      if (lines.length * size * leading <= maxH) break;
    }
    return { size: Math.max(size, min), lines };
  }
  /** Shrinks one line until it fits `maxW`. */
  function fitSize(s, maxW, size, weight = 700) {
    for (; size > 20; size -= 2) {
      ctx.font = `${weight} ${size}px "${FONT}"`;
      if (ctx.measureText(s).width <= maxW) break;
    }
    return size;
  }

  // ── frame ──────────────────────────────────────────────────────────────
  function background() {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W / 2, 600, 50, W / 2, 600, 1200);
    g.addColorStop(0, GLOW); g.addColorStop(1, C.bg);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  /** How long the end card stays up, s: each page's DUR is its END + END_S. */
  const END_S = 3;

  /**
   * The top of the frame. From the very first frame: the `hook` (a small
   * `kicker` and one or two big lines, written from the data) over the data,
   * which is already on screen under it; at `hold` s it gives way to the header
   * bar (logo, `title`, date). No branded intro: the first frame is the story.
   */
  function header(t, { kicker = "STORM CENTRAL", kickerColor = C.accent, hook, lines, title, date, hold = 3.0 }) {
    hook = hook ?? lines;
    // One after the other (crossfaded, the two titles overlap): the hook goes, then the bar comes.
    const out = easeInOut(seg(t, hold - 0.4, hold - 0.1)), m = easeOut(seg(t, hold - 0.1, hold + 0.25));
    if (out < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - out;
      // A dark fade behind the hook, so it reads over anything.
      const g = ctx.createLinearGradient(0, 0, 0, 340);
      g.addColorStop(0, "rgba(3,6,13,0.95)"); g.addColorStop(1, "rgba(3,6,13,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, 340);
      // The layout rotates from post to post (variety.ts): 0 left-aligned, 1 centred, 2 on an accent band.
      const layout = V.layout || 0;
      const center = layout === 1, band = layout === 2;
      const x = center ? W / 2 : 56, align = center ? "center" : "left";
      // The first line big, the second (often a place name, which can be long) a size down; each fits on its own.
      const sizes = hook.map((l, i) => fitSize(l, W - 112, i === 0 ? (hook.length > 1 ? 100 : 116) : 72, 800));
      const y0 = hook.length > 1 ? 104 : 140;
      if (band) {
        // The kicker on a chip in the accent colour, the first line in it too.
        ctx.font = `800 30px "${FONT}"`;
        const kw = ctx.measureText(kicker).width + kicker.length * 4 + 36;
        rr(40, y0 - 38, kw, 52, 14); ctx.fillStyle = kickerColor; ctx.fill();
        text(kicker, 58, y0, { size: 30, weight: 800, color: "#06101f", spacing: 4 });
      } else {
        text(kicker, x, y0, { size: 30, weight: 800, color: kickerColor, spacing: 4, align });
        if (center) { rr(W / 2 - 60, y0 + 14, 120, 6, 3); ctx.fillStyle = kickerColor; ctx.fill(); }
      }
      // The lines land with a small push in, but are fully there from the first frame (the thumbnail).
      const push = 1 + 0.04 * (1 - easeOut(seg(t, 0, 0.6)));
      let y = y0 + (center ? 24 : 14) + (band ? 10 : 0);
      hook.forEach((l, i) => {
        y += sizes[i] * 1.02;
        ctx.save();
        ctx.translate(x, y); ctx.scale(push, push); ctx.translate(-x, -y);
        text(l, x, y, { size: sizes[i], weight: 800, color: i === 0 ? (band ? kickerColor : C.ink) : "#cfd8e6", spacing: -1, align });
        ctx.restore();
      });
      ctx.restore();
    }
    if (m > 0) {
      ctx.save();
      ctx.globalAlpha = m;
      const ls = 92, lx = 56, ly = 120 + (1 - m) * 12;
      if (logo.complete) { ctx.save(); rr(lx, ly, ls, ls, ls * 0.22); ctx.clip(); ctx.drawImage(logo, lx, ly, ls, ls); ctx.restore(); }
      text(title, 172, 160 + (1 - m) * 12, { size: fitSize(title, W - 172 - 40, 50), weight: 700 });
      text(date, 172, 208 + (1 - m) * 12, { size: 32, weight: 500, color: C.ink2 });
      ctx.restore();
    }
  }

  /**
   * A question from `t0` to `t1` (about 1.5-2 s), asked before the answer
   * comes up, so people stay for it. Over the panel area by default (`at:
   * "panel"`), over the middle of the map (`at: "map"`, which it dims), or in
   * a box { x, y, w, h } of the page's own.
   */
  function question(t, t0, t1, q, { at = "panel", color = C.accent, sub = null } = {}) {
    q = ask(q);
    const a = easeOut(seg(t, t0, t0 + 0.25)) * (1 - easeOut(seg(t, t1 - 0.3, t1)));
    if (a <= 0) return;
    const box = at === "map" ? MAP : at === "panel" ? PANEL : at;
    ctx.save();
    ctx.globalAlpha = a;
    if (at === "map") { rr(MAP.x, MAP.y, MAP.w, MAP.h, 28); ctx.fillStyle = "rgba(3,6,13,0.62)"; ctx.fill(); }
    const f = fitText(q, box.w - 80, sub ? 210 : 280, { max: 92, min: 56, weight: 800, leading: 1.1 });
    const block = f.lines.length * f.size * 1.1 + (sub ? 70 : 0);
    const cx = box.x + box.w / 2, top = box.y + (box.h - block) / 2;
    const pop = 0.92 + 0.08 * easeOut(seg(t, t0, t0 + 0.35));
    ctx.translate(cx, top + block / 2); ctx.scale(pop, pop); ctx.translate(-cx, -(top + block / 2));
    f.lines.forEach((l, i) => text(l, cx, top + f.size * (0.86 + i * 1.1), { size: f.size, weight: 800, align: "center", spacing: -1 }));
    // An underline that draws itself, in the Short's colour.
    const uw = 220 * easeOut(seg(t, t0 + 0.15, t0 + 0.6)), uy = top + f.lines.length * f.size * 1.1 + 6;
    rr(cx - uw / 2, uy, uw, 10, 5); ctx.fillStyle = color; ctx.fill();
    if (sub) text(sub, cx, uy + 62, { size: fitSize(sub, box.w - 80, 38, 600), weight: 600, color: C.ink2, align: "center" });
    ctx.restore();
  }

  /** The closing card from `t0` (END_S long): logo, the link and `follow`. Short, so people loop or swipe on. */
  function endCard(t, t0, follow) {
    const a = easeOut(seg(t, t0, t0 + 0.35));
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a * 0.9; ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = a;
    const s = 150, x = W / 2 - s / 2, y = 560 + (1 - a) * 24;
    if (logo.complete) { ctx.save(); rr(x, y, s, s, 34); ctx.clip(); ctx.drawImage(logo, x, y, s, s); ctx.restore(); }
    text(follow, W / 2, y + 260, { size: fitSize(follow, W - 120, 62, 800), weight: 800, align: "center" });
    rr(W / 2 - 360, y + 320, 720, 108, 24); ctx.fillStyle = C.accent; ctx.fill();
    text("stormcentralwx.com", W / 2, y + 392, { size: 50, weight: 700, color: "#06101f", align: "center" });
    text("Free storm alerts: Windows, Android, web", W / 2, y + 500, { size: 34, weight: 500, color: C.ink2, align: "center" });
    ctx.restore();
  }

  /** d3-geo wants polygons wound clockwise; GeoJSON from the NWS, NHC, NIFC and SPC can come either way. */
  function d3Wound(geom) {
    if (!geom) return null;
    const fix = (rings) => (d3.geoArea({ type: "Polygon", coordinates: rings }) > 2 * Math.PI ? rings.map((r) => r.slice().reverse()) : rings);
    if (geom.type === "Polygon") return { type: "Polygon", coordinates: fix(geom.coordinates) };
    if (geom.type === "MultiPolygon") return { type: "MultiPolygon", coordinates: geom.coordinates.map(fix) };
    return geom;
  }

  // ── maps ───────────────────────────────────────────────────────────────
  const MAP = { x: 40, y: 330, w: 1000, h: 690 };
  const PANEL = { x: 40, y: 1060, w: 1000, h: 400 };
  const mapCenter = [MAP.x + MAP.w / 2, MAP.y + MAP.h / 2];

  // The 50 states (Puerto Rico and the territories aren't on the map), the lower 48, Alaska and Hawaii.
  const allStates = D.states ? topojson.feature(D.states, D.states.objects.states).features.filter((f) => !["72", "78", "60", "66", "69"].includes(f.id)) : [];
  const usa = { type: "FeatureCollection", features: allStates };
  const conus = { type: "FeatureCollection", features: allStates.filter((f) => f.id !== "02" && f.id !== "15") };
  const alaska = allStates.find((f) => f.id === "02");
  const hawaii = allStates.find((f) => f.id === "15");
  const stateMesh = D.states ? topojson.mesh(D.states, D.states.objects.states, (a, b) => a !== b) : null;
  const world = D.world ? topojson.feature(D.world, D.world.objects.countries) : null;
  const worldMesh = D.world ? topojson.mesh(D.world, D.world.objects.countries, (a, b) => a !== b) : null;

  /** Insets in the free corner under California and Arizona, clear of Texas (projected px; see usProjection). */
  const INSETS = { alaska: [[58, 846], [330, 1002]], hawaii: [[346, 928], [440, 1002]] };
  const pad = ([[x0, y0], [x1, y1]], d) => [[x0 - d, y0 - d], [x1 + d, y1 + d]];
  const inside = ([x, y], [[x0, y0], [x1, y1]]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

  /**
   * The US in the map box: the lower 48 (Lambert conformal, fitted to the box)
   * with Alaska and Hawaii as insets in the lower-left corner, like most US maps.
   * It works like d3.geoAlbersUsa: geometry goes to every part and each part
   * draws only inside its own box; a point goes to the first part whose box
   * holds it. The lower 48's box reaches 100 px past the coasts and borders
   * (radar backdrops near them), and Alaska and Hawaii project far outside it.
   * `parts` lets the map draw and fade each part on its own.
   */
  function usProjection() {
    const lower48 = d3.geoConicConformal().parallels([33, 45]).rotate([96, 0]).fitExtent([[MAP.x + 30, MAP.y + 40], [MAP.x + MAP.w - 30, MAP.y + MAP.h - 40]], conus);
    if (!alaska || !hawaii) return lower48;
    lower48.clipExtent(pad(d3.geoPath(lower48).bounds(conus), 100));
    const ak = d3.geoConicConformal().rotate([154, 0]).parallels([55, 65]).fitExtent(INSETS.alaska, alaska).clipExtent(pad(INSETS.alaska, 6));
    const hi = d3.geoConicConformal().rotate([157, 0]).parallels([8, 18]).fitExtent(INSETS.hawaii, hawaii).clipExtent(pad(INSETS.hawaii, 6));
    const parts = [
      { projection: lower48, land: conus, box: null },
      { projection: ak, land: alaska, box: INSETS.alaska },
      { projection: hi, land: hawaii, box: INSETS.hawaii },
    ];
    let found = null;
    const sink = { point: (x, y) => { found = [x, y]; } };
    const pointStreams = parts.map((p) => p.projection.stream(sink));
    /** [x, y] and which part (0 lower 48, 1 Alaska, 2 Hawaii) for a [lon, lat]; null off every part. */
    function locate([lon, lat]) {
      for (const [i, s] of pointStreams.entries()) {
        found = null;
        s.point(lon, lat);
        if (found) return { xy: found, part: i };
      }
      return null;
    }
    const us = (lonlat) => locate(lonlat)?.xy ?? null;
    let cache = null, cacheStream = null;
    us.stream = (stream) => {
      if (cache && cacheStream === stream) return cache;
      const streams = parts.map((p) => p.projection.stream(stream));
      const all = (m) => (...a) => { for (const s of streams) s[m](...a); };
      cacheStream = stream;
      return (cache = { point: all("point"), sphere: all("sphere"), lineStart: all("lineStart"), lineEnd: all("lineEnd"), polygonStart: all("polygonStart"), polygonEnd: all("polygonEnd") });
    };
    us.locate = locate;
    us.parts = parts;
    return us;
  }

  /**
   * A map: `projection`, then draw(cam, layers, overlay) with cam = { k, c }
   * (zoom factor and the projected point at the box centre).
   */
  function makeMap(projection, { base = "us", source = "Source: NOAA" } = {}) {
    const path = d3.geoPath(projection, ctx);
    const home = { k: 1, c: mapCenter };
    const parts = base === "us" && projection.parts ? projection.parts.map((p) => ({ ...p, path: d3.geoPath(p.projection, ctx) })) : null;
    /** The part the camera is on: an inset once its centre is over one, else the lower 48. */
    const focus = (cam) => (parts ? Math.max(0, parts.findIndex((p) => p.box && inside(cam.c, pad(p.box, 20)))) : 0);
    /** How visible a part is: all of them on the whole-US view; zooming in fades out the ones the camera isn't on. */
    const partAlpha = (i, cam) => (i === focus(cam) ? 1 : clamp(1 - (cam.k - 1.15) / 0.5));
    /** The camera that fits `geo` in `frac` of the box, at most `maxK`. */
    function fit(geo, { frac = 0.62, maxK = 2.6 } = {}) {
      const [[x0, y0], [x1, y1]] = d3.geoPath(projection).bounds(geo);
      if (![x0, y0, x1, y1].every(Number.isFinite)) return home;
      // Insets are drawn smaller than the lower 48: let the camera zoom that much further into them.
      const at = parts && projection.locate(d3.geoCentroid(geo));
      if (at && at.part > 0) maxK *= parts[0].projection.scale() / parts[at.part].projection.scale();
      const k = clamp(Math.min((MAP.w * frac) / Math.max(x1 - x0, 1), (MAP.h * frac) / Math.max(y1 - y0, 1)), 1, maxK);
      return { k, c: [(x0 + x1) / 2, (y0 + y1) / 2] };
    }
    const mix = (a, b, z) => ({ k: lerp(a.k, b.k, z), c: [lerp(a.c[0], b.c[0], z), lerp(a.c[1], b.c[1], z)] });
    /** Projected [x, y] on screen under `cam`. */
    function screen(lonlat, cam) {
      const at = projection.locate ? projection.locate(lonlat) : { xy: projection(lonlat), part: 0 };
      // A place in a part that has faded out (Alaska while zoomed on Texas) isn't on screen.
      if (!at?.xy || (parts && partAlpha(at.part, cam) <= 0)) return null;
      const p = at.xy;
      return [(p[0] - cam.c[0]) * cam.k + mapCenter[0], (p[1] - cam.c[1]) * cam.k + mapCenter[1]];
    }
    /**
     * layers: [{ features, alpha, fill(f), stroke(f), featureAlpha?(f), lineWidth? }];
     * overlay(cam): drawn on top, in screen space, clipped to the box;
     * underlay(cam): drawn on the land before the layers, in projected space (a radar image, say).
     */
    function draw(cam, layers = [], overlay, underlay) {
      const k = cam.k;
      ctx.save();
      rr(MAP.x, MAP.y, MAP.w, MAP.h, 28); ctx.fillStyle = base === "world" ? C.water : C.panel; ctx.fill();
      ctx.clip();
      ctx.save();
      ctx.translate(mapCenter[0], mapCenter[1]); ctx.scale(k, k); ctx.translate(-cam.c[0], -cam.c[1]);
      if (base === "world" && world) { ctx.beginPath(); path(world); ctx.fillStyle = C.land; ctx.fill(); }
      else if (parts) {
        for (const [i, p] of parts.entries()) {
          const a = partAlpha(i, cam);
          if (a <= 0) continue;
          ctx.globalAlpha = a;
          ctx.beginPath(); p.path(p.land); ctx.fillStyle = C.land; ctx.fill();
          // A faint frame around each inset on the whole-US view (gone once zoomed in).
          if (p.box && k < 1.65) {
            ctx.globalAlpha = Math.min(a, clamp(1 - (k - 1.15) / 0.5));
            const [[x0, y0], [x1, y1]] = pad(p.box, 6);
            rr(x0, y0, x1 - x0, y1 - y0, 10); ctx.lineWidth = 1.5 / k; ctx.strokeStyle = "rgba(200,215,240,0.18)"; ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
      }
      else { ctx.beginPath(); path(conus); ctx.fillStyle = C.land; ctx.fill(); }
      if (underlay) underlay(cam);
      for (const L of layers) {
        if (!(L.alpha > 0)) continue;
        for (const f of L.features) {
          const a = L.alpha * (L.featureAlpha ? L.featureAlpha(f) : 1);
          if (a <= 0) continue;
          ctx.globalAlpha = a;
          ctx.beginPath(); path(f);
          if (L.fill) { ctx.fillStyle = L.fill(f); ctx.fill(); }
          if (L.stroke) { ctx.lineWidth = (L.lineWidth ?? 2.5) / k; ctx.strokeStyle = L.stroke(f); ctx.setLineDash(L.dash ? L.dash.map((d) => d / k) : []); ctx.stroke(); ctx.setLineDash([]); }
        }
      }
      ctx.globalAlpha = 1;
      if (base === "world" && worldMesh) { ctx.beginPath(); path(worldMesh); ctx.lineWidth = 1.4 / k; ctx.strokeStyle = C.state; ctx.stroke(); }
      if (stateMesh) {
        // Only the lower 48 have borders between states.
        ctx.globalAlpha = parts ? partAlpha(0, cam) : 1;
        ctx.beginPath(); (parts ? parts[0].path : path)(stateMesh); ctx.lineWidth = 1.2 / k; ctx.strokeStyle = C.state; ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (parts) {
        for (const [i, p] of parts.entries()) {
          const a = partAlpha(i, cam);
          if (a <= 0) continue;
          ctx.globalAlpha = a;
          ctx.beginPath(); p.path(p.land); ctx.lineWidth = 2 / k; ctx.strokeStyle = "rgba(200,215,240,0.35)"; ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else if (base !== "world") { ctx.beginPath(); path(conus); ctx.lineWidth = 2 / k; ctx.strokeStyle = "rgba(200,215,240,0.35)"; ctx.stroke(); }
      ctx.restore();
      if (overlay) overlay(cam);
      ctx.restore();
      rr(MAP.x, MAP.y, MAP.w, MAP.h, 28); ctx.lineWidth = 2; ctx.strokeStyle = C.line; ctx.stroke();
      text(source, MAP.x + MAP.w - 24, MAP.y + MAP.h - 22, { size: 22, weight: 500, color: C.ink3, align: "right" });
    }
    /** City labels (fixed size, none overlapping), faded by `alpha`. */
    function cities(cam, alpha, list = CITIES) {
      if (alpha <= 0) return;
      ctx.save();
      ctx.globalAlpha *= clamp(alpha);
      ctx.font = `600 26px "${FONT}"`;
      const placed = [];
      for (const [name, lon, lat] of list) {
        const p = screen([lon, lat], cam);
        if (!p) continue;
        const [x, y] = p;
        const w = ctx.measureText(name).width;
        const box = [x - 8, y - 30, x + w + 18, y + 10];
        if (box[0] < MAP.x + 10 || box[2] > MAP.x + MAP.w - 10 || box[1] < MAP.y + 10 || box[3] > MAP.y + MAP.h - 50) continue;
        if (placed.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue;
        placed.push(box);
        ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,0.6)"; ctx.stroke();
        ctx.lineWidth = 6; ctx.strokeStyle = "rgba(3,6,13,0.85)"; ctx.lineJoin = "round"; ctx.strokeText(name, x + 12, y - 8);
        ctx.fillStyle = "#fff"; ctx.fillText(name, x + 12, y - 8);
      }
      ctx.restore();
    }
    return { projection, home, fit, mix, screen, draw, cities };
  }

  const CITIES = [
    ["Oklahoma City", -97.52, 35.47], ["Dallas", -96.8, 32.78], ["Amarillo", -101.83, 35.22], ["Lubbock", -101.86, 33.58], ["Tulsa", -95.99, 36.15],
    ["Wichita Falls", -98.49, 33.91], ["Little Rock", -92.29, 34.75], ["Wichita", -97.34, 37.69], ["Kansas City", -94.58, 39.1], ["San Antonio", -98.49, 29.42],
    ["Austin", -97.74, 30.27], ["Houston", -95.37, 29.76], ["Midland", -102.08, 31.99], ["Abilene", -99.73, 32.45], ["Shreveport", -93.75, 32.53],
    ["Memphis", -90.05, 35.15], ["St. Louis", -90.2, 38.63], ["Denver", -104.99, 39.74], ["Albuquerque", -106.65, 35.08], ["El Paso", -106.49, 31.76],
    ["Omaha", -95.94, 41.26], ["Nashville", -86.78, 36.16], ["Louisville", -85.76, 38.25], ["Cincinnati", -84.51, 39.1], ["Columbus", -83.0, 39.96],
    ["Pittsburgh", -79.99, 40.44], ["Washington", -77.04, 38.91], ["Chicago", -87.63, 41.88], ["Indianapolis", -86.16, 39.77], ["Jackson", -90.18, 32.3],
    ["New Orleans", -90.07, 29.95], ["Birmingham", -86.8, 33.52], ["Atlanta", -84.39, 33.75], ["Minneapolis", -93.27, 44.98], ["Detroit", -83.05, 42.33],
    ["Charlotte", -80.84, 35.23], ["Philadelphia", -75.17, 39.95], ["New York", -74.01, 40.71], ["Phoenix", -112.07, 33.45], ["Salt Lake City", -111.89, 40.76],
    ["Des Moines", -93.61, 41.59], ["Sioux Falls", -96.73, 43.55], ["Fargo", -96.79, 46.88], ["Billings", -108.5, 45.78], ["Milwaukee", -87.91, 43.04],
    ["Jacksonville", -81.66, 30.33], ["Tampa", -82.46, 27.95], ["Miami", -80.19, 25.76], ["Raleigh", -78.64, 35.78], ["Boston", -71.06, 42.36],
    ["Anchorage", -149.9, 61.22], ["Fairbanks", -147.72, 64.84], ["Juneau", -134.42, 58.3], ["Nome", -165.41, 64.5], ["Bethel", -161.76, 60.79],
    ["Honolulu", -157.86, 21.31], ["Hilo", -155.09, 19.72],
  ];
  /** Places around the Gulf, the Caribbean and the Atlantic, for hurricane maps. */
  const TROPICAL_CITIES = [
    ["Miami", -80.19, 25.76], ["Tampa", -82.46, 27.95], ["New Orleans", -90.07, 29.95], ["Houston", -95.37, 29.76], ["Corpus Christi", -97.4, 27.8],
    ["Jacksonville", -81.66, 30.33], ["Charleston", -79.93, 32.78], ["Wilmington", -77.94, 34.23], ["Norfolk", -76.29, 36.85], ["New York", -74.01, 40.71],
    ["Havana", -82.37, 23.11], ["Nassau", -77.35, 25.06], ["Kingston", -76.79, 17.97], ["Santo Domingo", -69.93, 18.49], ["San Juan", -66.11, 18.47],
    ["Cancún", -86.85, 21.16], ["Veracruz", -96.13, 19.17], ["Bermuda", -64.78, 32.3], ["Tallahassee", -84.28, 30.44], ["Mobile", -88.04, 30.69],
    ["Acapulco", -99.88, 16.85], ["Cabo San Lucas", -109.92, 22.89], ["Mazatlán", -106.41, 23.25], ["Honolulu", -157.86, 21.31], ["Guadeloupe", -61.55, 16.25],
  ];

  window.SC = {
    W, H, ctx, D, logo, C, RISK_COLORS, MAP, PANEL, mapCenter, CITIES, TROPICAL_CITIES,
    clamp, seg, easeOut, easeInOut, lerp, fade: window_, rr, text, wrap, fitText, fitSize,
    background, header, question, endCard, END_S, d3Wound, makeMap, usProjection, conus, usa,
  };
})();
