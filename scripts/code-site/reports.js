// The Reports pages: the list, one report, the form, and the writer's own page. They ask the app's server directly (it lets only this
// website read the answers) and never send cookies. Whatever somebody wrote is put in as text, never as HTML.
(() => {
  const here = document.getElementById("reports");
  const { app: APP, mail: MAIL, issues: ISSUES } = document.currentScript.dataset;
  const el = (tag, cls, ...what) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.append(...what.filter((w) => w != null && w !== false));
    return e;
  };
  const link = (href, words, cls) => Object.assign(el("a", cls, words), { href });
  const button = (words, cls, press) => {
    const b = el("button", `btn ${cls}`, words);
    b.type = "button";
    b.addEventListener("click", press);
    return b;
  };
  const day = (at) => new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(at);
  const when = (at) => {
    const t = el("time", "", day(at));
    t.dateTime = new Date(at).toISOString();
    return t;
  };
  const STATES = { open: "Open", working: "Being worked on", fixed: "Fixed", closed: "Closed" };
  const KINDS = { bug: "Mistake", warning: "Warning", idea: "Idea", security: "Security" };
  const stateOf = (i) => (i.state === "fixed" && i.fixedIn ? `Fixed in ${/^\d/.test(i.fixedIn) ? "version " : ""}${i.fixedIn}` : STATES[i.state] ?? "Open");
  const mark = (i) => {
    const s = el("span", `state ${i.state in STATES ? i.state : "open"}`);
    s.append(el("i"), stateOf(i));
    return s;
  };
  const answers = (n) => (n ? `${n} ${n === 1 ? "answer" : "answers"}` : "No answer yet");

  class Refused extends Error {}
  /** The answer, or an error: Refused with the server's own words, anything else when nobody answered. */
  async function ask(path, body, wait = 20_000, person = "") {
    const res = await fetch(`${APP}/api/issues${path}`, {
      credentials: "omit",
      signal: AbortSignal.timeout?.(wait),
      ...(body && { method: "POST", body: body instanceof FormData ? body : JSON.stringify(body), headers: body instanceof FormData ? { "X-Person": person } : { "Content-Type": "application/json" } }),
    });
    const said = await res.json().catch(() => null);
    if (res.ok && said) return said;
    if (said?.error && res.status !== 502 && res.status !== 504) throw Object.assign(new Refused(said.error), { status: res.status, other: said.other });
    throw new Error("nobody answered");
  }
  /** `typed` is asked when the link is used, so the mail holds what is there by then. */
  const mailTo = (subject, typed) => {
    const a = link("", MAIL);
    const fill = () => {
      const body = typed?.();
      a.href = `mailto:${MAIL}?${new URLSearchParams({ subject, ...(body && { body: body.slice(0, 1500) }) }).toString().replace(/\+/g, "%20")}`;
    };
    fill();
    for (const e of ["pointerdown", "focus", "click"]) a.addEventListener(e, fill);
    return a;
  };
  /** The list, and whether the form is open. The website is a few minutes ahead of the app when both are new: then the app is up and doesn't know of reports yet. */
  const first = () =>
    ask("").catch(async (err) => {
      const app = await fetch(`${APP}/api/health`, { credentials: "omit", signal: AbortSignal.timeout?.(5000) }).then((r) => r.json(), () => null);
      if (app?.ok && !("reports" in app)) return { open: false, soon: true, issues: [] };
      throw err;
    });
  /** While the form is closed: the two other ways to us. What was typed before goes into the mail. */
  const closedNote = (all, typed) => {
    // What the page says about writing one isn't true now.
    here.querySelector(".intro").hidden = true;
    return el(
      "div",
      "notice",
      el("p", "", el("b", "", all.soon ? "Reports open here soon. " : "You can't write a report here right now. "), "There are two other ways to tell us:"),
      el("ul", "", el("li", "", "by mail: ", mailTo("Report about Storm Central", typed), ". This is also the way for a security problem, which shouldn't be public."), el("li", "", "on GitHub, where everybody can read it and you need an account: ", link(ISSUES, "Storm Central's issues"), ".")),
    );
  };
  const away = (again) => el("div", "notice", el("p", "", "Our server doesn't answer right now, so the reports can't be shown. The app's warnings don't depend on this page."), el("p", "", "You can write to us: ", mailTo("Storm Central")), again && button("Try again", "btn-secondary btn-sm", again));

  /** The writer's own reports, remembered on this device only. */
  const OWN = "sc-my-reports";
  const own = {
    list() {
      try {
        const l = JSON.parse(localStorage.getItem(OWN) ?? "[]");
        return Array.isArray(l) ? l.filter((x) => typeof x?.id === "string" && typeof x.key === "string") : [];
      } catch {
        return [];
      }
    },
    save(l) {
      try {
        localStorage.setItem(OWN, JSON.stringify(l.slice(0, 50)));
      } catch {
        // Not remembered then; the link still works.
      }
    },
    add(r) {
      own.save([r, ...own.list().filter((x) => x.id !== r.id)]);
    },
    drop(id) {
      own.save(own.list().filter((x) => x.id !== id));
    },
  };
  const ownLink = (r) => `/code/reports/mine/#${r.id}.${r.key}`;

  const thread = (i) =>
    el("ol", "thread", ...i.replies.map((r) => el("li", r.ours ? "ours" : "", el("p", "by", el("b", "", r.ours ? "Storm Central" : "Who reported it"), ", ", when(r.createdAt), r.waiting && ". Waiting: we read it before everybody can."), el("p", "typed", r.body))));
  const pictures = (i) =>
    i.pictures.length > 0 &&
    el(
      "div",
      "shots",
      ...i.pictures.map((p) => {
        const img = Object.assign(new Image(), { src: `${APP}/api/issues/pictures/${encodeURIComponent(p.id)}`, alt: "Picture sent with this report", loading: "lazy", decoding: "async" });
        if (p.width && p.height) [img.width, img.height] = [p.width, p.height];
        const a = link(img.src, img);
        a.rel = "noopener";
        return a;
      }),
    );
  const text = (i) => [el("p", "typed", i.body), i.expected && el("div", "", el("h2", "small", "What they expected"), el("p", "typed", i.expected))];

  // ── The list ────────────────────────────────────────────────────────────
  async function list() {
    const [box, tabs, out, said] = ["#find-report", "#states", "#list", "#said"].map((s) => here.querySelector(s));
    const mine = own.list();
    if (mine.length) here.querySelector("#own").replaceChildren(el("h2", "small", "Yours, on this device"), el("ul", "plain-list", ...mine.map((r) => el("li", "", link(ownLink(r), r.title || "Your report")))));
    let all;
    try {
      all = await first();
    } catch {
      out.replaceChildren(away(() => location.reload()));
      said.textContent = "";
      tabs.hidden = box.form.hidden = true;
      return;
    }
    if (!all.open) {
      here.querySelector("#write").hidden = true;
      here.querySelector("#top").replaceChildren(closedNote(all));
    }
    let state = "all";
    const show = () => {
      const terms = box.value.toLowerCase().split(/\s+/).filter(Boolean);
      const found = all.issues.filter((i) => (state === "all" || i.state === state) && terms.every((t) => `${i.title} ${KINDS[i.kind]} ${stateOf(i)}`.toLowerCase().includes(t)));
      out.replaceChildren(el("ul", "issues", ...found.map((i) => el("li", "", link(`/code/reports/view/?id=${encodeURIComponent(i.id)}`, el("b", "", i.title)), el("p", "", mark(i), el("span", "", KINDS[i.kind] ?? "Report"), el("span", "", answers(i.answers)), when(i.createdAt))))));
      said.textContent = !all.issues.length ? all.open ? "No reports yet. Yours would be the first." : "No reports yet." : found.length ? `${found.length} ${found.length === 1 ? "report" : "reports"}` : "Nothing found. Try another word, or write a report.";
    };
    tabs.replaceChildren(
      ...["all", ...Object.keys(STATES)].map((s) => {
        const n = s === "all" ? all.issues.length : all.issues.filter((i) => i.state === s).length;
        const b = button(`${s === "all" ? "All" : STATES[s]} ${n}`, "btn-secondary btn-sm", () => {
          state = s;
          for (const o of tabs.children) o.setAttribute("aria-pressed", String(o === b));
          show();
        });
        b.setAttribute("aria-pressed", String(s === "all"));
        return b;
      }),
    );
    box.addEventListener("input", show);
    box.form.addEventListener("submit", (e) => e.preventDefault());
    show();
  }

  // ── One report ──────────────────────────────────────────────────────────
  async function view() {
    const id = new URLSearchParams(location.search).get("id") ?? "";
    let i;
    try {
      i = await ask(`/${encodeURIComponent(id)}`);
    } catch (e) {
      here.replaceChildren(e instanceof Refused ? el("div", "notice", el("p", "", "This report isn't here. It may have been deleted, or it isn't public yet."), link("/code/reports/", "All reports", "btn btn-secondary btn-sm")) : away(() => location.reload()));
      return;
    }
    document.title = `${i.title} | Storm Central`;
    document.querySelector("h1").textContent = i.title;
    const same = i.state === "fixed" || i.state === "closed" ? null : button("This happens to me too", "btn-secondary", async () => {
      same.disabled = true;
      try {
        await ask(`/${encodeURIComponent(id)}/same`, {});
        try {
          localStorage.setItem(`sc-same-${id}`, "1");
        } catch {
          // It counts once a day anyway.
        }
        same.textContent = "Thank you, we've noted it";
      } catch {
        same.disabled = false;
        same.textContent = "Not sent. Try again";
      }
    });
    try {
      if (same && localStorage.getItem(`sc-same-${id}`)) [same.disabled, same.textContent] = [true, "You told us this happens to you too"];
    } catch {
      // Then it can be pressed again.
    }
    here.replaceChildren(el("p", "facts", mark(i), el("span", "", KINDS[i.kind] ?? "Report"), i.device && el("span", "", i.device), when(i.createdAt)), ...text(i).filter(Boolean), pictures(i) || "", thread(i), same ? el("p", "", same) : "");
  }

  // ── The form ────────────────────────────────────────────────────────────
  const DRAFT = "sc-report-draft";
  /** Pictures are too large for where the text is kept; the browser's own database holds them. */
  const shelf = (mode, work) =>
    new Promise((resolve, reject) => {
      const open = indexedDB.open("sc-reports", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("pictures");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction("pictures", mode);
        const r = work(tx.objectStore("pictures"));
        tx.oncomplete = () => (open.result.close(), resolve(r?.result));
        tx.onerror = tx.onabort = () => (open.result.close(), reject(tx.error));
      };
    });
  /** Smaller, and drawn anew: what the camera wrote into the file (where, when, which phone) stays behind. The server takes it out once more. */
  async function clean(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(bitmap.width * k)), height: Math.max(1, Math.round(bitmap.height * k)) });
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const as = (type, q) => new Promise((r) => canvas.toBlob(r, type, q));
    let blob = await as("image/webp", 0.85);
    if (!blob || blob.type !== "image/webp") blob = await as("image/jpeg", 0.85);
    if (!blob || blob.size > 2_400_000) throw new Error("too large");
    return blob;
  }
  function deviceNow() {
    const ua = navigator.userAgent;
    const os = /android ([\d.]+)/i.exec(ua)?.[0] ?? (/iphone|ipad|ipod/i.test(ua) || (/mac/i.test(ua) && navigator.maxTouchPoints > 1) ? "iPhone or iPad" : /windows/i.test(ua) ? "Windows" : /mac/i.test(ua) ? "Mac" : /linux/i.test(ua) ? "Linux" : "");
    const [, name, v] = /(Edg|Firefox|FxiOS|SamsungBrowser)\/(\d+)/.exec(ua) ?? /(Chrome|CriOS)\/(\d+)/.exec(ua) ?? /(Safari)\/(\d+)/.exec(ua) ?? [];
    const browser = name && `${{ Edg: "Edge", FxiOS: "Firefox", CriOS: "Chrome", SamsungBrowser: "Samsung Internet" }[name] ?? name}${name === "Safari" ? "" : ` ${v}`}`;
    // The app may say its version when it leads here.
    const app = /^\d+\.\d+\.\d+$/.exec(new URLSearchParams(location.search).get("app") ?? "")?.[0];
    return [os.replace(/^android/i, "Android"), app ? `Storm Central ${app}` : browser].filter(Boolean).join(", ");
  }
  const newKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");

  /**
   * Our own check against spam: eight small puzzles for one report, each a number that gives a hash with 16 zeros in front. A second
   * or two for one browser, done while somebody writes; a lot for a program that wants to send thousands. Our server checks them
   * (src/lib/server/own-check.ts). It takes breaks, so the page stays quick. The browser's own hashing would be slower: it answers
   * each question on its own.
   */
  async function solve(print) {
    const K = new Uint32Array(64);
    const H = new Uint32Array(8);
    for (let n = 2, i = 0; i < 64; n++) {
      let prime = true;
      for (let d = 2; d * d <= n; d++) prime &&= n % d > 0;
      if (!prime) continue;
      if (i < 8) H[i] = (Math.sqrt(n) % 1) * 2 ** 32;
      K[i++] = (Math.cbrt(n) % 1) * 2 ** 32;
    }
    const W = new Uint32Array(64);
    /** The first 32 bits of the SHA-256 of a text shorter than 56 letters. */
    const start = (text) => {
      W.fill(0, 0, 16);
      for (let i = 0; i < text.length; i++) W[i >> 2] |= text.charCodeAt(i) << (24 - (i % 4) * 8);
      W[text.length >> 2] |= 0x80 << (24 - (text.length % 4) * 8);
      W[15] = text.length * 8;
      for (let i = 16; i < 64; i++) {
        const x = W[i - 15];
        const y = W[i - 2];
        W[i] = W[i - 16] + W[i - 7] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10));
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t = (h + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        const u = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        [h, g, f, e, d, c, b, a] = [g, f, e, (d + t) | 0, c, b, a, (t + u) | 0];
      }
      return (a + H[0]) >>> 0;
    };
    const found = [];
    let rest = performance.now() + 12;
    for (let p = 0; p < 8; p++)
      for (let n = 0; ; n++) {
        if (start(`${print}:${p}:${n}`) < 65536) {
          found.push(n);
          break;
        }
        if (n % 128 || performance.now() < rest) continue;
        await new Promise((r) => setTimeout(r));
        rest = performance.now() + 12;
      }
    return [print, ...found].join(".");
  }

  async function form() {
    const f = here.querySelector("form");
    const said = here.querySelector("#said");
    const top = here.querySelector("#top");
    const send = f.querySelector("[type=submit]");
    const shots = here.querySelector("#shots");
    const pick = f.elements.pick;
    let chosen = [];
    let draft = {};
    try {
      draft = JSON.parse(localStorage.getItem(DRAFT) ?? "{}") ?? {};
    } catch {
      // Starts empty.
    }
    // The secret of the link to come, made here and kept with the text: sending the same report twice makes one.
    let key = /^[A-Za-z0-9_-]{43}$/.test(draft.key ?? "") ? draft.key : newKey();
    const device = deviceNow();
    const FIELDS = ["body", "expected", "place", "happened"];
    const kindNow = () => f.elements.kind.value;
    const keep = () => {
      try {
        localStorage.setItem(DRAFT, JSON.stringify({ key, kind: kindNow(), tell: f.elements.tell.checked, ...Object.fromEntries(FIELDS.map((n) => [n, f.elements[n].value])) }));
      } catch {
        // Then it's only in the page.
      }
    };
    const fit = () => {
      const kind = kindNow();
      for (const e of here.querySelectorAll("[data-for]")) e.hidden = !e.dataset.for.split(" ").includes(kind);
      here.querySelector("#body-label").textContent = { warning: "What was wrong?", idea: "What is your idea?", security: "What did you find?" }[kind] ?? "What happened?";
      here.querySelector("#who-reads").textContent = kind === "warning" || kind === "security" ? "Only we can read it." : "Everybody can read it once we've looked at it.";
    };
    for (const n of FIELDS) if (typeof draft[n] === "string") f.elements[n].value = draft[n];
    const wanted = new URLSearchParams(location.search).get("kind") ?? draft.kind;
    for (const r of f.elements.kind) r.checked = r.value === (wanted in KINDS ? wanted : "bug");
    f.elements.tell.checked = draft.tell === true;
    here.querySelector("#device").textContent = device || "your kind of device";
    fit();

    const draw = () => {
      shots.replaceChildren(
        ...chosen.map((b, n) => {
          const url = URL.createObjectURL(b);
          const img = Object.assign(new Image(), { src: url, alt: `Picture ${n + 1}` });
          img.onload = () => URL.revokeObjectURL(url);
          return el("li", "", img, button("Take it out", "btn-secondary btn-sm", () => {
            chosen = chosen.filter((x) => x !== b);
            draw();
            pick.focus();
          }));
        }),
      );
      pick.disabled = chosen.length >= 3;
      shelf("readwrite", (s) => s.put(chosen, "draft")).catch(() => {});
    };
    shelf("readonly", (s) => s.get("draft")).then((l) => Array.isArray(l) && l.length && !chosen.length && ((chosen = l.filter((b) => b instanceof Blob).slice(0, 3)), draw())).catch(() => {});
    pick.addEventListener("change", async () => {
      for (const file of [...pick.files].slice(0, 3 - chosen.length)) {
        try {
          chosen = [...chosen, await clean(file)];
        } catch {
          said.replaceChildren(el("p", "", "One picture couldn't be read. JPEG, PNG and WebP work."));
        }
      }
      pick.value = "";
      draw();
    });
    f.addEventListener("input", () => {
      fit();
      keep();
    });

    let widget = null;
    let proof = "";
    let open;
    const typed = () => FIELDS.map((n) => f.elements[n].value).filter(Boolean).join("\n\n");
    /** Said above the fields, before somebody fills them in for nothing. */
    const closed = (why) => {
      send.disabled = true;
      f.hidden = false;
      top.replaceChildren(el("div", "notice", el("p", "", el("b", "", why), " So nothing can be sent from here."), el("p", "", "What you type is kept on this device. You can also write to us: ", mailTo("Report about Storm Central", typed)), button("Try again", "btn-secondary btn-sm", () => location.reload())));
    };
    // The fields come once it's known that the form is open, or when that takes long.
    const slow = setTimeout(() => {
      f.hidden = false;
      top.replaceChildren(el("p", "fine", "We're still asking whether reports can be sent right now. You can write yours already: it's kept on this device."));
    }, 1500);
    try {
      open = await first();
    } catch {
      closed("Our server doesn't answer right now.");
      return;
    } finally {
      clearTimeout(slow);
    }
    if (!open.open) {
      f.hidden = true;
      top.replaceChildren(closedNote(open, typed));
      return;
    }
    f.hidden = false;
    top.replaceChildren();
    // Shown only now if the browser drew the page ahead: nobody is asked for before they come.
    if (document.prerendering) await new Promise((r) => document.addEventListener("prerenderingchange", r, { once: true }));
    let troubles = 0;
    const beside = el("p", "", "The check that you're a person doesn't work right now, so this can't be sent. Above the form is another way to us.");
    const trouble = () => {
      closed("The check that you're a person doesn't work right now.");
      // On a phone that's out of view for somebody who is writing.
      said.replaceChildren(beside);
    };
    const ready = (t) => {
      proof = t;
      send.disabled = false;
      troubles = 0;
      top.replaceChildren();
      beside.remove();
      if (!once) return;
      once = false;
      f.requestSubmit();
    };
    /** Our own check, for this report's key. The same report sent again needs no new work. */
    let solved = { key: "", proof: "" };
    const work = async () => {
      const mine = key;
      const wait = setTimeout(() => here.querySelector("#person").replaceChildren(el("p", "fine", "One moment: your browser solves a small puzzle that keeps spam out.")), 2500);
      try {
        if (solved.key !== mine) {
          const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`report:${mine}`)));
          solved = { key: mine, proof: await solve([...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("")) };
        }
        ready(solved.proof);
      } catch {
        trouble();
      } finally {
        clearTimeout(wait);
        here.querySelector("#person").replaceChildren();
      }
    };
    const check = document.createElement("script");
    check.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=scPerson";
    check.async = true;
    check.onerror = () => closed("The check that you're a person couldn't be loaded. Something in your browser or network may block it.");
    window.scPerson = () => {
      widget = window.turnstile.render("#person", {
        sitekey: open.siteKey,
        action: "report",
        theme: "dark",
        size: "flexible",
        callback: ready,
        "expired-callback": () => {
          proof = "";
          send.disabled = true;
        },
        // It tries again by itself, and mostly that works. Not always: then somebody has to be told as well.
        "error-callback": () => {
          proof = "";
          if (++troubles >= 3) trouble();
          else setTimeout(() => !proof && troubles && trouble(), 15_000);
          return true;
        },
      });
    };
    let busy = false;
    /** Sends once more by itself, as soon as there's a new proof. */
    let once = false;
    let renewed = false;
    if (open.siteKey) document.head.append(check);
    else void work();
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy || !proof) return;
      keep();
      busy = send.disabled = true;
      send.textContent = "Sending …";
      const kind = kindNow();
      const data = new FormData();
      data.set("kind", kind);
      for (const n of FIELDS) if (f.elements[n].value.trim() && !f.elements[n].closest("[hidden]")) data.set(n, f.elements[n].value);
      if (f.elements.tell.checked && device) data.set("device", device);
      data.set("key", key);
      for (const b of chosen) data.append("picture", b, "picture");
      try {
        const done = await ask("", data, 60_000, proof);
        // Only now is it sent: the server has said so.
        const title = f.elements.body.value.trim().split("\n")[0].slice(0, 80);
        own.add({ id: done.id, key, title });
        try {
          localStorage.removeItem(DRAFT);
          await shelf("readwrite", (s) => s.delete("draft"));
        } catch {
          // An old draft may show up once more.
        }
        location.replace(`/code/reports/mine/?sent=${done.danger ? "danger" : "1"}${done.without ? "&without=1" : ""}#${done.id}.${key}`);
      } catch (err) {
        busy = false;
        send.textContent = "Send report";
        proof = "";
        if (err instanceof Refused && err.status === 409 && err.other && !renewed) {
          // Our answer to an earlier try got lost and the text was changed since: that one is there, and this one is a new report.
          own.add({ id: err.other, key, title: "An earlier version of your report" });
          key = newKey();
          keep();
          once = renewed = true;
        }
        if (open.siteKey) window.turnstile?.reset(widget);
        else void work();
        if (once) return void said.replaceChildren(el("p", "", "An earlier version of this report has arrived already. Sending this one as a new report …"));
        const mail = mailTo("Report about Storm Central", typed);
        said.replaceChildren(el("p", "", el("b", "", "Not sent yet. "), err instanceof Refused ? err.message : "Our server didn't answer."), el("p", "", "Your text and pictures are kept on this device. Press Send again, or write to us: ", mail));
        said.scrollIntoView({ block: "nearest" });
      }
    });
  }

  // ── The writer's own page ───────────────────────────────────────────────
  async function mine() {
    const [id = "", key = ""] = location.hash.slice(1).split(".");
    const h1 = document.querySelector("h1");
    /** Says it where somebody will notice: in view, and read out. */
    const tell = (box) => {
      box.setAttribute("role", "status");
      box.tabIndex = -1;
      box.scrollIntoView({ block: "center" });
      box.focus({ preventScroll: true });
    };
    const DANGER = "If you or somebody else is in danger, call 911 now: nobody may be reading this.";
    const note = (words, danger) => el("div", `notice ${danger ? "bad" : "good"}`, danger && el("p", "", el("b", "", DANGER)), el("p", "", words));
    const notHere = () => (h1.textContent = "Your report", here.replaceChildren(el("div", "notice", el("p", "", "This link doesn't lead to a report. It may have been deleted, or a part of the link is missing."), link("/code/reports/", "All reports", "btn btn-secondary btn-sm"))));
    if (!/^[a-z0-9]{12}$/.test(id) || !/^[A-Za-z0-9_-]{43}$/.test(key)) return notHere();
    const asked = new URLSearchParams(location.search);
    const sent = asked.get("sent");
    const without = asked.get("without") ? " We couldn't take your pictures just now." : "";
    const show = (i, said) => {
      h1.textContent = i.title;
      const url = `${location.origin}${ownLink({ id, key })}`;
      const box = Object.assign(el("input"), { value: url, readOnly: true, id: "own-link" });
      box.addEventListener("focus", () => box.select());
      const copy = button("Copy the link", "btn-secondary btn-sm", () => navigator.clipboard.writeText(url).then(() => (copy.textContent = "Copied"), () => box.focus()));
      const area = Object.assign(el("textarea"), { id: "more", rows: 4, maxLength: 2000 });
      const problem = el("div", "said");
      problem.setAttribute("role", "status");
      const post = Object.assign(el("button", "btn btn-primary btn-sm", "Send answer"), { type: "submit" });
      const more = el("form", "more", Object.assign(el("label", "", "Write more"), { htmlFor: "more" }), area, post, problem);
      more.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (area.value.trim().length < 2) return;
        post.disabled = true;
        try {
          const now = await ask("/mine", { action: "answer", id, key, body: area.value });
          show(now, note("Your answer has arrived.", now.danger));
        } catch (err) {
          post.disabled = false;
          problem.replaceChildren(el("p", "", el("b", "", "Not sent yet. "), err instanceof Refused ? err.message : "Our server didn't answer. Your text is still here: try again."));
        }
      });
      const drop = button("Delete my report", "btn-secondary btn-sm", async () => {
        if (!confirm("Delete your report with its pictures and answers for good?")) return;
        try {
          await ask("/mine", { action: "delete", id, key });
          own.drop(id);
          h1.textContent = "Your report";
          const gone = el("div", "notice", el("p", "", "Your report is deleted."), link("/code/reports/", "All reports", "btn btn-secondary btn-sm"));
          here.replaceChildren(gone);
          tell(gone);
        } catch (err) {
          if (err instanceof Refused && err.status === 404) return (own.drop(id), notHere());
          problem.replaceChildren(el("p", "", "It couldn't be deleted just now. Try again."));
        }
      });
      here.replaceChildren(
        i.refused ? el("div", "notice", el("p", "", "We've refused this report: nobody else will read it. It's deleted for good after 30 days, or now if you press Delete my report.")) : said || "",
        el("p", "facts", !i.refused && mark(i), el("span", "", KINDS[i.kind] ?? "Report"), when(i.createdAt), el("span", "", i.refused ? "Refused" : i.private ? "Only we can read it" : i.shown ? "Everybody can read it" : "Waiting: we read it before everybody can")),
        ...text(i).filter(Boolean),
        i.place || i.happened ? el("p", "fine", [i.place, i.happened].filter(Boolean).join(", ")) : "",
        i.pictures.length && !i.refused ? el("p", "fine", `${i.pictures.length} ${i.pictures.length === 1 ? "picture" : "pictures"} sent with it.`) : "",
        thread(i),
        i.refused ? problem : more,
        el("section", "yours", el("h2", "small", "Your link"), el("p", "fine", "Keep it to come back here. Whoever has it can answer and delete too. We can't send it again."), Object.assign(el("label", "sr", "Your link"), { htmlFor: "own-link" }), box, el("div", "buttons", copy, drop)),
      );
      if (said && !i.refused) tell(said);
    };
    try {
      const i = await ask("/mine", { action: "read", id, key });
      own.add({ id, key, title: i.title });
      const arrived = (i.private && i.kind === "warning" ? "Your report has arrived. At night nobody may be there to read it. Always follow official warnings." : "Your report has arrived. Thank you.") + without;
      show(i, sent && note(arrived, sent === "danger"));
      if (sent) history.replaceState(null, "", `${location.pathname}${location.hash}`);
    } catch (e) {
      if (e instanceof Refused && e.status === 404) return (own.drop(id), notHere());
      here.replaceChildren(e instanceof Refused ? el("div", "notice", el("p", "", e.message)) : away(() => location.reload()));
    }
  }
  if (here.dataset.page === "mine") addEventListener("hashchange", () => void mine());
  void { list, view, form, mine }[here.dataset.page]();
})();
