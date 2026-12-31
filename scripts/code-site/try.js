// "Try it" on the Stormy page. The program is compiled and run in a worker (website/code-try.js, made from src/lib/stormy), which is
// ended when it takes too long: a loop without an end can't stop the page.
(() => {
  const area = document.getElementById("program");
  const inputs = document.getElementById("inputs");
  const answer = document.getElementById("answer");
  const address = document.currentScript.dataset.worker;
  const LONGEST = 2500;
  /** The sliders for the inputs of this program; others get a plain one. [words, unit, from, to, step, start] */
  const KNOWN = {
    echo: ["Strength of the echo", "dBZ", 0, 70, 1, 42],
    cc: ["Evenness (1 is steady rain)", "", 0, 1, 0.01, 0.87],
    zdr: ["Shape of the drops", "dB", -4, 6, 0.1, 0.5],
    nrot: ["Rotation", "", 0, 3, 0.1, 1],
    spread: ["Gusts", "m/s", 0, 14, 0.5, 6],
  };
  const first = area.value;
  const values = new Map();
  let worker = null;
  let ready = false;
  let busy = false;
  let again = false;
  let clock;
  let shown = "";

  const say = (...what) => answer.replaceChildren(...what);
  const text = (tag, s) => Object.assign(document.createElement(tag), { textContent: s });

  function sliders(params) {
    const key = JSON.stringify(params.map((p) => [p.name, p.unit]));
    if (key === shown) return;
    shown = key;
    inputs.replaceChildren(
      ...params.map((p, i) => {
        const [words, unit, from, to, step, start] = (Object.hasOwn(KNOWN, p.name) && KNOWN[p.name]) || [p.name, p.unit, 0, 100, 1, 50];
        if (!values.has(p.name)) values.set(p.name, start);
        const div = document.createElement("div");
        div.className = "slider";
        const label = document.createElement("label");
        const out = document.createElement("output");
        const input = Object.assign(document.createElement("input"), { type: "range", id: `in-${i}`, min: from, max: to, step });
        input.value = values.get(p.name);
        label.htmlFor = input.id;
        const show = () => {
          out.textContent = `${input.value}${unit ? ` ${unit}` : ""}`;
          input.setAttribute("aria-valuetext", out.textContent);
        };
        input.addEventListener("input", () => {
          values.set(p.name, Number(input.value));
          show();
          go();
        });
        show();
        label.append(text("span", words), out);
        div.append(label, input);
        return div;
      }),
    );
  }

  function start() {
    worker = new Worker(address);
    ready = false;
    worker.onmessage = ({ data }) => {
      if (data.ready) {
        ready = true;
        return go();
      }
      clearTimeout(clock);
      busy = false;
      if (data.params) sliders(data.params);
      if (data.error) {
        say(text("p", "This program doesn't work yet:"), text("pre", data.error));
      } else if (data.need) again = true;
      else if (data.results.length === 0) say(text("p", "It ran, but it gives nothing back."));
      else {
        const known = data.name === "probability" && data.results.length === 1;
        say(...data.results.flatMap((r) => {
          const n = r.value === null ? "No answer" : typeof r.value === "boolean" ? (r.value ? "Yes" : "No") : `${Number(r.value.toFixed(known ? 0 : 3))}${r.unit === "percent" ? "%" : r.unit ? ` ${r.unit}` : ""}`;
          return [text("b", n), text("p", known ? "that this is debris in the air." : `${data.name}${r.name ? `, ${r.name}` : ""}`)];
        }));
      }
      if (again) {
        again = false;
        go();
      }
    };
    worker.onerror = () => {
      clearTimeout(clock);
      busy = false;
      worker = null;
      say(text("p", "Trying it doesn't work in this browser. The program itself is above."));
    };
  }

  function go() {
    if (!worker) return;
    if (busy || !ready) {
      again = busy;
      return;
    }
    busy = true;
    worker.postMessage({ source: area.value, values: Object.fromEntries(values) });
    clock = setTimeout(() => {
      worker.terminate();
      busy = false;
      again = false;
      say(text("p", "It took too long, so it was stopped. Is there a loop that never ends?"));
      const wait = area.value;
      start();
      // The same program isn't started again by itself.
      worker.onmessage = ((then) => (e) => (e.data.ready ? ((ready = true), area.value !== wait && go()) : then(e)))(worker.onmessage);
    }, LONGEST);
  }

  let typing;
  area.addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(go, 350);
  });
  document.getElementById("again").addEventListener("click", () => {
    area.value = first;
    values.clear();
    shown = "";
    go();
    area.focus();
  });
  say(text("p", "One moment …"));
  start();
})();
