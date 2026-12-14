// Procedural environment props, painted once into cached sprites.

import type { DecorationSpec, MapDef } from '../config';
import { project, rng, type Camera } from '../geom';
import { mixHex, rgba, shade, withAlpha } from './paint';

const SS = 1.5; // supersampling for crisp sprites
const SPRITE_W = 220;
const SPRITE_H = 252;
const GROUND_X = 110;
const GROUND_Y = 226;

const cache = new Map<string, HTMLCanvasElement>();

type Pal = Record<string, string>;

function spriteFor(map: MapDef, type: string, variant: number): HTMLCanvasElement {
  const key = `${map.id}:${type}:${variant}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(SPRITE_W * SS);
  canvas.height = Math.round(SPRITE_H * SS);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(SS, 0, 0, SS, 0, 0);
  ctx.translate(GROUND_X, GROUND_Y);
  const rand = rng(variant * 977 + type.length * 131 + map.seed);
  drawProp(ctx, map, type, variant, rand);
  cache.set(key, canvas);
  return canvas;
}

export function drawDecor(ctx: CanvasRenderingContext2D, map: MapDef, cam: Camera, spec: DecorationSpec): void {
  const sprite = spriteFor(map, spec.type, spec.variant);
  const p = project(cam, spec.x, spec.y);
  const scale = (cam.scale * spec.scale) / SS;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (spec.flip) ctx.scale(-1, 1);
  ctx.scale(scale, scale);
  ctx.drawImage(sprite, -GROUND_X, -GROUND_Y);
  ctx.restore();
}

function shadow(ctx: CanvasRenderingContext2D, rx: number, ry: number, alpha = 0.28): void {
  const g = ctx.createRadialGradient(0, 5, 2, 0, 5, rx * 1.25);
  g.addColorStop(0, `rgba(6, 12, 8, ${alpha})`);
  g.addColorStop(0.7, `rgba(6, 12, 8, ${alpha * 0.5})`);
  g.addColorStop(1, 'rgba(6, 12, 8, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 5, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function trunk(ctx: CanvasRenderingContext2D, height: number, width: number, color: string, lean = 0): void {
  ctx.beginPath();
  ctx.moveTo(-width, 0);
  ctx.quadraticCurveTo(-width * 0.7 + lean, -height * 0.55, -width * 0.55 + lean, -height);
  ctx.lineTo(width * 0.55 + lean, -height);
  ctx.quadraticCurveTo(width * 0.7 + lean, -height * 0.55, width, 0);
  ctx.closePath();
  const g = ctx.createLinearGradient(-width, 0, width, 0);
  g.addColorStop(0, shade(color, -0.25));
  g.addColorStop(0.5, color);
  g.addColorStop(1, shade(color, -0.4));
  ctx.fillStyle = g;
  ctx.fill();
}

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, hi?: string): void {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.15, x, y, r);
  g.addColorStop(0, hi ?? shade(color, 0.24));
  g.addColorStop(0.65, color);
  g.addColorStop(1, shade(color, -0.22));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function pineTree(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number, snow: boolean): void {
  const h = 90 + rand() * 34;
  shadow(ctx, 26, 10);
  trunk(ctx, h * 0.4, 6, P.trunk);
  const layers = 3;
  for (let i = 0; i < layers; i++) {
    const y = -h * 0.3 - i * (h * 0.21);
    const w = (34 - i * 7) * (0.9 + rand() * 0.2);
    const lh = h * 0.36;
    ctx.beginPath();
    ctx.moveTo(0, y - lh);
    ctx.quadraticCurveTo(w * 0.42, y - lh * 0.35, w, y + 3);
    ctx.quadraticCurveTo(0, y - 6, -w, y + 3);
    ctx.quadraticCurveTo(-w * 0.42, y - lh * 0.35, 0, y - lh);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, y - lh, 0, y);
    g.addColorStop(0, mixHex(P.leafB, P.leafGlow, 0.15));
    g.addColorStop(1, shade(P.leafC, -0.06));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(P.leafC, 0.6);
    ctx.lineWidth = 1;
    ctx.stroke();
    if (snow) {
      ctx.beginPath();
      ctx.moveTo(0, y - lh + 3);
      ctx.quadraticCurveTo(w * 0.4, y - lh * 0.4, w * 0.72, y - lh * 0.16);
      ctx.quadraticCurveTo(0, y - lh * 0.26, -w * 0.72, y - lh * 0.16);
      ctx.quadraticCurveTo(-w * 0.4, y - lh * 0.4, 0, y - lh + 3);
      ctx.fillStyle = withAlpha('#ffffff', 0.85);
      ctx.fill();
    }
  }
}

function broadleaf(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number, palette: 'green' | 'autumn' | 'birch'): void {
  const h = 84 + rand() * 30;
  shadow(ctx, 30, 11);
  if (palette === 'birch') {
    ctx.fillStyle = '#d8d9c8';
    ctx.beginPath();
    ctx.moveTo(-6, 0);
    ctx.lineTo(-4, -h * 0.7);
    ctx.lineTo(4, -h * 0.7);
    ctx.lineTo(6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(50,45,40,0.6)';
    for (let i = 0; i < 5; i++) {
      const yy = -8 - rand() * h * 0.6;
      ctx.fillRect(-4 + rand() * 4, yy, 7, 1.6);
    }
  } else {
    trunk(ctx, h * 0.62, 7, P.trunk, rand() * 4 - 2);
  }
  const leaves = palette === 'autumn' ? [P.leafA, P.leafB, P.leafC] : [P.leafA, P.leafB, P.leafC];
  const count = 5;
  const baseY = -h * 0.72;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.5;
    const r = 15 + rand() * 9;
    const x = Math.cos(a) * r;
    const y = baseY + Math.sin(a) * r * 0.6;
    blob(ctx, x, y, 20 + rand() * 8, leaves[i % leaves.length], palette === 'autumn' ? mixHex(P.leafB, P.leafGlow, 0.3) : undefined);
  }
  blob(ctx, 0, baseY - 12, 20, leaves[1], mixHex(P.leafB, P.leafGlow, 0.32));
  if (palette === 'autumn') {
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = withAlpha(i % 2 ? P.leafA : P.leafGlow, 0.8);
      ctx.beginPath();
      ctx.ellipse(-18 + rand() * 36, baseY + 18 + rand() * 26, 2.6, 1.4, rand() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function bush(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number, snowy: boolean, dark: boolean): void {
  shadow(ctx, 24, 8, 0.22);
  const colors = dark ? [P.leafC, shade(P.leafC, -0.25)] : [P.leafB, P.leafA];
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 9 + rand() * 3;
    const r = 10 + rand() * 5;
    blob(ctx, x, -r * 0.7, r, colors[i % 2]);
  }
  if (snowy) {
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.ellipse(-8 + i * 8, -13 + rand() * 3, 8, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function rockProp(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number, snowy = false, dark = false): void {
  shadow(ctx, 24, 8, 0.27);
  const w = 20 + rand() * 10;
  const h = 15 + rand() * 9;
  const pts: [number, number][] = [
    [-w, -2],
    [-w * 0.7, -h * 0.8],
    [-w * 0.1, -h],
    [w * 0.55, -h * 0.8],
    [w, -h * 0.24],
    [w * 0.5, 2],
    [-w * 0.4, 2],
  ];
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -h, 0, 4);
  g.addColorStop(0, dark ? shade(P.rockA, -0.2) : P.rockLight);
  g.addColorStop(1, P.rockB);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = withAlpha('#141612', 0.3);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-w * 0.1, -h + 1);
  ctx.lineTo(-w * 0.18, -h * 0.36);
  ctx.lineTo(w * 0.34, -h * 0.3);
  ctx.lineTo(w * 0.5, -h * 0.74);
  ctx.closePath();
  ctx.fillStyle = withAlpha('#ffffff', 0.12);
  ctx.fill();
  if (snowy) {
    ctx.beginPath();
    ctx.moveTo(-w * 0.66, -h * 0.74);
    ctx.quadraticCurveTo(-w * 0.2, -h * 1.02, w * 0.4, -h * 0.8);
    ctx.quadraticCurveTo(w * 0.1, -h * 0.7, -w * 0.66, -h * 0.74);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();
  }
}

function mushroom(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number): void {
  shadow(ctx, 10, 4, 0.2);
  for (let i = 0; i < 2; i++) {
    const x = (i - 0.5) * 8;
    const h = 10 + rand() * 6;
    ctx.fillStyle = '#e8ddc6';
    ctx.fillRect(x - 1.4, -h, 2.8, h);
    const g = ctx.createLinearGradient(x, -h - 7, x, -h);
    g.addColorStop(0, '#d9564a');
    g.addColorStop(1, '#9d332d');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, -h, 7, 5, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,240,220,0.8)';
    ctx.beginPath();
    ctx.arc(x - 2, -h - 2, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
}

function fern(ctx: CanvasRenderingContext2D, P: Pal): void {
  shadow(ctx, 15, 5, 0.17);
  for (let k = -2; k <= 2; k++) {
    const a = -Math.PI / 2 + k * 0.42;
    const len = 16 + (2 - Math.abs(k)) * 4;
    ctx.strokeStyle = mixHex(P.leafA, P.leafB, 0.4);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(Math.cos(a) * len * 0.6, -len * 0.7, Math.cos(a) * len, Math.sin(a) * len);
    ctx.stroke();
    for (let j = 1; j <= 3; j++) {
      const t = j / 4;
      const bx = Math.cos(a) * len * t;
      const by = -len * 0.7 * t + Math.sin(a) * len * t * 0.4;
      ctx.beginPath();
      ctx.ellipse(bx, by, 3.2, 1.2, a + 0.8, 0, Math.PI * 2);
      ctx.fillStyle = withAlpha(P.leafB, 0.9);
      ctx.fill();
    }
  }
}

function flowers(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number): void {
  for (let i = 0; i < 6; i++) {
    const x = (rand() - 0.5) * 26;
    const y = (rand() - 0.5) * 8;
    const h = 7 + rand() * 7;
    ctx.strokeStyle = withAlpha(P.leafA, 0.8);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rand() * 3 - 1.5, y - h);
    ctx.stroke();
    ctx.fillStyle = i % 2 ? P.accent : mixHex(P.accent, '#ffffff', 0.5);
    ctx.beginPath();
    ctx.arc(x, y - h, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,240,170,0.9)';
    ctx.beginPath();
    ctx.arc(x, y - h, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
}

function stump(ctx: CanvasRenderingContext2D, P: Pal): void {
  shadow(ctx, 14, 5, 0.22);
  ctx.fillStyle = P.trunk;
  ctx.beginPath();
  ctx.ellipse(0, -4, 11, 9, 0, Math.PI, 0);
  ctx.rect(-11, -4, 22, 4);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -8, 11, 5, 0, 0, Math.PI * 2);
  ctx.fillStyle = shade(P.trunk, 0.35);
  ctx.fill();
  ctx.strokeStyle = withAlpha(shade(P.trunk, -0.4), 0.7);
  ctx.beginPath();
  ctx.ellipse(0, -8, 5, 2.4, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function pumpkin(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number): void {
  shadow(ctx, 17, 6, 0.24);
  for (let i = -1; i <= 1; i++) {
    ctx.fillStyle = i === 0 ? '#d97b2c' : '#b95f1d';
    ctx.beginPath();
    ctx.ellipse(i * 5, -8, 9, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(90,40,10,0.4)';
  ctx.lineWidth = 1;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.ellipse(i * 5, -8, 9, 8, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#4c6b2b';
  ctx.fillRect(-1.4, -19, 2.8, 5);
  ctx.fillStyle = withAlpha(P.leafA, 0.9);
  ctx.beginPath();
  ctx.ellipse(4 + rand() * 2, -16, 4, 2, -0.4, 0, Math.PI * 2);
  ctx.fill();
}

function grassTuft(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number): void {
  ctx.strokeStyle = withAlpha(P.leafGlow, 0.65);
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 6; i++) {
    const x = (rand() - 0.5) * 16;
    const h = 8 + rand() * 10;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.quadraticCurveTo(x + 2, -h * 0.6, x + (rand() - 0.5) * 9, -h);
    ctx.stroke();
  }
}

function snowDrift(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number): void {
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i === 2 ? 'rgba(255,255,255,0.95)' : 'rgba(230,242,250,0.9)';
    ctx.beginPath();
    ctx.ellipse((rand() - 0.5) * 8, -3 - i * 2, 18 - i * 3, 6 - i * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = withAlpha(P.water, 0.25);
  ctx.beginPath();
  ctx.ellipse(0, -2, 16, 4, 0, 0, Math.PI);
  ctx.stroke();
}

function iceCrystal(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number): void {
  shadow(ctx, 17, 6, 0.2);
  ctx.save();
  ctx.shadowColor = withAlpha(P.waterLight, 0.8);
  ctx.shadowBlur = 14;
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 7;
    const h = 18 + rand() * 16 - Math.abs(i - 1) * 4;
    const w = 4.4;
    ctx.beginPath();
    ctx.moveTo(x - w, 0);
    ctx.lineTo(x - w * 0.4, -h);
    ctx.lineTo(x + w * 0.5, -h * 0.82);
    ctx.lineTo(x + w, 0);
    ctx.closePath();
    const g = ctx.createLinearGradient(x, 0, x, -h);
    g.addColorStop(0, P.waterDeep);
    g.addColorStop(0.6, P.water);
    g.addColorStop(1, mixHex(P.waterLight, '#ffffff', 0.5));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.stroke();
  }
  ctx.restore();
}

function deadTree(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number, snowy: boolean): void {
  shadow(ctx, 20, 7, 0.22);
  ctx.strokeStyle = mixHex(P.trunk, '#000000', 0.25);
  ctx.lineCap = 'round';
  const branch = (x: number, y: number, angle: number, len: number, depth: number) => {
    const nx = x + Math.cos(angle) * len;
    const ny = y + Math.sin(angle) * len;
    ctx.lineWidth = Math.max(1.2, depth * 1.9);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(angle + 0.2) * len * 0.5, y + Math.sin(angle + 0.2) * len * 0.5, nx, ny);
    ctx.stroke();
    if (depth > 0) {
      branch(nx, ny, angle - 0.5 - rand() * 0.2, len * 0.65, depth - 1);
      branch(nx, ny, angle + 0.45 + rand() * 0.2, len * 0.6, depth - 1);
    }
  };
  branch(0, 0, -Math.PI / 2, 30 + rand() * 12, 2);
  if (snowy) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.ellipse(0, -4, 14, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function obsidian(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number): void {
  shadow(ctx, 22, 8, 0.28);
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 11;
    const h = 30 + rand() * 24;
    const w = 7 + rand() * 3;
    ctx.beginPath();
    ctx.moveTo(x - w, 0);
    ctx.lineTo(x - w * 0.3, -h);
    ctx.lineTo(x + w * 0.7, -h * 0.7);
    ctx.lineTo(x + w, 0);
    ctx.closePath();
    const g = ctx.createLinearGradient(x, 0, x, -h);
    g.addColorStop(0, '#221a1c');
    g.addColorStop(0.7, P.rockB);
    g.addColorStop(1, P.rockA);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = withAlpha(P.water, 0.5);
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function emberTree(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number): void {
  shadow(ctx, 24, 8, 0.3);
  ctx.strokeStyle = P.trunk;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(4, -24, -2, -52);
  ctx.stroke();
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const a = -1.9 + i * 0.55;
    ctx.beginPath();
    ctx.moveTo(-1, -30 - i * 4);
    ctx.quadraticCurveTo(Math.cos(a) * 12, -38 - i * 3, Math.cos(a) * 22, -44 - i * 4);
    ctx.stroke();
  }
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = withAlpha(P.leafGlow, 0.85);
    ctx.beginPath();
    ctx.arc(-16 + rand() * 32, -46 + rand() * 12, 2 + rand() * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = withAlpha(P.water, 0.7);
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-1 + rand() * 3, -8);
    ctx.lineTo(2 + rand() * 3, -18 - rand() * 8);
    ctx.stroke();
  }
}

function lavaRock(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number): void {
  ctx.save();
  ctx.shadowColor = withAlpha(P.water, 0.5);
  ctx.shadowBlur = 12;
  rockProp(ctx, P, rand, false, true);
  ctx.restore();
  ctx.strokeStyle = withAlpha(P.water, 0.8);
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-8 + i * 7, -4);
    ctx.lineTo(-4 + i * 7, -12 - rand() * 5);
    ctx.lineTo(1 + i * 7, -16 - rand() * 3);
    ctx.stroke();
  }
}

function crystalCluster(ctx: CanvasRenderingContext2D, P: Pal, rand: () => number): void {
  shadow(ctx, 16, 6, 0.2);
  ctx.save();
  ctx.shadowColor = withAlpha(P.water, 0.8);
  ctx.shadowBlur = 16;
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 7;
    const h = 14 + rand() * 16;
    ctx.beginPath();
    ctx.moveTo(x - 4, 0);
    ctx.lineTo(x, -h);
    ctx.lineTo(x + 4, 0);
    ctx.closePath();
    const g = ctx.createLinearGradient(x, 0, x, -h);
    g.addColorStop(0, '#a33a12');
    g.addColorStop(0.6, P.water);
    g.addColorStop(1, P.foam);
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.restore();
}

function drawProp(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  type: string,
  variant: number,
  rand: () => number,
): void {
  const P = map.palette;
  switch (type) {
    case 'pine':
      pineTree(ctx, P, rand, false);
      break;
    case 'snowPine':
      pineTree(ctx, P, rand, true);
      break;
    case 'oak':
      broadleaf(ctx, P, rand, 'green');
      break;
    case 'maple':
      broadleaf(ctx, P, rand, 'autumn');
      break;
    case 'birch':
      broadleaf(ctx, P, rand, 'birch');
      break;
    case 'bush':
      bush(ctx, P, rand, false, false);
      break;
    case 'snowBush':
      bush(ctx, P, rand, true, false);
      break;
    case 'ashBush':
      bush(ctx, P, rand, false, true);
      break;
    case 'rock':
      rockProp(ctx, P, rand);
      break;
    case 'boulder':
      rockProp(ctx, P, rand, true);
      break;
    case 'mushroom':
      mushroom(ctx, P, rand);
      break;
    case 'fern':
      fern(ctx, P);
      break;
    case 'flowers':
      flowers(ctx, P, rand);
      break;
    case 'stump':
      stump(ctx, P);
      break;
    case 'pumpkin':
      pumpkin(ctx, P, rand);
      break;
    case 'grassTuft':
      grassTuft(ctx, P, rand);
      break;
    case 'snowDrift':
      snowDrift(ctx, P, rand);
      break;
    case 'iceCrystal':
      iceCrystal(ctx, P, rand);
      break;
    case 'deadTree':
      deadTree(ctx, P, rand, map.ambient === 'snow');
      break;
    case 'obsidian':
      obsidian(ctx, P, rand);
      break;
    case 'emberTree':
      emberTree(ctx, P, rand);
      break;
    case 'lavaRock':
      lavaRock(ctx, P, rand);
      break;
    case 'crystal':
      crystalCluster(ctx, P, rand);
      break;
    default:
      bush(ctx, P, rand, false, false);
  }
}

// Deterministic decorative rocks and small props for the preview / backdrop painter.
export function paintScatteredProps(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  cam: Camera,
  count: number,
): void {
  const rand = rng(map.seed ^ 0x1471);
  const props: DecorationSpec[] = [];
  for (let i = 0; i < count; i++) {
    const x = 2 + rand() * 14;
    const y = 2 + rand() * 14;
    props.push({
      x,
      y,
      type: map.ambient === 'snow' ? 'flower' : 'flowers',
      scale: 0.65 + rand() * 0.3,
      variant: Math.floor(rand() * 5),
      flip: rand() > 0.5,
    });
  }
  props.sort((a, b) => a.x + a.y - (b.x + b.y));
  for (const p of props) drawDecor(ctx, map, cam, p);
}

export { rgba };
