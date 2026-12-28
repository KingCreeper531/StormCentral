// What a web view can do, told from inside Storm Central's own page. The same for the new trial and for today's Electron app.
(() => {
  if (window.top !== window || !/stormcentralwx\.com$/.test(location.hostname) || window.__probing) return;
  window.__probing = true;
  const said = (window.__said = []);
  const say = (what, o) => { const line = JSON.stringify({ what, at: Date.now(), ...o }); said.push(line); try { window.ipc?.postMessage(line); } catch {} };
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  addEventListener("error", (e) => say("error", { text: String(e.message).slice(0, 200) }));
  addEventListener("unhandledrejection", (e) => say("rejection", { text: String(e.reason).slice(0, 200) }));
  const press = (label) => { const b = [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.innerText || "").startsWith(label) && b.offsetParent); b?.click(); return !!b; };
  /** How evenly it draws: the time between two frames. */
  const frames = (ms, each) => new Promise((ok) => {
    const t = []; const from = performance.now(); let last = from;
    const f = (now) => { if (now > last) t.push(now - last); last = now; each?.(now - from); if (now - from < ms) requestAnimationFrame(f); else { t.sort((a, b) => a - b); const q = (p) => Math.round(10 * t[Math.min(t.length - 1, Math.floor(t.length * p))]) / 10; ok({ n: t.length, perSecond: Math.round((t.length / ms) * 10000) / 10, median: q(0.5), p95: q(0.95), worst: q(1), over100ms: t.filter((x) => x > 100).length }); } };
    requestAnimationFrame(f);
  });
  /** The map as it's drawn, small: how many different colors, and a picture of it. */
  const picture = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(async () => {
    const from = document.querySelector("canvas.maplibregl-canvas"); if (!from) return ok({ none: true });
    let best = { colors: 0 };
    for (let i = 0; i < 40; i++) {
      const c = document.createElement("canvas"); c.width = 420; c.height = Math.round((420 * from.height) / from.width);
      const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(from, 0, 0, c.width, c.height);
      const d = x.getImageData(0, 0, c.width, c.height).data; const s = new Set(); for (let k = 0; k < d.length; k += 16) if (d[k + 3]) s.add((d[k] >> 3) << 10 | (d[k + 1] >> 3) << 5 | d[k + 2] >> 3);
      if (s.size > best.colors) best = { colors: s.size, jpg: c.toDataURL("image/jpeg", 0.6) };
      if (s.size > 60) break;
      from.dispatchEvent(new WheelEvent("wheel", { deltaY: i % 2 ? 1 : -1, bubbles: true, clientX: 700, clientY: 300 }));
      await new Promise(requestAnimationFrame);
    }
    ok(best);
  })));
  const can = async () => {
    const gl = document.createElement("canvas").getContext("webgl2"); const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const inWorker = (code, module) => new Promise((ok) => { try { const w = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })), module ? { type: "module" } : {}); w.onmessage = (e) => ok(e.data); w.onerror = () => ok("failed"); setTimeout(() => ok("no answer"), 8000); } catch (e) { ok(String(e)); } });
    let sound = "none"; try { const a = new AudioContext(); const o = a.createOscillator(); o.connect(a.destination); o.start(); await Promise.race([a.resume(), wait(2000)]); await wait(500); sound = `${a.state} ${a.currentTime > 0}`; a.close(); } catch (e) { sound = String(e); }
    return {
      agent: navigator.userAgent, webgl2: !!gl, renderer: gl && (info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)), maxTexture: gl?.getParameter(gl.MAX_TEXTURE_SIZE), floatTargets: !!gl?.getExtension("EXT_color_buffer_float"),
      worker: await inWorker("postMessage('ok')"), moduleWorker: await inWorker("postMessage('ok')", true), drawsInWorker: await inWorker("postMessage(new OffscreenCanvas(8,8).getContext('2d')?'ok':'no')"),
      wasm: await WebAssembly.instantiate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])).then(() => "ok", String), wasmSimd: WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])),
      channel: typeof BroadcastChannel, serviceWorker: "serviceWorker" in navigator, database: typeof indexedDB, notification: typeof Notification === "undefined" ? "none" : Notification.permission, geolocation: "geolocation" in navigator, recorder: typeof MediaRecorder === "undefined" ? "none" : ["video/mp4", "video/webm"].filter((t) => MediaRecorder.isTypeSupported(t)).join(), captureStream: !!HTMLCanvasElement.prototype.captureStream, gunzip: typeof DecompressionStream, sound, visible: document.visibilityState, screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`,
    };
  };
  const run = async () => {
    const step = sessionStorage.getItem("probe") ?? "first";
    if (step === "first") {
      for (let i = 0; i < 60 && !performance.getEntriesByName("first-contentful-paint").length; i++) await wait(250);
      const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime;
      say("first", { origin: performance.timeOrigin, painted: fcp ? performance.timeOrigin + fcp : null, can: await can() });
      localStorage.setItem("stormcentral:map-style:v1", JSON.stringify({ state: { style: { terrain3d: true, buildings3d: false }, presets: [], lent: {} }, version: 1 }));
      sessionStorage.setItem("probe", "radar");
      await wait(3000);
      location.href = "/?mode=severe&lat=39.95&lon=-105.35&name=Boulder";
      return;
    }
    if (step === "hidden") { hidden(); return; }
    await wait(25000);
    const map = document.querySelector("canvas.maplibregl-canvas");
    const reg = await Promise.race([navigator.serviceWorker?.getRegistration() ?? null, wait(3000)]).catch((e) => String(e));
    say("radar", { worker: reg?.active?.state ?? String(reg), kept: await caches.keys().then((k) => k.length, String), map: !!map, playing: !!document.querySelector('[aria-label="Pause radar loop"]'), frames: await frames(10000) });
    const box = map?.getBoundingClientRect();
    if (box) {
      const at = (type, x, y, buttons) => (type === "mousedown" ? map : window).dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button: 0, buttons }));
      const [cx, cy] = [box.left + box.width / 2, box.top + box.height / 2 - 80];
      at("mousedown", cx, cy, 1);
      const moved = await frames(8000, (t) => at("mousemove", cx + 150 * Math.sin(t / 500), cy + 100 * Math.sin(t / 700), 1));
      at("mouseup", cx, cy, 0);
      say("dragged", { frames: moved });
      say("flat", await picture());
      let turned = 0; const spin = (t) => { if (t - turned < 400) return; turned = t; map.dispatchEvent(new WheelEvent("wheel", { deltaY: t % 4000 < 2000 ? -90 : 90, bubbles: true, cancelable: true, clientX: cx, clientY: cy })); };
      const pressed = press("3D");
      await wait(4000);
      say("3d", { pressed, frames: await frames(10000, spin) });
      say("tilted", await picture());
    }
    say("memory-now", {});
    sessionStorage.setItem("probe", "hidden");
    hidden();
  };
  // A watcher as the page's own: a look every minute, and a clock every second. How late do they come once nobody sees the window?
  const hidden = () => {
    let last = performance.now(), n = 0, late = 0, worst = 0, fetched = 0, failed = 0;
    setInterval(() => { const now = performance.now(); const d = now - last; last = now; n++; if (d > 1500) late++; worst = Math.max(worst, d); }, 1000);
    setInterval(() => fetch("/manifest.webmanifest?" + Date.now(), { cache: "no-store" }).then(() => fetched++, () => failed++), 20000);
    setInterval(() => { say("ticks", { visible: document.visibilityState, n, late, worst: Math.round(worst), fetched, failed }); n = late = worst = 0; }, 60000);
  };
  const begin = () => setTimeout(() => run().catch((e) => say("failed", { text: String(e.stack ?? e) })), 0);
  if (document.readyState === "complete") begin(); else addEventListener("load", begin);
})();
