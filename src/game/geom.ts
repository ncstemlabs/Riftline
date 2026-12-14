// Geometry helpers for the isometric world. All map coordinates are in tiles.

export interface Vec {
  x: number;
  y: number;
}

export const TILE_W = 64;
export const TILE_H = 38;

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Vec, s: number): Vec => ({ x: a.x * s, y: a.y * s });
export const len = (a: Vec): number => Math.hypot(a.x, a.y);
export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerpVec = (a: Vec, b: Vec, t: number): Vec => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const smoothstep = (t: number): number => t * t * (3 - 2 * t);

export function normalize(a: Vec): Vec {
  const l = Math.hypot(a.x, a.y) || 1;
  return { x: a.x / l, y: a.y / l };
}

export function distToSegment(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return dist(p, a);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  t = clamp(t, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function distToPolyline(p: Vec, pts: Vec[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    best = Math.min(best, distToSegment(p, pts[i], pts[i + 1]));
  }
  return best;
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFromString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Catmull-Rom spline through control points, sampled at regular parameter steps. */
export function catmullRom(points: Vec[], samplesPerSegment = 12): Vec[] {
  if (points.length < 2) return points.slice();
  const pts = [points[0], ...points, points[points.length - 1]];
  const out: Vec[] = [];
  for (let i = 1; i < pts.length - 2; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2];
    for (let s = 0; s < samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x:
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y:
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export interface Track {
  pts: Vec[];
  cum: number[];
  total: number;
  normals: Vec[];
}

export function makeTrack(control: Vec[], samplesPerSegment = 14): Track {
  const pts = catmullRom(control, samplesPerSegment);
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  const total = cum[cum.length - 1] || 1;
  const normals: Vec[] = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const t = normalize(sub(b, a));
    return { x: -t.y, y: t.x };
  });
  return { pts, cum, total, normals };
}

export interface TrackSample {
  x: number;
  y: number;
  nx: number;
  ny: number;
  angle: number;
}

export function sampleTrack(track: Track, d: number): TrackSample {
  const dd = clamp(d, 0, track.total);
  const pts = track.pts;
  // binary search for segment
  let lo = 0;
  let hi = track.cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid] <= dd) lo = mid;
    else hi = mid;
  }
  const segLen = track.cum[hi] - track.cum[lo] || 1;
  const t = clamp((dd - track.cum[lo]) / segLen, 0, 1);
  const a = pts[lo];
  const b = pts[hi];
  const n = track.normals[lo];
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    nx: n.x,
    ny: n.y,
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

export interface ClosestResult {
  dist: number;
  along: number;
  x: number;
  y: number;
}

export function closestOnTrack(track: Track, p: Vec): ClosestResult {
  let best: ClosestResult = { dist: Infinity, along: 0, x: 0, y: 0 };
  for (let i = 0; i < track.pts.length - 1; i++) {
    const a = track.pts[i];
    const b = track.pts[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) continue;
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
    t = clamp(t, 0, 1);
    const x = a.x + t * dx;
    const y = a.y + t * dy;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < best.dist) {
      best = { dist: d, along: track.cum[i] + Math.sqrt(l2) * t, x, y };
    }
  }
  return best;
}

/** Build a closed polygon band around a sampled track (used for paths, rivers, lava). */
export function bandPolygon(track: Track, halfWidth: number): Vec[] {
  const left: Vec[] = [];
  const right: Vec[] = [];
  const n = track.pts.length;
  for (let i = 0; i < n; i++) {
    const p = track.pts[i];
    const nrm = track.normals[i];
    const taper = i === 0 || i === n - 1 ? 0.86 : 1;
    left.push({ x: p.x + nrm.x * halfWidth * taper, y: p.y + nrm.y * halfWidth * taper });
    right.push({ x: p.x - nrm.x * halfWidth * taper, y: p.y - nrm.y * halfWidth * taper });
  }
  // round-ish ends
  const start = track.pts[0];
  const end = track.pts[n - 1];
  const capStart: Vec[] = [];
  const capEnd: Vec[] = [];
  const nStart = track.normals[0];
  const nEnd = track.normals[n - 1];
  for (let k = 1; k < 6; k++) {
    const a = Math.PI * (k / 6) - Math.PI / 2;
    capStart.push({
      x: start.x + (Math.cos(a) * nStart.x - Math.sin(a) * 0.35) * halfWidth,
      y: start.y + (Math.cos(a) * nStart.y + Math.sin(a) * 0.35) * halfWidth,
    });
    capEnd.push({
      x: end.x - (Math.cos(a) * nEnd.x - Math.sin(a) * 0.35) * halfWidth,
      y: end.y - (Math.cos(a) * nEnd.y + Math.sin(a) * 0.35) * halfWidth,
    });
  }
  return [...left, ...capEnd.reverse(), ...right.reverse(), ...capStart.reverse()];
}

/** Rounded-rectangle outline polygon in tile space. */
export function roundedRectPolygon(x0: number, y0: number, x1: number, y1: number, r: number, seg = 7): Vec[] {
  const out: Vec[] = [];
  const corners: { c: Vec; a0: number; a1: number }[] = [
    { c: { x: x1 - r, y: y0 + r }, a0: -Math.PI / 2, a1: 0 },
    { c: { x: x1 - r, y: y1 - r }, a0: 0, a1: Math.PI / 2 },
    { c: { x: x0 + r, y: y1 - r }, a0: Math.PI / 2, a1: Math.PI },
    { c: { x: x0 + r, y: y0 + r }, a0: Math.PI, a1: Math.PI * 1.5 },
  ];
  for (const corner of corners) {
    for (let i = 0; i <= seg; i++) {
      const a = lerp(corner.a0, corner.a1, i / seg);
      out.push({ x: corner.c.x + Math.cos(a) * r, y: corner.c.y + Math.sin(a) * r });
    }
  }
  return out;
}

export function insideRoundedRect(p: Vec, x0: number, y0: number, x1: number, y1: number, r: number): boolean {
  if (p.x < x0 || p.y < y0 || p.x > x1 || p.y > y1) return false;
  const cx = clamp(p.x, x0 + r, x1 - r);
  const cy = clamp(p.y, y0 + r, y1 - r);
  return Math.hypot(p.x - cx, p.y - cy) <= r + 0.001 || (p.x > x0 + r && p.x < x1 - r) || (p.y > y0 + r && p.y < y1 - r);
}

export interface Camera {
  scale: number;
  ox: number;
  oy: number;
  width: number;
  height: number;
  shakeX: number;
  shakeY: number;
}

export function project(cam: Camera, x: number, y: number, z = 0): { x: number; y: number } {
  return {
    x: cam.ox + ((x - y) * TILE_W * 0.5) * cam.scale + cam.shakeX,
    y: cam.oy + ((x + y) * TILE_H * 0.5 - z) * cam.scale + cam.shakeY,
  };
}

export function unproject(cam: Camera, sx: number, sy: number): Vec {
  const px = (sx - cam.ox - cam.shakeX) / cam.scale;
  const py = (sy - cam.oy - cam.shakeY) / cam.scale;
  const a = px / (TILE_W * 0.5);
  const b = py / (TILE_H * 0.5);
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

export function fitCamera(
  bounds: { x0: number; y0: number; x1: number; y1: number },
  width: number,
  height: number,
  insetTop = 128,
  insetSide = 24,
  insetBottom = 112,
): Camera {
  const { x0, y0, x1, y1 } = bounds;
  const px0 = (x0 - y1) * TILE_W * 0.5;
  const px1 = (x1 - y0) * TILE_W * 0.5;
  const py0 = (x0 + y0) * TILE_H * 0.5;
  const py1 = (x1 + y1) * TILE_H * 0.5;
  const bw = Math.max(1, px1 - px0);
  const bh = Math.max(1, py1 - py0);
  const availW = Math.max(200, width - insetSide * 2);
  const availH = Math.max(200, height - insetTop - insetBottom);
  // Leave headroom so tall towers / trees near the back edge do not clip.
  const scale = clamp(Math.min(availW / bw, availH / (bh + 26)), 0.16, 2.6);
  const ox = width / 2 - ((px0 + px1) / 2) * scale;
  const oy = insetTop + availH / 2 - ((py0 + py1) / 2) * scale + 12 * scale;
  return { scale, ox, oy, width, height, shakeX: 0, shakeY: 0 };
}
