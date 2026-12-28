// What the app's own page finds in its main window. The same as desktop/preload.cjs gives it, and what the systems' web views
// lack: notifications, and on a Mac the place. $NAMES are filled in by bridge.rs.
(() => {
  // A window that another one opened is a pop-out (pane.js), also where a system gives it the same scripts.
  if (window.top !== window || window.opener || location.origin !== $ORIGIN || window.stormcentralDesktop) return;
  const token = $TOKEN, post = window.ipc?.postMessage.bind(window.ipc), say = JSON.stringify;
  if (!post) return;
  let last = 0;
  const open = new Map(), notes = new Map();
  const send = (ask, withWhat) => { const id = ++last; post(say({ token, id, ask, with: withWhat })); return id; };
  const invoke = (ask, withWhat) => new Promise((ok, no) => { const id = send(ask, withWhat); open.set(id, { ok, no }); });
  const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
  const define = (o, name, value) => Object.defineProperty(o, name, { value, writable: false, enumerable: false, configurable: false });

  // The shell's answers. Pages can call this too, and get nothing by it.
  define(window, "__stormShell", (id, ok, value) => {
    if (id === -1) return void notes.get(value)?.[TELL](ok);
    const asked = open.get(id);
    open.delete(id);
    if (ok) asked?.ok(value); else asked?.no(new Error(String(value)));
  });

  define(window, "stormcentralDesktop", Object.freeze({
    platform: $PLATFORM,
    pictureWindow: true,
    setTrayStatus(status) {
      if (!isObject(status)) return;
      const { text, tooltip, iconDataUrl, badge } = status;
      if (typeof text !== "string" || typeof tooltip !== "string" || (iconDataUrl !== undefined && typeof iconDataUrl !== "string")) return;
      send("tray", { text, tooltip, iconDataUrl, badge: badge === "red" || badge === "orange" ? badge : undefined });
    },
    showWindow() { send("show"); },
    checkForUpdates: () => invoke("checkForUpdates"),
    installUpdate: () => invoke("installUpdate"),
    openOutsidePage(url, look) {
      if (typeof url !== "string") return Promise.reject(new TypeError("openOutsidePage expects an address"));
      const { bar, lang } = isObject(look) ? look : {};
      return invoke("outside", { url, bar: typeof bar === "string" ? bar : undefined, lang: typeof lang === "string" ? lang : undefined });
    },
    getSettings: () => invoke("getSettings"),
    setSettings(partial) {
      if (!isObject(partial)) return Promise.reject(new TypeError("setSettings expects an object"));
      const patch = {};
      for (const key of ["closeToTray", "launchAtLogin"]) {
        const value = partial[key];
        if (value === undefined) continue;
        if (typeof value !== "boolean") return Promise.reject(new TypeError(`${key} must be a boolean`));
        patch[key] = value;
      }
      return Object.keys(patch).length ? invoke("setSettings", patch) : invoke("getSettings");
    },
  }));

  // Notifications as the web has them, shown by the shell: a Mac's web view has none, and Windows' would name another app.
  const TELL = Symbol("tell");
  class Note extends EventTarget {
    static permission = "granted";
    static maxActions = 0;
    static requestPermission(done) { done?.("granted"); return Promise.resolve("granted"); }
    #id; #gone = false;
    onclick = null; onclose = null; onshow = null; onerror = null;
    constructor(title, options = {}) {
      super();
      if (!arguments.length) throw new TypeError("A notification needs a title");
      const { body = "", tag = "", silent = false, requireInteraction = false, icon = "", data = null, lang = "", dir = "auto" } = options ?? {};
      Object.assign(this, { title: `${title}`, body: `${body}`, tag: `${tag}`, silent: !!silent, requireInteraction: !!requireInteraction, icon, data, lang, dir, timestamp: Date.now() });
      this.#id = send("notify", { title: this.title, body: this.body, tag: this.tag, silent: this.silent, stays: this.requireInteraction });
      notes.set(this.#id, this);
    }
    close() { if (!this.#gone) send("closeNote", this.#id); }
    [TELL](what) {
      if (what === "close") { if (this.#gone) return; this.#gone = true; notes.delete(this.#id); }
      const e = new Event(what);
      this.dispatchEvent(e);
      this[`on${what}`]?.call(this, e);
    }
  }
  Object.defineProperty(Note, "name", { value: "Notification" });
  Object.defineProperty(window, "Notification", { value: Note, writable: true, configurable: true });

  const windows = $PLATFORM === "win32";
  const allowed = new Set(["notifications", ...($PLACE || windows ? ["geolocation"] : [])]);
  const query = navigator.permissions?.query.bind(navigator.permissions);
  if (query) navigator.permissions.query = (what) => allowed.has(what?.name) ? Promise.resolve(Object.assign(new EventTarget(), { name: what.name, state: "granted", onchange: null })) : query(what);

  // The shell never refuses its page the place. Where Windows' own switch for it is off, WebView2 says "denied" all the same, as
  // if somebody had been asked: the place just isn't to be had, and that's what the Electron app says too.
  const places = windows && window.Geolocation?.prototype;
  for (const name of places ? ["getCurrentPosition", "watchPosition"] : []) {
    const own = places[name];
    places[name] = function (ok, no, options) {
      return own.call(this, ok, typeof no === "function" ? (e) => no(e.code === 1 ? { code: 2, message: "", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } : e) : no, options);
    };
  }

  if ($PLACE) {
    const failed = (code, message) => ({ code, message, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
    const look = (ok, no) => invoke("place").then(({ coords, timestamp }) => ok({ coords: { altitude: null, altitudeAccuracy: null, heading: null, speed: null, ...coords }, timestamp }), (e) => no?.(e.message === "denied" ? failed(1, "User denied Geolocation") : failed(2, "Position unavailable")));
    const watches = new Map();
    let watch = 0;
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: Object.freeze({
      getCurrentPosition(ok, no) { look(ok, no); },
      watchPosition(ok, no) { const id = ++watch; const again = () => watches.has(id) && look((p) => watches.has(id) && ok(p), (e) => watches.has(id) && no?.(e)); watches.set(id, setInterval(again, 60000)); again(); return id; },
      clearWatch(id) { clearInterval(watches.get(id)); watches.delete(id); },
    }) });
  }

  // window.print() does nothing in a Mac's web view (system/macos.rs prints).
  if ($PLATFORM === "darwin") window.print = () => { send("print"); };

  // So that the shell notices a page whose clocks stand still: it would warn nobody.
  send("alive");
  setInterval(() => send("alive"), 30000);

  // What came from the old app is in the storage (moving.rs, just before this).
  if (window.__stormMoved) send("moved", window.__stormMoved);
  if ($TESTS) define(window, "__stormTests", { notes });
})();
