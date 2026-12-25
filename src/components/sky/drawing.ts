import { project, turn, type Attitude, type Picture } from "@/lib/sky/view";

/** A made-up picture for the camera view's trial: plains, a few trees and a grain bin, and the storm where it really stood. */
export interface DrawnStorm {
  bearing: number;
  topUp: number;
  /** Half the width of its tower, degrees. */
  half: number;
}

const bumps = (i: number) => 0.5 + 0.5 * Math.sin(i * 12.9898) * Math.cos(i * 4.1414);

export function drawPicture(ctx: CanvasRenderingContext2D, at: Attitude, pic: Picture, storm: DrawnStorm) {
  const { width: w, height: h } = pic;
  const spot = (bearing: number, up: number) => project(turn(bearing), up, at, pic);
  const horizon = spot(-at.alpha, 0)?.y ?? h * 0.6;
  const sky = ctx.createLinearGradient(0, horizon - h * 0.9, 0, horizon);
  sky.addColorStop(0, "#46668c");
  sky.addColorStop(0.7, "#9db4c4");
  sky.addColorStop(1, "#e2d5b8");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const puff = (bearing: number, up: number, size: number, color: string) => {
    const p = spot(bearing, up);
    if (!p) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, (size * pic.focal * Math.PI) / 180, 0, 7);
    ctx.fill();
  };
  const { bearing: b, topUp: top, half } = storm;
  // Its flat top spreads downwind, wider than the rain under it.
  for (let i = 0; i < 70; i++) puff(b - half * 1.2 + (i / 70) * half * 4, top - 0.7 - bumps(i) * 1.5, half * 0.2 + bumps(i + 9), i % 3 ? "#b9c2cc" : "#d0d5da");
  for (let i = 0; i < 150; i++) {
    const up = 2 + (i / 150) * (top - 2.5);
    const side = (bumps(i * 3) * 2 - 1) * half * (0.75 + 0.25 * bumps(i));
    puff(b + side, up, half * (0.24 + 0.12 * bumps(i + 40)), side > 0 ? "#7e8b9b" : up > top * 0.4 ? "#d9dadb" : "#8f9aa8");
  }
  // The dark base and the rain.
  const [l, r] = [spot(b - half, 3), spot(b + half, 3)];
  const [lg, rg] = [spot(b - half * 0.8, 0), spot(b + half * 0.9, 0)];
  if (l && r && lg && rg) {
    ctx.fillStyle = "rgba(62,74,92,0.82)";
    ctx.beginPath();
    for (const [i, p] of [l, r, rg, lg].entries()) if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
    ctx.fill();
  }
  ctx.fillStyle = "#7d8455";
  ctx.fillRect(0, horizon, w, h);
  ctx.fillStyle = "#6a7348";
  for (let i = 0; i < 72; i++) {
    const p = spot(i * 5 + bumps(i) * 4, 0);
    if (p && i % 3 === 0) {
      const s = ((1.1 + bumps(i)) * pic.focal * Math.PI) / 180;
      ctx.fillStyle = "#454f36";
      ctx.beginPath();
      ctx.arc(p.x, p.y - s * 0.6, s * 0.8, 0, 7);
      ctx.fill();
      ctx.fillRect(p.x - s * 0.1, p.y - s * 0.3, s * 0.2, s * 0.5);
    }
  }
  const bin = spot(b + 17, 0);
  if (bin) {
    const s = (2.2 * pic.focal * Math.PI) / 180;
    ctx.fillStyle = "#c9ced1";
    ctx.fillRect(bin.x - s / 2, bin.y - s, s, s * 1.1);
    ctx.beginPath();
    ctx.moveTo(bin.x - s * 0.55, bin.y - s);
    ctx.lineTo(bin.x, bin.y - s * 1.4);
    ctx.lineTo(bin.x + s * 0.55, bin.y - s);
    ctx.fill();
  }
}
