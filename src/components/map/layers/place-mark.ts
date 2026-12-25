import type { nameRule } from "@/lib/map-marks";
import { nameSpot } from "@/lib/map-marks";
import { wordColors, type MapLook, type MarkColors } from "@/lib/map-mark-colors";
import { halo } from "./mark-dom";

/**
 * The place's disc and its name, as ./user-marker has them on the map and radar/early-place on the picture before it.
 * `put` sets the name beside the disc, which stands at `at`, and says how far both reach from its middle.
 */
export function placeMark(o: { small: boolean; colors: MarkColors; /** Null: no name. */ label: string | null; /** What the words lie on. */ look: MapLook; /** The disc, for a screen reader. */ says: string }) {
  const { small, colors } = o;
  const size = small ? 18.5 : 20.5;
  const r = size / 2;
  const el = document.createElement("div");
  el.className = "pointer-events-none";
  el.style.cssText = `width:${size}px;height:${size}px`;
  const disc = document.createElement("div");
  disc.className = "grid size-full place-items-center rounded-full";
  disc.style.cssText = `background:${colors.ink};border:2.5px solid ${colors.frame};box-sizing:border-box`;
  disc.setAttribute("role", "img");
  disc.setAttribute("aria-label", o.says);
  const dot = document.createElement("span");
  dot.className = "block rounded-full";
  dot.style.cssText = `width:${size * 0.42}px;height:${size * 0.42}px;background:${colors.dot}`;
  disc.append(dot);
  el.append(disc);
  const text = document.createElement("span");
  if (o.label) {
    // Over a storm's colours dark on light reads best on every map; on a quiet map the words follow the map.
    const words = wordColors(o.look, colors);
    text.textContent = o.label;
    text.dataset.mapName = "";
    text.style.cssText = `position:absolute;white-space:nowrap;font-family:var(--font-sans);font-weight:700;font-size:${small ? 15 : 16}px;line-height:20px;color:${words.text};text-shadow:${halo(words.halo, 2.2)}`;
    el.append(text);
  }
  const put = (at: { x: number; y: number }, box: { clientWidth: number; clientHeight: number }, rule: ReturnType<typeof nameRule>) => {
    const [w, h] = [text.offsetWidth, text.offsetHeight];
    const { x, y } = nameSpot({ at, map: { w: box.clientWidth, h: box.clientHeight }, size: { w, h }, r }, rule);
    text.style.left = `${r + x}px`;
    text.style.top = `${r + y}px`;
    return { x0: Math.min(-r, x), x1: Math.max(r, x + w), y0: Math.min(-r, y), y1: Math.max(r, y + h) };
  };
  return { el, r, put };
}
