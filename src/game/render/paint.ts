// Small painting helpers shared by every canvas renderer.

import type { Camera } from '../geom';
import { project, type Vec } from '../geom';

type Rgb = [number, number, number];

/** Accepts the hex and rgb() strings this renderer produces, so colors can be shaded repeatedly. */
function parseColor(color: string): Rgb {
  const s = color.trim();
  if (s.startsWith('#')) {
    const h = s.slice(1);
    if (h.length === 3 || h.length === 4) {
      return [
        parseInt(h[0] + h[0], 16),
        parseInt(h[1] + h[1], 16),
        parseInt(h[2] + h[2], 16),
      ];
    }
    if (h.length === 6 || h.length === 8) {
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
  }
  const match = s.match(/rgba?\(([^)]+)\)/i);
  if (match) {
    const parts = match[1].split(',').map((v) => Number.parseFloat(v));
    const safe = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(255, v)) : 0);
    return [safe(parts[0]), safe(parts[1]), safe(parts[2])];
  }
  return [0, 0, 0];
}

export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = parseColor(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseColor(a);
  const [br, bg, bb] = parseColor(b);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

export function shade(hex: string, amount: number): string {
  return amount >= 0 ? mixHex(hex, '#ffffff', amount) : mixHex(hex, '#000000', -amount);
}

export function rgba(hex: string, alpha: number): string {
  return withAlpha(hex, alpha);
}

export function softRadial(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r0: number,
  r1: number,
  inner: string,
  outer: string,
): void {
  const g = ctx.createRadialGradient(x, y, Math.max(0.01, r0), x, y, Math.max(r0 + 0.01, r1));
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r1, 0, Math.PI * 2);
  ctx.fill();
}

export function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
}

export function fillEllipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
): void {
  ellipse(ctx, x, y, rx, ry);
  ctx.fillStyle = color;
  ctx.fill();
}

export function groundShadow(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  x: number,
  y: number,
  r: number,
  alpha = 0.3,
): void {
  const p = project(cam, x, y);
  const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r * 26 * cam.scale);
  g.addColorStop(0, `rgba(6, 12, 10, ${alpha})`);
  g.addColorStop(0.65, `rgba(6, 12, 10, ${alpha * 0.5})`);
  g.addColorStop(1, 'rgba(6, 12, 10, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r * 30 * cam.scale, r * 15 * cam.scale, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function isoPolygon(ctx: CanvasRenderingContext2D, cam: Camera, pts: Vec[], close = true): void {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const p = project(cam, pts[i].x, pts[i].y);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  if (close) ctx.closePath();
}

export function strokeIsoPolyline(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  pts: Vec[],
  color: string,
  width: number,
  dash: number[] = [],
): void {
  if (pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (dash.length) ctx.setLineDash(dash);
  ctx.beginPath();
  const p0 = project(cam, pts[0].x, pts[0].y);
  ctx.moveTo(p0.x, p0.y);
  for (let i = 1; i < pts.length; i++) {
    const p = project(cam, pts[i].x, pts[i].y);
    ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.restore();
}

export function screenAngle(cam: Camera, x: number, y: number, angle: number): number {
  // Convert a tile-space direction into its projected screen angle.
  const sx = (Math.cos(angle) - Math.sin(angle)) * cam.scale;
  const sy = (Math.cos(angle) + Math.sin(angle)) * cam.scale;
  return Math.atan2(sy, sx);
}

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function diamond(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - ry);
  ctx.lineTo(x + rx, y);
  ctx.lineTo(x, y + ry);
  ctx.lineTo(x - rx, y);
  ctx.closePath();
}

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}
