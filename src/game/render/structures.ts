// Core, rift portal and the four tower silhouettes.

import type { MapDef, TowerDef } from '../config';
import { project, TILE_H, TILE_W, type Camera } from '../geom';
import type { Tower } from '../sim';
import { mixHex, rgba, shade, withAlpha } from './paint';

type Pal = Record<string, string>;

function lin(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: [number, string][],
): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [t, c] of stops) g.addColorStop(t, c);
  return g;
}

function ell(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string | CanvasGradient): void {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.2, rx), Math.max(0.2, ry), 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function groundShadow(ctx: CanvasRenderingContext2D, rx: number, ry: number, alpha = 0.32): void {
  const g = ctx.createRadialGradient(0, 3, 2, 0, 3, rx * 1.2);
  g.addColorStop(0, `rgba(5, 10, 8, ${alpha})`);
  g.addColorStop(0.75, `rgba(5, 10, 8, ${alpha * 0.45})`);
  g.addColorStop(1, 'rgba(5, 10, 8, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 3, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function stonePlinth(ctx: CanvasRenderingContext2D, P: Pal, rx = 26, ry = 12, lift = 8): void {
  groundShadow(ctx, rx * 1.1, ry * 1.1);
  ell(ctx, 0, 4, rx, ry, P.stoneB);
  ctx.fillStyle = P.stoneB;
  ctx.fillRect(-rx, 0, rx * 2, 4);
  const top = lin(ctx, 0, -ry, 0, ry, [
    [0, P.stoneLight],
    [0.65, P.stoneA],
    [1, P.stoneB],
  ]);
  ell(ctx, 0, 0, rx, ry, top);
  ctx.strokeStyle = withAlpha(P.stoneRim, 0.9);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.7, ry * 0.66, 0, 0, Math.PI * 2);
  ctx.fillStyle = withAlpha(P.stoneLight, 0.15);
  ctx.fill();
  // moss / frost trim
  if (P.grassEdge) {
    ctx.fillStyle = withAlpha(P.grassEdge, 0.35);
    ctx.beginPath();
    ctx.ellipse(-rx * 0.45, ry * 0.18, rx * 0.28, ry * 0.2, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function diamondDeck(
  ctx: CanvasRenderingContext2D,
  cy: number,
  rx: number,
  ry: number,
  thickness: number,
  top: string,
  side: string,
): void {
  ctx.fillStyle = side;
  ctx.beginPath();
  ctx.moveTo(-rx, cy);
  ctx.lineTo(0, cy + ry);
  ctx.lineTo(rx, cy);
  ctx.lineTo(rx, cy + thickness);
  ctx.lineTo(0, cy + ry + thickness);
  ctx.lineTo(-rx, cy + thickness);
  ctx.closePath();
  ctx.fill();
  const g = ctx.createLinearGradient(0, cy - ry, 0, cy + ry);
  g.addColorStop(0, shade(top, 0.18));
  g.addColorStop(1, shade(top, -0.12));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, cy - ry);
  ctx.lineTo(rx, cy);
  ctx.lineTo(0, cy + ry);
  ctx.lineTo(-rx, cy);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function post(ctx: CanvasRenderingContext2D, x: number, y0: number, h: number, w: number, color: string): void {
  ctx.beginPath();
  ctx.moveTo(x - w, y0);
  ctx.lineTo(x - w * 0.82, y0 - h);
  ctx.lineTo(x + w * 0.82, y0 - h);
  ctx.lineTo(x + w, y0);
  ctx.closePath();
  const g = ctx.createLinearGradient(x - w, 0, x + w, 0);
  g.addColorStop(0, shade(color, 0.18));
  g.addColorStop(0.6, color);
  g.addColorStop(1, shade(color, -0.3));
  ctx.fillStyle = g;
  ctx.fill();
}

function roofCanopy(ctx: CanvasRenderingContext2D, cy: number, P: Pal, accent: string): void {
  const rx = 31;
  const ry = 15;
  ctx.fillStyle = withAlpha('#1b130c', 0.35);
  ctx.beginPath();
  ctx.ellipse(0, cy + 4, rx * 0.85, ry * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createLinearGradient(0, cy - ry, 0, cy + ry + 10);
  g.addColorStop(0, mixHex(P.leafB, '#ffffff', 0.12));
  g.addColorStop(0.55, P.leafA);
  g.addColorStop(1, shade(P.leafC, -0.2));
  ctx.beginPath();
  ctx.moveTo(0, cy - ry - 9);
  ctx.quadraticCurveTo(rx * 1.15, cy - ry * 0.3, rx, cy + 3);
  ctx.quadraticCurveTo(rx * 0.55, cy + ry + 4, 0, cy + ry + 3);
  ctx.quadraticCurveTo(-rx * 0.55, cy + ry + 4, -rx, cy + 3);
  ctx.quadraticCurveTo(-rx * 1.15, cy - ry * 0.3, 0, cy - ry - 9);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = withAlpha('#16210f', 0.5);
  ctx.lineWidth = 1;
  ctx.stroke();
  // stitching ribs
  ctx.strokeStyle = withAlpha(shade(P.leafC, -0.3), 0.6);
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(0, cy - ry - 8);
    ctx.quadraticCurveTo(i * rx * 0.6, cy + 2, i * rx * 0.9, cy + 6);
    ctx.stroke();
  }
  // gold trim
  ctx.strokeStyle = withAlpha(accent, 0.85);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-rx * 0.9, cy + 2);
  ctx.quadraticCurveTo(0, cy + ry + 2, rx * 0.9, cy + 2);
  ctx.stroke();
}

function banner(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, flip = false): void {
  const dir = flip ? -1 : 1;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + dir * 10, y + 4);
  ctx.lineTo(x + dir * 7, y + 20);
  ctx.lineTo(x + dir * 9, y + 16);
  ctx.lineTo(x + dir * 10, y + 24);
  ctx.lineTo(x, y + 24);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.2)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

function rankPips(ctx: CanvasRenderingContext2D, tier: number, accent: string, y = 1): void {
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 7;
    ctx.beginPath();
    ctx.moveTo(x, y - 2.6);
    ctx.lineTo(x + 2.6, y);
    ctx.lineTo(x, y + 2.6);
    ctx.lineTo(x - 2.6, y);
    ctx.closePath();
    ctx.fillStyle = i < tier ? accent : withAlpha('#000000', 0.28);
    ctx.fill();
    ctx.strokeStyle = withAlpha(i < tier ? '#3b2a10' : '#ffffff', i < tier ? 0.5 : 0.15);
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
}

function isoAim(angle: number): number {
  return Math.atan2(Math.sin(angle) + Math.cos(angle), Math.cos(angle) - Math.sin(angle));
}

// ---------------------------------------------------------------- RANGER

function drawRanger(ctx: CanvasRenderingContext2D, P: Pal, def: TowerDef, tower: Tower, time: number, aim: number): void {
  stonePlinth(ctx, P, 25, 12, 7);
  const wood = '#8a5a33';
  const tier = tower.tier;
  const branch = tower.branch;

  // Support beams
  post(ctx, -21, 0, 53, 3.4, shade(wood, -0.25));
  post(ctx, 21, 0, 53, 3.4, wood);
  post(ctx, -7, 4, 51, 2.8, wood);
  post(ctx, 7, 4, 51, 2.8, shade(wood, 0.1));
  ctx.strokeStyle = withAlpha(shade(wood, -0.45), 0.8);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-19, -14);
  ctx.lineTo(18, -40);
  ctx.moveTo(19, -14);
  ctx.lineTo(-18, -40);
  ctx.stroke();

  diamondDeck(ctx, -52, 27, 13, 5, '#a97644', shade(wood, -0.2));
  ctx.strokeStyle = withAlpha('#3d2916', 0.5);
  ctx.lineWidth = 0.8;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 9, -52 - (13 - Math.abs(i) * 2.5));
    ctx.lineTo(i * 9, -52 + (13 - Math.abs(i) * 2.5));
    ctx.stroke();
  }

  // Railing
  for (const rx of [-25, -13, 0, 13, 25]) {
    const ry = 13 - Math.abs(rx) * 0.32;
    const x = rx;
    const y = -52 + (rx === 0 ? ry : rx > 0 ? ry * 0.3 : ry * 0.3);
    ctx.fillStyle = shade(wood, rx < 0 ? -0.05 : 0.08);
    ctx.fillRect(x - 1.4, y - 14, 2.8, 14);
  }
  ctx.strokeStyle = shade(wood, 0.05);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-26, -62);
  ctx.quadraticCurveTo(0, -50, 26, -62);
  ctx.stroke();
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-26, -55);
  ctx.quadraticCurveTo(0, -43.5, 26, -55);
  ctx.stroke();

  // Ladder
  ctx.strokeStyle = withAlpha('#6c4426', 0.9);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(13, 2);
  ctx.lineTo(25, -45);
  ctx.moveTo(19, 1);
  ctx.lineTo(29, -44);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const t = i / 6;
    const y = 1 - t * 45;
    const x = 13 + t * 12;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 6 - t * 2, y - 1);
    ctx.stroke();
  }

  // Roof
  post(ctx, -20, -52, 42, 2, shade(wood, -0.15));
  post(ctx, 20, -52, 42, 2, wood);
  roofCanopy(ctx, -99, P, def.accent);
  ctx.fillStyle = def.accent;
  ctx.beginPath();
  ctx.arc(0, -112, 2.2, 0, Math.PI * 2);
  ctx.fill();

  banner(ctx, -26, -95, def.accent);
  banner(ctx, 26, -95, def.accent, true);

  // Archer
  const faceRight = Math.cos(aim) >= 0;
  ctx.save();
  ctx.translate(0, -52);
  ctx.scale(faceRight ? 1 : -1, 1);
  const bob = Math.sin(time * 2 + tower.idle) * 0.7;
  // legs
  ctx.fillStyle = '#5d4a33';
  ctx.fillRect(-4, -14, 3.2, 13);
  ctx.fillRect(1, -14, 3.2, 13);
  // torso
  ctx.fillStyle = '#5d7b3b';
  ctx.beginPath();
  ctx.roundRect(-5.6, -28 + bob, 11.2, 15, 3.5);
  ctx.fill();
  ctx.fillStyle = '#8c6a3f';
  ctx.fillRect(-5.2, -20 + bob, 10.4, 2.2);
  // head
  ctx.fillStyle = '#c8a273';
  ctx.beginPath();
  ctx.arc(0.5, -32 + bob, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4d6b2f';
  ctx.beginPath();
  ctx.arc(0.4, -33.4 + bob, 5.2, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4, -35 + bob);
  ctx.lineTo(9.5, -33 + bob);
  ctx.lineTo(4.5, -30.5 + bob);
  ctx.closePath();
  ctx.fill();
  // bow arm
  const dirA = aim;
  ctx.save();
  ctx.translate(0.5, -24 + bob);
  ctx.rotate(dirA);
  ctx.strokeStyle = '#7a5433';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(9, 0);
  ctx.stroke();
  ctx.strokeStyle = def.accent;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(10, 0, 7, -1.15, 1.15);
  ctx.stroke();
  ctx.strokeStyle = withAlpha('#ffffff', 0.65);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(10 + Math.cos(-1.15) * 7, Math.sin(-1.15) * 7);
  ctx.lineTo(10 + Math.cos(1.15) * 7, Math.sin(1.15) * 7);
  ctx.stroke();
  if (tower.flash > 0.15) {
    ctx.fillStyle = withAlpha('#ffe7a8', tower.flash);
    ctx.beginPath();
    ctx.arc(18, 0, 2.6 * tower.flash, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();

  if (branch === 'A' && tier > 0) {
    // long pennant + spyglass
    ctx.strokeStyle = def.accent;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(21, -92);
    ctx.lineTo(29, -116);
    ctx.stroke();
    ctx.fillStyle = def.accent;
    ctx.beginPath();
    ctx.moveTo(29, -116);
    ctx.lineTo(40, -112);
    ctx.lineTo(29, -106);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3d3a2f';
    ctx.fillRect(9, -41, 9, 2.4);
  }
  if (branch === 'B' && tier > 0) {
    // arrow rack
    ctx.fillStyle = '#6b4a2c';
    ctx.fillRect(-28, -34, 8, 13);
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = '#d9c9a8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-26 + i * 2.4, -34);
      ctx.lineTo(-24 + i * 2.4, -45);
      ctx.stroke();
    }
  }
  rankPips(ctx, tier, def.accent, 12);
}

// ---------------------------------------------------------------- BOMBARD

function drawBombard(ctx: CanvasRenderingContext2D, P: Pal, def: TowerDef, tower: Tower, time: number, aim: number): void {
  stonePlinth(ctx, P, 25, 12, 7);
  const tier = tower.tier;
  const branch = tower.branch;

  // Stone keep
  const bodyGrad = lin(ctx, -23, -10, 23, -10, [
    [0, P.stoneB],
    [0.4, P.stoneA],
    [1, P.stoneB],
  ]);
  ctx.beginPath();
  ctx.moveTo(-23, 0);
  ctx.lineTo(-20, -56);
  ctx.lineTo(20, -56);
  ctx.lineTo(23, 0);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = withAlpha(P.stoneRim, 0.8);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Stone seams
  ctx.strokeStyle = withAlpha(P.stoneRim, 0.5);
  ctx.lineWidth = 0.9;
  for (let i = 1; i < 4; i++) {
    const y = -i * 13;
    ctx.beginPath();
    ctx.moveTo(-22 + i * 0.6, y);
    ctx.lineTo(22 - i * 0.6, y);
    ctx.stroke();
    for (let j = -1; j <= 1; j++) {
      ctx.beginPath();
      ctx.moveTo(j * 12 + (i % 2) * 6, y);
      ctx.lineTo(j * 12 + (i % 2) * 6, y + 13);
      ctx.stroke();
    }
  }

  // Door
  ctx.fillStyle = '#3b2f24';
  ctx.beginPath();
  ctx.moveTo(-7, 0);
  ctx.lineTo(-7, -13);
  ctx.quadraticCurveTo(0, -20, 7, -13);
  ctx.lineTo(7, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#8d6a43';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#b98a45';
  ctx.beginPath();
  ctx.arc(3.5, -7, 1.2, 0, Math.PI * 2);
  ctx.fill();

  // Side gear
  ctx.fillStyle = '#5b6167';
  ctx.beginPath();
  ctx.arc(25, -25, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8e989f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(25, -25, 5, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + time * 0.4;
    ctx.beginPath();
    ctx.moveTo(25 + Math.cos(a) * 6, -25 + Math.sin(a) * 6);
    ctx.lineTo(25 + Math.cos(a) * 9.5, -25 + Math.sin(a) * 9.5);
    ctx.stroke();
  }

  // Battlement top
  ctx.fillStyle = P.stoneB;
  ctx.fillRect(-21, -61, 42, 6);
  for (let i = -2; i <= 2; i++) {
    ctx.fillStyle = i % 2 === 0 ? P.stoneA : P.stoneB;
    ctx.fillRect(i * 8.4 - 3.2, -66, 6.4, 6);
  }

  // Cannon
  const sa = isoAim(aim);
  ctx.save();
  ctx.translate(0, -65);
  ctx.rotate(sa);
  const recoil = tower.recoil * 4;
  ctx.translate(-recoil, 0);
  // mount
  ctx.fillStyle = '#4a3a2a';
  ctx.beginPath();
  ctx.ellipse(-4, 2, 13, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  // barrel
  const barrel = ctx.createLinearGradient(0, -8, 0, 8);
  barrel.addColorStop(0, '#727f88');
  barrel.addColorStop(0.45, '#4a545c');
  barrel.addColorStop(1, '#2c3339');
  ctx.fillStyle = barrel;
  ctx.beginPath();
  ctx.roundRect(-8, -8, 40, 16, 5);
  ctx.fill();
  ctx.strokeStyle = '#1f2529';
  ctx.lineWidth = 1;
  ctx.stroke();
  // muzzle
  ctx.fillStyle = '#333b41';
  ctx.beginPath();
  ctx.ellipse(33, 0, 5, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = branch === 'A' && tier > 0 ? def.accent : '#8f9aa2';
  ctx.lineWidth = branch === 'A' && tier > 0 ? 2 : 1.2;
  ctx.beginPath();
  ctx.ellipse(34, 0, 4, 7.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  // bands
  ctx.strokeStyle = '#222a2f';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-2, -8);
  ctx.lineTo(-2, 8);
  ctx.moveTo(14, -8);
  ctx.lineTo(14, 8);
  ctx.stroke();
  // fuse spark
  if (tower.recoil > 0.05) {
    ctx.fillStyle = withAlpha('#ffcf7a', tower.recoil);
    ctx.beginPath();
    ctx.arc(35, 0, 8 * tower.recoil, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Smoke puff
  if (tower.flash > 0.2) {
    const puff = 1 - tower.flash;
    ctx.fillStyle = withAlpha('#d8d2c4', tower.flash * 0.35);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(14 + i * 6, -76 - puff * 14 - i * 3, 4 + i * 2 + puff * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (branch === 'B' && tier > 0) {
    // spare cluster shells
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = '#3a4147';
      ctx.beginPath();
      ctx.arc(-16 + i * 5, -62, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = withAlpha(def.accent, 0.75);
      ctx.beginPath();
      ctx.arc(-16 + i * 5, -64, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  rankPips(ctx, tier, def.accent, 12);
}

// ---------------------------------------------------------------- FROSTWELL

function drawFrostwell(ctx: CanvasRenderingContext2D, P: Pal, def: TowerDef, tower: Tower, time: number, aim: number): void {
  stonePlinth(ctx, P, 24, 12, 7);
  const tier = tower.tier;
  const branch = tower.branch;
  const bob = Math.sin(time * 1.6 + tower.idle) * 2;
  const chime = Math.sin(time * 2.2 + tower.idle);

  // Ice mound
  ctx.fillStyle = withAlpha(P.water, 0.3);
  ctx.beginPath();
  ctx.ellipse(0, 1, 26, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = withAlpha(P.waterLight, 0.6);
  ctx.beginPath();
  ctx.ellipse(-6, -2, 13, 5, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Tower body
  const body = ctx.createLinearGradient(-20, 0, 20, 0);
  body.addColorStop(0, shade(P.stoneA, 0.1));
  body.addColorStop(0.5, P.stoneLight);
  body.addColorStop(1, shade(P.stoneB, 0.05));
  ctx.beginPath();
  ctx.moveTo(-20, 0);
  ctx.lineTo(-14, -46);
  ctx.lineTo(14, -46);
  ctx.lineTo(20, 0);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = withAlpha(P.stoneRim, 0.8);
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // ice facets
  ctx.fillStyle = withAlpha(P.waterLight, 0.4);
  ctx.beginPath();
  ctx.moveTo(-19, -3);
  ctx.lineTo(-13, -44);
  ctx.lineTo(-6, -44);
  ctx.lineTo(-11, -3);
  ctx.closePath();
  ctx.fill();
  // runes
  ctx.strokeStyle = withAlpha(def.accent, 0.8);
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 3; i++) {
    const x = -8 + i * 8;
    ctx.beginPath();
    ctx.moveTo(x, -19);
    ctx.lineTo(x + 3, -23);
    ctx.lineTo(x, -27);
    ctx.lineTo(x - 3, -23);
    ctx.closePath();
    ctx.stroke();
  }

  // Arch door
  ctx.fillStyle = withAlpha('#123c4b', 0.65);
  ctx.beginPath();
  ctx.moveTo(-6, 0);
  ctx.lineTo(-6, -12);
  ctx.quadraticCurveTo(0, -18, 6, -12);
  ctx.lineTo(6, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = withAlpha(P.waterLight, 0.8);
  ctx.lineWidth = 1;
  ctx.stroke();

  // Frost cap
  ctx.fillStyle = withAlpha('#ffffff', 0.7);
  ctx.beginPath();
  ctx.ellipse(0, -46, 15, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Snowflake halo
  const glowR = branch === 'A' && tier > 0 ? 26 : 20;
  const glow = ctx.createRadialGradient(0, -78 + bob, 2, 0, -78 + bob, glowR + 10);
  glow.addColorStop(0, withAlpha(P.waterLight, 0.5));
  glow.addColorStop(1, withAlpha(P.waterLight, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -78 + bob, glowR + 10, 0, Math.PI * 2);
  ctx.fill();

  // Floating crystal
  const cy = -80 + bob;
  const scaleX = 0.45 + 0.55 * Math.abs(Math.cos(time * 1.2 + tower.idle));
  const cr = branch === 'A' && tier > 0 ? 1.25 : 1;
  ctx.save();
  ctx.translate(0, cy);
  ctx.scale(scaleX * cr, cr);
  const crystal = ctx.createLinearGradient(0, -24, 0, 24);
  crystal.addColorStop(0, '#ffffff');
  crystal.addColorStop(0.4, P.waterLight);
  crystal.addColorStop(1, P.waterDeep);
  ctx.fillStyle = crystal;
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(12, -4);
  ctx.lineTo(0, 22);
  ctx.lineTo(-12, -4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = withAlpha('#ffffff', 0.7);
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = withAlpha('#ffffff', 0.55);
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(5, -4);
  ctx.lineTo(0, 15);
  ctx.lineTo(-2, -4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Orbiting shards
  if (branch === 'B' && tier > 0) {
    for (let i = 0; i < 3; i++) {
      const a = time * 1.3 + (i / 3) * Math.PI * 2;
      const x = Math.cos(a) * 24;
      const y = cy + Math.sin(a) * 9;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.fillStyle = withAlpha(P.waterLight, 0.9);
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(2.6, 0);
      ctx.lineTo(0, 5);
      ctx.lineTo(-2.6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  if (tower.flash > 0.1) {
    ctx.strokeStyle = withAlpha('#ffffff', tower.flash);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, cy, 18 + (1 - tower.flash) * 12, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (chime > 0.94) {
    ctx.fillStyle = withAlpha('#ffffff', (chime - 0.94) * 8);
    ctx.beginPath();
    ctx.arc(9, cy - 13, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  rankPips(ctx, tier, def.accent, 12);
}

// ---------------------------------------------------------------- STORMCOIL

function drawStormcoil(ctx: CanvasRenderingContext2D, P: Pal, def: TowerDef, tower: Tower, time: number, aim: number): void {
  stonePlinth(ctx, P, 24, 12, 7);
  const tier = tower.tier;
  const branch = tower.branch;

  // Metal drum
  const body = ctx.createLinearGradient(-22, 0, 22, 0);
  body.addColorStop(0, '#3b4449');
  body.addColorStop(0.4, '#6f7c83');
  body.addColorStop(0.68, '#8b979c');
  body.addColorStop(1, '#333b40');
  ctx.beginPath();
  ctx.moveTo(-20, 0);
  ctx.lineTo(-17, -48);
  ctx.lineTo(17, -48);
  ctx.lineTo(20, 0);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = '#1e2528';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Lower band + rivets
  ctx.fillStyle = '#5a3a25';
  ctx.fillRect(-19, -14, 38, 5);
  ctx.fillStyle = '#a1744a';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.arc(i * 7, -11.5, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Copper pipes
  ctx.strokeStyle = '#b06e3b';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-15, -20);
  ctx.quadraticCurveTo(-24, -28, -24, -36);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(16, -20);
  ctx.quadraticCurveTo(25, -29, 25, -38);
  ctx.stroke();
  ctx.fillStyle = '#d6a35c';
  ctx.beginPath();
  ctx.arc(-24, -36, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(25, -38, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Insulator top
  ctx.fillStyle = '#4a3a2a';
  ctx.beginPath();
  ctx.ellipse(0, -48, 18, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = withAlpha(def.accent, 0.6);
  ctx.beginPath();
  ctx.ellipse(0, -48, 12, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Coils
  const coils = 4 + (tier > 0 ? 1 : 0) + (branch === 'A' && tier > 1 ? 1 : 0);
  for (let i = 0; i < coils; i++) {
    const y = -52 - i * 6.4;
    const rx = 14 - i * 0.5;
    ctx.strokeStyle = i % 2 === 0 ? '#c8803f' : '#a96833';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, y, rx, 4.2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = withAlpha('#ffd28f', 0.35);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(0, y - 0.6, rx, 4.2, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  }

  const orbY = -60 - coils * 5.6 - 10;
  const orbR = branch === 'B' && tier > 0 ? 10 : 7.5;
  const pulse = 0.5 + Math.sin(time * 3 + tower.idle) * 0.5;
  const glow = ctx.createRadialGradient(0, orbY, 1, 0, orbY, orbR * 3.4);
  glow.addColorStop(0, withAlpha('#d9c2ff', 0.85));
  glow.addColorStop(0.45, withAlpha(def.color, 0.35));
  glow.addColorStop(1, withAlpha(def.color, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, orbY, orbR * 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = withAlpha('#f3ebff', 0.9);
  ctx.beginPath();
  ctx.arc(0, orbY, orbR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = withAlpha(def.color, 0.85);
  ctx.beginPath();
  ctx.arc(-orbR * 0.25, orbY - orbR * 0.3, orbR * 0.55, 0, Math.PI * 2);
  ctx.fill();

  // Arcing electricity
  const arcs = 2 + (tower.flash > 0.1 ? 2 : 0);
  for (let i = 0; i < arcs; i++) {
    const seed = tower.idle * 13 + i * 7 + Math.floor(time * 6);
    const a0 = (i / arcs) * Math.PI * 2 + Math.sin(seed) * 0.7;
    const x0 = Math.cos(a0) * orbR;
    const y0 = orbY + Math.sin(a0) * orbR;
    const x1 = Math.cos(a0 + 1.4) * 17;
    const y1 = -50;
    ctx.strokeStyle = withAlpha(i === 0 ? '#ffffff' : def.color, 0.55 + pulse * 0.3);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo((x0 + x1) / 2 + Math.sin(seed * 2.1) * 6, (y0 + y1) / 2 + Math.cos(seed) * 4);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  if (tower.flash > 0.15) {
    ctx.fillStyle = withAlpha('#ffffff', tower.flash * 0.5);
    ctx.beginPath();
    ctx.arc(0, orbY, orbR + (1 - tower.flash) * 18, 0, Math.PI * 2);
    ctx.fill();
  }
  rankPips(ctx, tier, def.accent, 12);
}

export function drawTower(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  cam: Camera,
  tower: Tower,
  def: TowerDef,
  padPos: { x: number; y: number },
  time: number,
): void {
  const p = project(cam, padPos.x, padPos.y);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(cam.scale, cam.scale);
  switch (tower.type) {
    case 'ranger':
      drawRanger(ctx, map.palette, def, tower, time, tower.aimAngle);
      break;
    case 'bombard':
      drawBombard(ctx, map.palette, def, tower, time, tower.aimAngle);
      break;
    case 'frostwell':
      drawFrostwell(ctx, map.palette, def, tower, time, tower.aimAngle);
      break;
    case 'stormcoil':
      drawStormcoil(ctx, map.palette, def, tower, time, tower.aimAngle);
      break;
  }
  ctx.restore();
}

// ---------------------------------------------------------------- RIFT PORTAL

export function drawPortal(ctx: CanvasRenderingContext2D, map: MapDef, cam: Camera, time: number): void {
  const p = project(cam, map.path[0].x, map.path[0].y);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(cam.scale, cam.scale);
  const P = map.palette;

  groundShadow(ctx, 24, 10, 0.4);
  // Rift stone arch
  ctx.fillStyle = withAlpha('#1a1326', 0.8);
  ctx.beginPath();
  ctx.ellipse(0, -26, 16, 32, 0, 0, Math.PI * 2);
  ctx.fill();
  const glow = ctx.createRadialGradient(0, -26, 2, 0, -26, 38);
  glow.addColorStop(0, 'rgba(196, 150, 255, 0.65)');
  glow.addColorStop(0.5, 'rgba(126, 74, 196, 0.22)');
  glow.addColorStop(1, 'rgba(126, 74, 196, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -26, 38, 0, Math.PI * 2);
  ctx.fill();

  // Swirl
  for (let i = 0; i < 4; i++) {
    const a = time * (0.8 + i * 0.12) + i * 1.6;
    ctx.strokeStyle = withAlpha(i % 2 ? '#e2c6ff' : '#9d6ce0', 0.55);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(
      Math.sin(a) * 2.4,
      -26 + Math.cos(a * 0.7) * 2,
      6 + i * 2.4,
      13 + i * 3,
      a * 0.2,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }
  // Core of the rift
  ctx.fillStyle = withAlpha('#f1e4ff', 0.85);
  ctx.beginPath();
  ctx.ellipse(0, -26, 3.4, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Floating shards
  for (let i = 0; i < 4; i++) {
    const a = time * 0.9 + i * 1.7;
    const x = Math.cos(a) * 19;
    const y = -26 + Math.sin(a * 1.3) * 17;
    ctx.fillStyle = withAlpha('#d8b7ff', 0.8);
    ctx.beginPath();
    ctx.moveTo(x, y - 3.4);
    ctx.lineTo(x + 2.2, y);
    ctx.lineTo(x, y + 3.4);
    ctx.lineTo(x - 2.2, y);
    ctx.closePath();
    ctx.fill();
  }

  // Stone ring at the base
  ctx.fillStyle = withAlpha(P.stoneB, 0.9);
  ctx.beginPath();
  ctx.ellipse(0, 0, 20, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = withAlpha(P.stoneA, 0.9);
  ctx.beginPath();
  ctx.ellipse(0, -1.6, 18, 6.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = withAlpha('#c8a6ff', 0.6 + Math.sin(time * 2) * 0.2);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, -1.6, 13, 4.4, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------- CORE

export function drawCore(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  cam: Camera,
  time: number,
  hpRatio: number,
  flash: number,
): void {
  const p = project(cam, map.core.x, map.core.y);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(cam.scale, cam.scale);
  const P = map.palette;
  const accent = hpRatio > 0.5 ? map.palette.accent : '#ff8a6a';
  const dim = 0.55 + hpRatio * 0.45;
  const bob = Math.sin(time * 1.4) * 2.4;

  groundShadow(ctx, 52, 23, 0.42);
  // Dais steps
  ell(ctx, 0, 6, 48, 22, shade(P.stoneB, -0.18));
  ctx.fillRect(-48, 0, 96, 6);
  ell(ctx, 0, 0, 48, 22, P.stoneB);
  ell(ctx, 0, -3, 42, 18, P.stoneA);
  ctx.strokeStyle = withAlpha(P.stoneRim, 0.8);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, -3, 42, 18, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Rune ring
  ctx.strokeStyle = withAlpha(accent, 0.35 + flash * 0.4);
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(0, -3, 34, 14.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = withAlpha(accent, 0.28);
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 28, -3 + Math.sin(a) * 12);
    ctx.lineTo(Math.cos(a) * 33, -3 + Math.sin(a) * 14);
    ctx.stroke();
  }

  // Corner obelisks
  for (const [x, y, h] of [
    [-34, 2, 26],
    [34, 2, 26],
    [-14, -12, 18],
    [14, -12, 18],
  ] as [number, number, number][]) {
    ctx.fillStyle = withAlpha(P.stoneB, 0.95);
    ctx.beginPath();
    ctx.moveTo(x - 4, y);
    ctx.lineTo(x - 2.6, y - h);
    ctx.lineTo(x + 2.6, y - h);
    ctx.lineTo(x + 4, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = withAlpha(accent, 0.8 * dim);
    ctx.beginPath();
    ctx.moveTo(x, y - h - 4);
    ctx.lineTo(x + 2, y - h - 1);
    ctx.lineTo(x, y - h + 2);
    ctx.lineTo(x - 2, y - h - 1);
    ctx.closePath();
    ctx.fill();
  }

  // Energy column
  const beam = ctx.createLinearGradient(0, -150, 0, -18);
  beam.addColorStop(0, withAlpha(accent, 0));
  beam.addColorStop(0.6, withAlpha(accent, 0.14 * dim));
  beam.addColorStop(1, withAlpha(accent, 0.32 * dim));
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(-13, -18);
  ctx.lineTo(-26, -160);
  ctx.lineTo(26, -160);
  ctx.lineTo(13, -18);
  ctx.closePath();
  ctx.fill();

  // Central pillar
  const pillar = ctx.createLinearGradient(-10, 0, 10, 0);
  pillar.addColorStop(0, P.stoneB);
  pillar.addColorStop(0.5, P.stoneA);
  pillar.addColorStop(1, P.stoneB);
  ctx.fillStyle = pillar;
  ctx.beginPath();
  ctx.moveTo(-10, -4);
  ctx.lineTo(-7, -24);
  ctx.lineTo(7, -24);
  ctx.lineTo(10, -4);
  ctx.closePath();
  ctx.fill();

  // Crystal glow
  const cy = -74 + bob;
  const glow = ctx.createRadialGradient(0, cy, 2, 0, cy, 52);
  glow.addColorStop(0, withAlpha(accent, 0.55 * dim));
  glow.addColorStop(0.45, withAlpha(accent, 0.18 * dim));
  glow.addColorStop(1, withAlpha(accent, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, cy, 52, 0, Math.PI * 2);
  ctx.fill();

  // Crystal diamond
  const size = 22 + Math.sin(time * 2) * 1.2;
  const cg = ctx.createLinearGradient(0, cy - size, 0, cy + size);
  cg.addColorStop(0, mixHex(accent, '#ffffff', 0.6));
  cg.addColorStop(0.45, mixHex(accent, '#ffffff', 0.15));
  cg.addColorStop(1, shade(accent, -0.4));
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.moveTo(0, cy - size * 1.35);
  ctx.lineTo(size * 0.74, cy - size * 0.2);
  ctx.lineTo(0, cy + size);
  ctx.lineTo(-size * 0.74, cy - size * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = withAlpha('#ffffff', 0.55);
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = withAlpha('#ffffff', 0.35);
  ctx.beginPath();
  ctx.moveTo(0, cy - size * 1.1);
  ctx.lineTo(size * 0.3, cy - size * 0.2);
  ctx.lineTo(0, cy + size * 0.6);
  ctx.lineTo(-size * 0.12, cy - size * 0.2);
  ctx.closePath();
  ctx.fill();

  // Orbiting rings
  for (let i = 0; i < 3; i++) {
    const a = time * (0.5 + i * 0.18) + i * 1.4;
    ctx.strokeStyle = withAlpha(i === 1 ? '#ffffff' : accent, 0.3 + i * 0.12);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, cy, 30 + i * 7, 7 + i * 2.6, a * 0.35, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Core cracks when hurt
  if (hpRatio < 0.7) {
    ctx.strokeStyle = withAlpha('#ff6b52', 0.4 + flash * 0.5);
    ctx.lineWidth = 1.2;
    const cracks = hpRatio < 0.35 ? 5 : 3;
    for (let i = 0; i < cracks; i++) {
      const a = i * 1.9;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 34, -3 + Math.sin(a) * 14);
      ctx.lineTo(Math.cos(a) * 22, -6 + Math.sin(a) * 9);
      ctx.lineTo(Math.cos(a + 0.3) * 12, -2 + Math.sin(a) * 5);
      ctx.stroke();
    }
  }

  if (flash > 0.01) {
    ctx.fillStyle = withAlpha('#ff7a5c', flash * 0.22);
    ctx.beginPath();
    ctx.ellipse(0, -20, 54, 42, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
