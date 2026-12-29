// One photo, turned into 3D: pictures from all the way round, shown one at a time under a finger, the mouse or the slider.
// Each tornado's pictures are one file (how many, how long each one is, then the pictures), loaded only when somebody asks for it.
for (const box of document.querySelectorAll(".turn")) {
  const figure = box.closest("figure");
  const [canvas, first, button] = ["canvas", "img", "button"].map((x) => box.querySelector(x));
  const side = figure.querySelector(".turn-side");
  const slide = figure.querySelector(".turn-slide");
  const help = figure.querySelector(".turn-help");
  const how = help.dataset.how;
  const label = button.innerHTML;
  button.hidden = false;
  let pictures = [];
  let now = 0;

  const show = (to) => {
    const n = pictures.length;
    now = ((Math.round(to) % n) + n) % n;
    canvas.getContext("2d").drawImage(pictures[now], 0, 0, canvas.width, canvas.height);
    slide.value = now;
    const degrees = Math.round((now * 360) / n);
    const away = Math.min(degrees, 360 - degrees);
    // Where the photo's sky fits only the photo's own side, one step beside it already has a sky we made.
    const ours = box.dataset.sky === "ours";
    const source = box.dataset.from ?? "photo";
    const near = ours ? `Close to the side in the ${source}, but the sky and the cloud are a guess` : `Close to the side in the ${source}`;
    const words = away === 0 ? `The side in the ${source}` : away <= 15 ? near : `A guess: the ${source} doesn't show this side`;
    side.classList.toggle("seen", away === 0 || (away <= 15 && !ours));
    if (side.textContent !== words) side.textContent = words;
    slide.setAttribute("aria-valuetext", `${degrees} degrees. ${words}`);
  };

  const load = async () => {
    const answer = await fetch(box.dataset.pictures);
    if (!answer.ok || !answer.body) throw new Error(`pictures: ${answer.status}`);
    const all = Number(answer.headers.get("content-length"));
    const parts = [];
    let got = 0;
    const reader = answer.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      parts.push(part.value);
      got += part.value.length;
      if (all) button.textContent = `Loading ${Math.min(99, Math.floor((got / all) * 100))}%`;
    }
    const data = await new Blob(parts).arrayBuffer();
    const head = new DataView(data);
    const n = head.getUint32(0, true);
    let at = 4 + 4 * n;
    if (!n || n > 360 || at > data.byteLength) throw new Error("pictures: not the right file");
    const sizes = Array.from({ length: n }, (_, i) => head.getUint32(4 + 4 * i, true));
    if (sizes.reduce((sum, size) => sum + size, at) !== data.byteLength) throw new Error("pictures: not the right file");
    return Promise.all(
      sizes.map(async (size) => {
        const picture = new Image();
        picture.src = URL.createObjectURL(new Blob([data.slice(at, (at += size))], { type: "image/webp" }));
        await picture.decode();
        return picture;
      }),
    );
  };

  button.addEventListener("click", async () => {
    if (button.getAttribute("aria-disabled")) return;
    button.setAttribute("aria-disabled", "true");
    button.textContent = "Loading";
    help.textContent = "";
    try {
      pictures = await load();
    } catch {
      button.removeAttribute("aria-disabled");
      button.innerHTML = label;
      help.textContent = "The pictures didn't load. Please try again.";
      return;
    }
    slide.max = pictures.length - 1;
    show(0);
    const focused = document.activeElement === button;
    first.hidden = button.hidden = true;
    canvas.hidden = side.hidden = slide.hidden = false;
    box.classList.add("on");
    help.textContent = how;
    if (focused) slide.focus({ preventScroll: true });
  });

  let from = null;
  box.addEventListener("pointerdown", (e) => {
    if (!pictures.length || e.button) return;
    if (!e.isPrimary) {
      // A second finger enlarges the page, so the tornado goes back to where the first one took it.
      if (from) show(from.now);
      from = null;
      return;
    }
    from = { x: e.clientX, now };
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener("pointermove", (e) => from && e.isPrimary && show(from.now - ((e.clientX - from.x) / box.clientWidth) * pictures.length * 0.6));
  for (const end of ["pointerup", "pointercancel"]) box.addEventListener(end, () => (from = null));
  slide.addEventListener("input", () => show(Number(slide.value)));
}
