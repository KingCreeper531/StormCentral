/**
 * The on-air picture (layout.ts) on a canvas, for the frames of an exported
 * video. The same shapes the screen draws as SVG (components/broadcast/air-graphics.tsx).
 */
import type { AirLayout, AirShape } from "./layout";

/** The shield beside "National Weather Service", in a box of 24 by 24. */
export const SHIELD = "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z";
export const SHIELD_LINE = 2.6;

export interface PaintOptions {
  /** Canvas pixels to one of the picture's. */
  scale: number;
  fontFamily: string;
  /** The station's logo, already decoded. */
  logo: CanvasImageSource | null;
}

/** Letters with space between them, where the browser can't do that itself. */
function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number, put: (text: string, x: number, y: number) => void) {
  const own = "letterSpacing" in (ctx as object);
  if (own) ctx.letterSpacing = `${spacing}px`;
  if (own || !spacing) return put(text, x, y);
  let before = "";
  for (const c of text) {
    put(c, x + ctx.measureText(before).width + spacing * before.length, y);
    before += c;
  }
}

/** An image inside a square, whole and in the middle. */
function contain(ctx: CanvasRenderingContext2D, img: CanvasImageSource, x: number, y: number, size: number) {
  const box = img as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  const w = box.naturalWidth || Number(box.width) || size;
  const h = box.naturalHeight || Number(box.height) || size;
  const k = Math.min(size / w, size / h);
  ctx.drawImage(img, x + (size - w * k) / 2, y + (size - h * k) / 2, w * k, h * k);
}

function shapes(ctx: CanvasRenderingContext2D, list: readonly AirShape[], o: PaintOptions) {
  for (const s of list) {
    ctx.globalAlpha = "alpha" in s ? (s.alpha ?? 1) : 1;
    if (s.t === "rect") {
      ctx.fillStyle = s.fill;
      if (s.r && typeof ctx.roundRect === "function") {
        ctx.beginPath();
        ctx.roundRect(s.x, s.y, s.w, s.h, s.r);
        ctx.fill();
      } else ctx.fillRect(s.x, s.y, s.w, s.h);
    } else if (s.t === "text") {
      ctx.font = `${s.weight} ${s.size}px ${o.fontFamily}`;
      const { halo } = s;
      if (halo) {
        ctx.strokeStyle = halo.color;
        ctx.lineWidth = halo.width;
        ctx.lineJoin = "round";
        spaced(ctx, s.text, s.x, s.y, s.spacing, (text, x, y) => ctx.strokeText(text, x, y));
      }
      ctx.fillStyle = s.fill;
      spaced(ctx, s.text, s.x, s.y, s.spacing, (text, x, y) => ctx.fillText(text, x, y));
    } else if (s.t === "logo") {
      if (o.logo) contain(ctx, o.logo, s.x, s.y, s.size);
    } else if (s.t === "shield") {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(s.size / 24, s.size / 24);
      ctx.strokeStyle = s.fill;
      ctx.lineWidth = SHIELD_LINE;
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.stroke(new Path2D(SHIELD));
      ctx.restore();
    } else {
      // The ticker that scrolls stands still at its start.
      ctx.save();
      ctx.beginPath();
      ctx.rect(s.x, s.y, s.w, s.h);
      ctx.clip();
      ctx.translate(s.x, s.y);
      shapes(ctx, s.shapes, o);
      ctx.restore();
    }
  }
}

export function paintAir(ctx: CanvasRenderingContext2D, layout: Pick<AirLayout, "shapes">, o: PaintOptions) {
  ctx.save();
  ctx.scale(o.scale, o.scale);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  shapes(ctx, layout.shapes, o);
  ctx.restore();
}
