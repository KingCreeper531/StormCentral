/**
 * Draws fills and lines of a MapLibre style on a plain canvas, from the very same layers the map gets: the opening
 * picture (./opening-picture) stands in for the map for a moment, and has to look like it without a second set of
 * colours and widths. It knows the expressions these layers use; a layer with anything else is left out.
 */
import { asExpression } from "../map-place-label";
import type { BaseLayer } from "./style";

export interface Shape {
  type: "Point" | "LineString" | "Polygon";
  props: Record<string, unknown>;
  /** Puts its outline into the path that's open. */
  trace(ctx: Pick<CanvasRenderingContext2D, "moveTo" | "lineTo" | "closePath">): void;
}
type At = Pick<Shape, "type" | "props"> & { zoom: number };

/** Between two stops: numbers in proportion, anything else (colours, dashes) as at the last stop passed. */
function between(stops: readonly (readonly [number, unknown])[], x: number, at: At, base = 1): unknown {
  let i = 0;
  while (i + 1 < stops.length && x >= stops[i + 1]![0]) i++;
  const [x0, v0] = stops[i]!;
  const low = evaluate(v0, at);
  const next = stops[i + 1];
  if (!next || x <= x0) return low;
  const high = evaluate(next[1], at);
  if (typeof low !== "number" || typeof high !== "number") return low;
  const t = base === 1 ? (x - x0) / (next[0] - x0) : (base ** (x - x0) - 1) / (base ** (next[0] - x0) - 1);
  return low + (high - low) * t;
}
const pairs = (list: readonly unknown[]) => Array.from({ length: Math.floor(list.length / 2) }, (_, i) => [list[i * 2], list[i * 2 + 1]] as [number, unknown]);

/** The value of a style expression (or an old zoom function, `{stops}`) for one shape. Throws at what it doesn't know. */
export function evaluate(e: unknown, at: At): unknown {
  if (e && typeof e === "object" && !Array.isArray(e)) {
    const { stops, base, property } = e as { stops?: [number, unknown][]; base?: number; property?: string };
    if (!stops || property) throw new Error("unknown function");
    return between(stops, at.zoom, at, base);
  }
  if (!Array.isArray(e) || typeof e[0] !== "string") return e;
  const [op, ...a] = e as [string, ...unknown[]];
  const v = (i: number) => evaluate(a[i], at);
  switch (op) {
    case "literal": return a[0];
    case "zoom": return at.zoom;
    case "geometry-type": return at.type;
    case "get": return at.props[a[0] as string] ?? null;
    case "has": return a[0] as string in at.props;
    case "!": return !v(0);
    case "all": return a.every((x) => evaluate(x, at));
    case "any": return a.some((x) => evaluate(x, at));
    case "==": return v(0) === v(1);
    case "!=": return v(0) !== v(1);
    case "<": return (v(0) as number) < (v(1) as number);
    case "<=": return (v(0) as number) <= (v(1) as number);
    case ">": return (v(0) as number) > (v(1) as number);
    case ">=": return (v(0) as number) >= (v(1) as number);
    case "*": return a.reduce<number>((n, x) => n * (evaluate(x, at) as number), 1);
    case "in": return (v(1) as unknown[]).includes(v(0));
    case "coalesce": return a.map((x) => evaluate(x, at)).find((x) => x != null) ?? null;
    case "case": {
      for (const [when, then] of pairs(a)) if (evaluate(when, at)) return evaluate(then, at);
      return v(a.length - 1);
    }
    case "match": {
      const input = v(0);
      for (const [label, then] of pairs(a.slice(1, -1))) if (Array.isArray(label) ? (label as unknown[]).includes(input) : label === input) return evaluate(then, at);
      return v(a.length - 1);
    }
    case "step": {
      let out = a[1];
      for (const [from, then] of pairs(a.slice(2))) if ((v(0) as number) >= from) out = then;
      return evaluate(out, at);
    }
    case "interpolate": {
      const [kind, base] = a[0] as [string, number?];
      if (kind !== "linear" && kind !== "exponential") throw new Error(kind);
      return between(pairs(a.slice(2)), v(1) as number, at, base);
    }
    default: throw new Error(`unknown expression ${op}`);
  }
}

/** Whether a layer draws at all at this zoom. */
export const drawsAt = (l: BaseLayer, zoom: number) => l.layout?.visibility !== "none" && zoom >= (l.minzoom ?? 0) && zoom < (l.maxzoom ?? 25);

/** Draws one fill or line layer. Widths are in the canvas' units. */
export function paintLayer(ctx: CanvasRenderingContext2D, layer: BaseLayer, shapes: readonly Shape[], zoom: number): void {
  if (!drawsAt(layer, zoom) || (layer.type !== "fill" && layer.type !== "line")) return;
  const fill = layer.type === "fill";
  const filter = asExpression(layer.filter);
  const p = layer.paint ?? {};
  ctx.lineJoin = (layer.layout?.["line-join"] as CanvasLineJoin | undefined) ?? "miter";
  ctx.lineCap = (layer.layout?.["line-cap"] as CanvasLineCap | undefined) ?? "butt";
  // Shapes of one look in a row are one path: their edges don't show twice.
  let look = "";
  const flush = () => {
    if (look && fill) ctx.fill("evenodd");
    else if (look) ctx.stroke();
    look = "";
  };
  try {
    for (const s of shapes) {
      const at: At = { zoom, type: s.type, props: s.props };
      if (s.type === "Point" || (fill && s.type !== "Polygon") || !evaluate(filter, at)) continue;
      const get = (k: string, fallback: unknown) => evaluate(p[`${layer.type}-${k}`], at) ?? fallback;
      const color = get("color", "#000000") as string;
      const alpha = get("opacity", 1) as number;
      const width = fill ? 0 : (get("width", 1) as number);
      if (!alpha || (!fill && !width)) continue;
      const dash = fill ? [] : ((get("dasharray", []) as number[]).map((n) => n * width) ?? []);
      const next = `${color} ${alpha} ${width} ${dash}`;
      if (next !== look || alpha < 1) {
        flush();
        look = next;
        ctx.globalAlpha = alpha;
        if (fill) ctx.fillStyle = color;
        else {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.setLineDash(dash.some((n) => n > 0) ? dash : []);
        }
        ctx.beginPath();
      }
      s.trace(ctx);
    }
    flush();
  } catch {
    // An expression this doesn't know: the map draws that layer when it's there.
  }
  ctx.globalAlpha = 1;
}
