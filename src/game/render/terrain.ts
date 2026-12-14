// Static battlefield painting: island plate, cliffs, paths, water and build pads.

import type { MapDef } from '../config';
import {
  bandPolygon,
  makeTrack,
  project,
  rng,
  roundedRectPolygon,
  sampleTrack,
  TILE_H,
  TILE_W,
  type Camera,
  type Track,
  type Vec,
} from '../geom';
import { mixHex, rgba, shade, softRadial, withAlpha } from './paint';

const OUTLINE_RADIUS = 1.95;

const outlineCache = new Map<string, Vec[]>();
const waterTrackCache = new Map<string, Track[]>();

export function islandOutline(map: MapDef): Vec[] {
  let pts = outlineCache.get(map.id);
  if (!pts) {
    pts = roundedRectPolygon(map.bounds.x0, map.bounds.y0, map.bounds.x1, map.bounds.y1, OUTLINE_RADIUS, 11);
    outlineCache.set(map.id, pts);
  }
  return pts;
}

export function streamTracks(map: MapDef): Track[] {
  let tracks = waterTrackCache.get(map.id);
  if (!tracks) {
    tracks = map.streams.map((s) => makeTrack(s.points, 10));
    waterTrackCache.set(map.id, tracks);
  }
  return tracks;
}

export function paintBackground(ctx: CanvasRenderingContext2D, map: MapDef, w: number, h: number): void {
  const P = map.palette;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, P.skyTop);
  sky.addColorStop(0.55, mixHex(P.skyTop, P.skyBottom, 0.75));
  sky.addColorStop(1, P.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Distant glow behind the island.
  softRadial(ctx, w * 0.5, h * 0.4, 20, Math.max(w, h) * 0.62, withAlpha(P.bgGlow, 0.34), withAlpha(P.bgGlow, 0));
  softRadial(ctx, w * 0.16, h * 0.12, 10, w * 0.34, withAlpha(P.bgGlow, 0.12), withAlpha(P.bgGlow, 0));

  // Layered ridge silhouettes for depth.
  const ridgeColorA = mixHex(P.skyBottom, '#000000', 0.35);
  const ridgeColorB = mixHex(P.skyTop, P.bgGlow, 0.16);
  drawRidge(ctx, w, h * 0.46, h * 0.085, ridgeColorA, map.seed + 11, 0.8);
  drawRidge(ctx, w, h * 0.53, h * 0.055, withAlpha(ridgeColorB, 0.7), map.seed + 29, 2.1);

  // Soft haze near the horizon.
  const haze = ctx.createLinearGradient(0, h * 0.3, 0, h * 0.6);
  haze.addColorStop(0, withAlpha(P.bgGlow, 0));
  haze.addColorStop(0.55, withAlpha(P.bgGlow, 0.1));
  haze.addColorStop(1, withAlpha(P.bgGlow, 0));
  ctx.fillStyle = haze;
  ctx.fillRect(0, h * 0.3, w, h * 0.3);
}

function drawRidge(
  ctx: CanvasRenderingContext2D,
  w: number,
  baseY: number,
  amp: number,
  color: string,
  seed: number,
  phase: number,
): void {
  const rand = rng(seed);
  ctx.beginPath();
  ctx.moveTo(0, baseY + amp);
  for (let x = 0; x <= w + 20; x += 26) {
    const y =
      baseY -
      Math.abs(Math.sin(x * 0.0035 + phase)) * amp -
      Math.abs(Math.sin(x * 0.011 + phase * 2.4)) * amp * 0.35 -
      (rand() - 0.5) * amp * 0.18;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w + 20, baseY + amp * 2.2);
  ctx.lineTo(0, baseY + amp * 2.2);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

export function paintIsland(ctx: CanvasRenderingContext2D, map: MapDef, cam: Camera, time: number, showPads = true): void {
  const P = map.palette;
  const outline = islandOutline(map);
  const top = outline.map((p) => project(cam, p.x, p.y));
  const cliffH = 58 * cam.scale + 8;
  const bottom = top.map((p) => ({ x: p.x, y: p.y + cliffH }));
  const scale = cam.scale;

  // Shadow under the floating plate.
  const cx = top.reduce((s, p) => s + p.x, 0) / top.length;
  const cy = top.reduce((s, p) => s + p.y, 0) / top.length;
  const minX = Math.min(...top.map((p) => p.x));
  const maxX = Math.max(...top.map((p) => p.x));
  const minY = Math.min(...top.map((p) => p.y));
  const maxY = Math.max(...top.map((p) => p.y));
  const shadow = ctx.createRadialGradient(cx, cy + maxY - minY, 8, cx, cy + maxY - minY, (maxX - minX) * 0.58);
  shadow.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
  shadow.addColorStop(0.62, 'rgba(0, 0, 0, 0.22)');
  shadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(cx, maxY + cliffH * 0.55, (maxX - minX) * 0.52, (maxY - minY) * 0.3 + cliffH * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Island side walls.
  const wall = ctx.createLinearGradient(0, minY, 0, maxY + cliffH);
  wall.addColorStop(0, P.cliffTop);
  wall.addColorStop(0.32, P.cliffMid);
  wall.addColorStop(0.78, P.cliffBottom);
  wall.addColorStop(1, P.cliffDeep);
  for (let i = 0; i < top.length - 1; i++) {
    const a = top[i];
    const b = top[i + 1];
    const c = bottom[i + 1];
    const d = bottom[i];
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = wall;
    ctx.fill();
  }

  // Rock strata on the visible front wall.
  ctx.save();
  ctx.lineWidth = Math.max(1, scale * 1.6);
  for (const k of [0.22, 0.45, 0.7, 0.9]) {
    ctx.beginPath();
    for (let i = 0; i < top.length; i++) {
      const p = top[i];
      const y = p.y + cliffH * k + Math.sin(i * 1.7 + k * 8) * 4 * scale;
      if (i === 0) ctx.moveTo(p.x, y);
      else ctx.lineTo(p.x, y);
    }
    ctx.strokeStyle = `rgba(0, 0, 0, ${0.16 - k * 0.08})`;
    ctx.stroke();
  }
  // Vertical cracks.
  const rand = rng(map.seed ^ 0x24f1);
  for (let i = 0; i < 26; i++) {
    const idx = Math.floor(rand() * top.length);
    const p = top[idx];
    if (p.y < cy) continue;
    const len = (12 + rand() * 34) * scale;
    ctx.strokeStyle = `rgba(0, 0, 0, ${0.12 + rand() * 0.12})`;
    ctx.lineWidth = Math.max(1, rand() * 2 * scale);
    ctx.beginPath();
    ctx.moveTo(p.x + (rand() - 0.5) * 14 * scale, p.y + cliffH * (0.15 + rand() * 0.5));
    ctx.lineTo(p.x + (rand() - 0.5) * 10 * scale, p.y + cliffH * (0.15 + rand() * 0.5) + len);
    ctx.stroke();
  }
  ctx.restore();

  // Hanging rock shards under the front edge.
  const frontPoints = top.filter((p) => p.y > maxY - (maxY - minY) * 0.18);
  for (let i = 0; i < 3 && frontPoints.length; i++) {
    const p = frontPoints[Math.floor((i + 0.5) * (frontPoints.length / 3)) % frontPoints.length];
    const w = (16 + i * 7) * scale;
    const h = (26 + (i % 2) * 22) * scale;
    ctx.beginPath();
    ctx.moveTo(p.x - w, p.y + cliffH * 0.72);
    ctx.lineTo(p.x + w, p.y + cliffH * 0.7);
    ctx.lineTo(p.x + w * 0.2, p.y + cliffH * 0.7 + h);
    ctx.closePath();
    ctx.fillStyle = P.cliffBottom;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.stroke();
  }

  // Top surface.
  const topGrad = ctx.createLinearGradient(0, minY, 0, maxY);
  topGrad.addColorStop(0, P.grassC);
  topGrad.addColorStop(0.45, P.grassA);
  topGrad.addColorStop(1, P.grassB);
  ctx.beginPath();
  top.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = topGrad;
  ctx.fill();
  ctx.strokeStyle = P.grassEdge;
  ctx.lineWidth = Math.max(1.5, 3 * scale);
  ctx.stroke();

  // Everything below is clipped to the top plate.
  ctx.save();
  ctx.beginPath();
  top.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.clip();

  paintGroundTexture(ctx, map, cam);

  for (const pond of map.ponds) paintPond(ctx, map, cam, pond.x, pond.y, pond.r, pond.kind, time);
  const tracks = streamTracks(map);
  map.streams.forEach((stream, i) => paintStream(ctx, map, cam, tracks[i], stream.width, stream.kind, time));
  paintPath(ctx, map, cam, time);
  paintGroundDetails(ctx, map, cam);
  if (showPads) for (const pad of map.pads) paintPad(ctx, map, cam, pad);

  ctx.restore();

  paintWaterfalls(ctx, map, cam, cliffH);

  // Rim highlight on the front lip only; offset back edges would cross the grass.
  ctx.save();
  ctx.beginPath();
  let rimStarted = false;
  for (let i = 0; i < top.length; i++) {
    const p = top[i];
    if (p.y < cy) {
      rimStarted = false;
      continue;
    }
    const y = p.y + cliffH;
    if (!rimStarted) {
      ctx.moveTo(p.x, y);
      rimStarted = true;
    } else {
      ctx.lineTo(p.x, y);
    }
  }
  ctx.strokeStyle = withAlpha(P.cliffDeep, 0.5);
  ctx.lineWidth = 2 * scale;
  ctx.stroke();
  ctx.restore();
}

function paintGroundTexture(ctx: CanvasRenderingContext2D, map: MapDef, cam: Camera): void {
  const P = map.palette;
  const rand = rng(map.seed ^ 0x1a7b);
  const b = map.bounds;

  // Soft mottling.
  for (let i = 0; i < 30; i++) {
    const x = b.x0 + rand() * (b.x1 - b.x0);
    const y = b.y0 + rand() * (b.y1 - b.y0);
    const p = project(cam, x, y);
    const r = (0.35 + rand() * 1.6) * TILE_W * 0.5 * cam.scale;
    const tone = rand() > 0.55 ? P.grassC : P.grassEdge;
    const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r);
    g.addColorStop(0, withAlpha(tone, 0.17));
    g.addColorStop(1, withAlpha(tone, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Faint iso grid to give the terrain a crafted tiled feel.
  ctx.strokeStyle = 'rgba(0,0,0,0.045)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 18; i++) {
    const a = project(cam, i, b.y0);
    const c = project(cam, i, b.y1);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(c.x, c.y);
    ctx.stroke();
    const d = project(cam, b.x0, i);
    const e = project(cam, b.x1, i);
    ctx.beginPath();
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(e.x, e.y);
    ctx.stroke();
  }

  // Speckles.
  for (let i = 0; i < 220; i++) {
    const x = b.x0 + rand() * (b.x1 - b.x0);
    const y = b.y0 + rand() * (b.y1 - b.y0);
    const p = project(cam, x, y);
    const r = (0.4 + rand() * 1.4) * cam.scale;
    const tone = rand() > 0.5 ? P.grassSpeck : shade(P.grassB, -0.15);
    ctx.fillStyle = withAlpha(tone, 0.28 + rand() * 0.3);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintGroundDetails(ctx: CanvasRenderingContext2D, map: MapDef, cam: Camera): void {
  const P = map.palette;
  const rand = rng(map.seed ^ 0x77c1);
  const b = map.bounds;
  for (let i = 0; i < 110; i++) {
    const x = b.x0 + 0.6 + rand() * (b.x1 - b.x0 - 1.2);
    const y = b.y0 + 0.6 + rand() * (b.y1 - b.y0 - 1.2);
    const p = project(cam, x, y);
    const kind = rand();
    const tint = rand() > 0.4 ? P.grassSpeck : P.accent;
    if (kind < 0.45) {
      // tuft of grass
      ctx.strokeStyle = withAlpha(tint, 0.55);
      ctx.lineWidth = Math.max(0.7, 1.1 * cam.scale);
      ctx.beginPath();
      for (let k = -1; k <= 1; k++) {
        ctx.moveTo(p.x, p.y);
        ctx.quadraticCurveTo(p.x + k * 2 * cam.scale, p.y - 5 * cam.scale, p.x + k * 4 * cam.scale, p.y - 8 * cam.scale);
      }
      ctx.stroke();
    } else if (kind < 0.75) {
      ctx.fillStyle = withAlpha(tint, 0.5);
      ctx.beginPath();
      ctx.arc(p.x, p.y - 2 * cam.scale, 1.6 * cam.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = withAlpha(shade(tint, -0.2), 0.45);
      ctx.beginPath();
      ctx.arc(p.x + 2 * cam.scale, p.y - 1 * cam.scale, 1.2 * cam.scale, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = withAlpha(P.rockA, 0.42);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 2.1 * cam.scale, 1.2 * cam.scale, rand(), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function paintPad(ctx: CanvasRenderingContext2D, map: MapDef, cam: Camera, pad: Vec): void {
  const P = map.palette;
  const p = project(cam, pad.x, pad.y);
  const rx = 0.78 * (TILE_W / 2) * cam.scale;
  const ry = 0.78 * (TILE_H / 2) * cam.scale;
  const lift = 7 * cam.scale;

  ctx.fillStyle = 'rgba(8, 14, 10, 0.3)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + ry * 0.55, rx * 1.05, ry * 0.9, 0, 0, Math.PI * 2);
  ctx.fill();

  // side
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = P.stoneB;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + lift, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = P.stoneB;
  ctx.fill();
  ctx.fillRect(p.x - rx, p.y, rx * 2, lift);

  const grad = ctx.createLinearGradient(p.x, p.y - ry, p.x, p.y + ry);
  grad.addColorStop(0, P.stoneLight);
  grad.addColorStop(0.7, P.stoneA);
  grad.addColorStop(1, P.stoneB);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = withAlpha(P.stoneRim, 0.9);
  ctx.lineWidth = Math.max(1, 1.5 * cam.scale);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx * 0.74, ry * 0.74, 0, 0, Math.PI * 2);
  ctx.fillStyle = withAlpha(P.stoneLight, 0.22);
  ctx.fill();

  // Rune ticks.
  ctx.strokeStyle = withAlpha(P.accent, 0.5);
  ctx.lineWidth = Math.max(1, 1.2 * cam.scale);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const ex = p.x + Math.cos(a) * rx * 0.58;
    const ey = p.y + Math.sin(a) * ry * 0.58;
    ctx.beginPath();
    ctx.moveTo(ex - 2.5 * cam.scale, ey);
    ctx.lineTo(ex, ey - 2.5 * cam.scale);
    ctx.lineTo(ex + 2.5 * cam.scale, ey);
    ctx.stroke();
  }
}

function paintPath(ctx: CanvasRenderingContext2D, map: MapDef, cam: Camera, time: number): void {
  const P = map.palette;
  const track = map.track;
  const minY = Math.min(...track.pts.map((p) => project(cam, p.x, p.y).y));
  const maxY = Math.max(...track.pts.map((p) => project(cam, p.x, p.y).y));
  const fillGrad = ctx.createLinearGradient(0, minY, 0, maxY);
  fillGrad.addColorStop(0, P.pathFill);
  fillGrad.addColorStop(0.55, P.pathFill2);
  fillGrad.addColorStop(1, P.pathFill);

  fillBand(ctx, cam, track, 0.98, withAlpha(P.pathEdge, 0.16));
  fillBand(ctx, cam, track, 0.82, withAlpha(P.pathEdge, 0.36));
  fillBand(ctx, cam, track, 0.68, P.pathEdge);
  fillBand(ctx, cam, track, 0.63, fillGrad);
  fillBand(ctx, cam, track, 0.3, withAlpha(P.pathLight, map.id === 'emberlands' ? 0.06 : 0.16));

  // Soft edge sparkle.
  const outer = bandPolygon(track, 0.64);
  ctx.save();
  ctx.strokeStyle = withAlpha(P.pathLight, 0.28);
  ctx.lineWidth = Math.max(1, 1.2 * cam.scale);
  isoStroke(ctx, cam, outer);
  ctx.restore();

  // Wheel ruts.
  for (const off of [-0.24, 0.24]) {
    const ruts: Vec[] = [];
    for (let d = 0.4; d < track.total; d += 0.5) {
      const s = sampleTrack(track, d);
      ruts.push({ x: s.x + s.nx * off, y: s.y + s.ny * off });
    }
    ctx.save();
    ctx.strokeStyle = withAlpha(P.pathEdge, 0.22);
    ctx.lineWidth = Math.max(1, 1.1 * cam.scale);
    ctx.setLineDash([6 * cam.scale, 7 * cam.scale]);
    isoStroke(ctx, cam, ruts, false);
    ctx.restore();
  }

  const rand = rng(map.seed ^ 0x5f2a);
  for (let i = 0; i < 105; i++) {
    const d = rand() * track.total;
    const s = sampleTrack(track, d);
    const lateral = (rand() - 0.5) * 1.05;
    const p = project(cam, s.x + s.nx * lateral, s.y + s.ny * lateral);
    const r = (0.7 + rand() * 1.7) * cam.scale;
    ctx.fillStyle = withAlpha(rand() > 0.45 ? P.pathPebble : P.pathMark, 0.35 + rand() * 0.35);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.55, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  if (map.id === 'autumn-valley') {
    // stone slab joints
    ctx.save();
    ctx.strokeStyle = withAlpha(P.pathEdge, 0.35);
    ctx.lineWidth = Math.max(1, 1.2 * cam.scale);
    for (let d = 1.2; d < track.total - 0.6; d += 1.15) {
      const s = sampleTrack(track, d);
      const a = project(cam, s.x + s.nx * 0.58, s.y + s.ny * 0.58);
      const b = project(cam, s.x - s.nx * 0.58, s.y - s.ny * 0.58);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  } else if (map.id === 'frostbound-peak') {
    ctx.save();
    ctx.strokeStyle = withAlpha('#ffffff', 0.3);
    ctx.lineWidth = 1.2 * cam.scale;
    for (let i = 0; i < 24; i++) {
      const d = rand() * track.total;
      const s = sampleTrack(track, d);
      const p = project(cam, s.x, s.y);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + (rand() - 0.5) * 14 * cam.scale, p.y + (rand() - 0.5) * 6 * cam.scale);
      ctx.stroke();
    }
    ctx.restore();
  } else if (map.id === 'emberlands') {
    ctx.save();
    for (let i = 0; i < 16; i++) {
      const d = rand() * track.total;
      const s = sampleTrack(track, d);
      const lateral = (rand() - 0.5) * 0.8;
      const p = project(cam, s.x + s.nx * lateral, s.y + s.ny * lateral);
      ctx.strokeStyle = withAlpha('#ff7a2e', 0.5);
      ctx.lineWidth = 1.3 * cam.scale;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + 6 * cam.scale, p.y + 2 * cam.scale);
      ctx.lineTo(p.x + 9 * cam.scale, p.y + 7 * cam.scale);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function isoStroke(ctx: CanvasRenderingContext2D, cam: Camera, pts: Vec[], close = true): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  pts.forEach((p, i) => {
    const s = project(cam, p.x, p.y);
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  if (close) ctx.closePath();
  ctx.stroke();
}

function fillBand(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  track: Track,
  half: number,
  fill: string | CanvasGradient,
): void {
  const poly = bandPolygon(track, half);
  ctx.beginPath();
  poly.forEach((p, i) => {
    const s = project(cam, p.x, p.y);
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function paintStream(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  cam: Camera,
  track: Track,
  width: number,
  kind: 'water' | 'lava' | 'ice',
  time: number,
): void {
  const P = map.palette;
  const half = width * 0.5;
  fillBand(ctx, cam, track, half + 0.24, withAlpha(P.pathEdge, 0.28));
  const grad = ctx.createLinearGradient(0, project(cam, 0, 0).y, 0, project(cam, 18, 18).y);
  if (kind === 'lava') {
    grad.addColorStop(0, P.waterDeep);
    grad.addColorStop(0.6, P.water);
    grad.addColorStop(1, P.waterLight);
  } else if (kind === 'ice') {
    grad.addColorStop(0, P.waterLight);
    grad.addColorStop(0.6, P.water);
    grad.addColorStop(1, P.waterDeep);
  } else {
    grad.addColorStop(0, P.waterDeep);
    grad.addColorStop(0.5, P.water);
    grad.addColorStop(1, P.waterDeep);
  }
  fillBand(ctx, cam, track, half, grad);
  fillBand(ctx, cam, track, half * 0.34, withAlpha(kind === 'lava' ? P.foam : P.waterLight, 0.28));

  if (kind === 'lava') {
    const glow = ctx.createLinearGradient(0, project(cam, 0, 0).y, 0, project(cam, 18, 18).y);
    glow.addColorStop(0, withAlpha(P.foam, 0.2));
    glow.addColorStop(1, withAlpha(P.foam, 0));
    fillBand(ctx, cam, track, half + 0.14, glow);
  }

  // Flow lines.
  const rand = rng(map.seed ^ 0x6b13);
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 30; i++) {
    const d = rand() * track.total;
    const s = sampleTrack(track, d);
    const lateral = (rand() - 0.5) * width * 0.8;
    const p = project(cam, s.x + s.nx * lateral, s.y + s.ny * lateral);
    const len = (3 + rand() * 7) * cam.scale;
    const drift = (time * 12 + rand() * 20) % 18;
    ctx.strokeStyle = withAlpha(kind === 'lava' ? P.foam : '#ffffff', 0.15 + rand() * 0.2);
    ctx.lineWidth = Math.max(0.8, 1.1 * cam.scale);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + len, p.y + drift * 0.15 * cam.scale);
    ctx.stroke();
  }
  ctx.restore();
}

function paintPond(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  cam: Camera,
  x: number,
  y: number,
  r: number,
  kind: 'water' | 'lava' | 'ice',
  time: number,
): void {
  const P = map.palette;
  const p = project(cam, x, y);
  const rx = r * (TILE_W / 2) * cam.scale;
  const ry = r * (TILE_H / 2) * cam.scale;

  if (kind === 'lava') {
    ctx.save();
    ctx.shadowColor = withAlpha(P.water, 0.65);
    ctx.shadowBlur = 26 * cam.scale;
    ctx.fillStyle = withAlpha(P.water, 0.3);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx * 1.35, ry * 1.35, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = withAlpha(P.pathEdge, 0.3);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 2 * cam.scale, rx * 1.1, ry * 1.1, 0, 0, Math.PI * 2);
  ctx.fill();
  const grad = ctx.createLinearGradient(p.x, p.y - ry, p.x, p.y + ry);
  grad.addColorStop(0, kind === 'ice' ? P.waterLight : P.waterDeep);
  grad.addColorStop(0.6, P.water);
  grad.addColorStop(1, P.waterLight);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = withAlpha(P.foam, 0.4);
  ctx.lineWidth = Math.max(1, cam.scale * 1.3);
  ctx.stroke();

  // Shimmer.
  const shimmer = Math.sin(time * 1.2 + x) * 0.5 + 0.5;
  ctx.fillStyle = withAlpha(P.foam, 0.12 + shimmer * 0.12);
  ctx.beginPath();
  ctx.ellipse(p.x - rx * 0.2, p.y - ry * 0.25, rx * 0.5, ry * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  if (kind === 'ice') {
    ctx.save();
    ctx.strokeStyle = withAlpha('#ffffff', 0.35);
    ctx.lineWidth = cam.scale;
    for (let i = 0; i < 5; i++) {
      const a = i * 1.4;
      const sx = p.x + Math.cos(a) * rx * 0.4;
      const sy = p.y + Math.sin(a) * ry * 0.4;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(a + 0.9) * rx * 0.38, sy + Math.sin(a + 0.9) * ry * 0.38);
      ctx.stroke();
    }
    ctx.restore();
  } else if (kind === 'water' && map.id === 'enchanted-forest') {
    ctx.fillStyle = withAlpha('#6b9b3f', 0.85);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.6 + 0.4;
      const lx = p.x + Math.cos(a) * rx * 0.55;
      const ly = p.y + Math.sin(a) * ry * 0.55;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 5 * cam.scale, 3 * cam.scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'water') {
    // autumn leaves floating
    ctx.fillStyle = withAlpha(P.leafA, 0.8);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + 0.2;
      ctx.beginPath();
      ctx.ellipse(p.x + Math.cos(a) * rx * 0.5, p.y + Math.sin(a) * ry * 0.5, 3 * cam.scale, 1.6 * cam.scale, a, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function paintWaterfalls(ctx: CanvasRenderingContext2D, map: MapDef, cam: Camera, cliffH: number): void {
  const P = map.palette;
  for (const stream of map.streams) {
    for (const end of [stream.points[0], stream.points[stream.points.length - 1]]) {
      // Only pour over the front cliffs, never back across the island surface.
      const frontEdge =
        Math.abs(end.y - map.bounds.y1) < 1.3 ||
        (Math.abs(end.x - map.bounds.x0) < 1.3 && end.y > (map.bounds.y0 + map.bounds.y1) / 2);
      if (!frontEdge) continue;
      const p = project(cam, end.x, end.y);
      const w = stream.width * TILE_W * cam.scale * 0.55;
      const h = cliffH + 46 * cam.scale;
      const g = ctx.createLinearGradient(p.x, p.y, p.x, p.y + h);
      g.addColorStop(0, withAlpha(P.water, 0.85));
      g.addColorStop(0.6, withAlpha(P.waterLight, 0.6));
      g.addColorStop(1, withAlpha(P.water, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(p.x - w, p.y);
      ctx.quadraticCurveTo(p.x - w * 0.6, p.y + h * 0.6, p.x - w * 0.25, p.y + h);
      ctx.lineTo(p.x + w * 0.25, p.y + h);
      ctx.quadraticCurveTo(p.x + w * 0.6, p.y + h * 0.6, p.x + w, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = withAlpha(P.foam, 0.35);
      ctx.lineWidth = 1.2 * cam.scale;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(p.x + i * w * 0.4, p.y + 4);
        ctx.quadraticCurveTo(
          p.x + i * w * 0.25,
          p.y + h * 0.5,
          p.x + i * w * 0.12,
          p.y + h * 0.85,
        );
        ctx.stroke();
      }
    }
  }
}
