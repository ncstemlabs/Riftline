// Canvas compositor for the battlefield: terrain cache, depth-sorted actors, effects.

import { TOWERS, type TowerId } from '../config';
import { TILE_H, TILE_W, clamp, project, sampleTrack, unproject, fitCamera, rng, type Camera, type Vec } from '../geom';
import type { Game } from '../sim';
import { drawDecor } from './decor';
import { islandOutline, paintBackground, paintIsland, streamTracks } from './terrain';
import { drawCore, drawPortal, drawTower } from './structures';
import {
  drawBeam,
  drawBlast,
  drawEnemy,
  drawField,
  drawFloater,
  drawInvalid,
  drawPadRing,
  drawProjectile,
  drawRangeIndicator,
} from './units';
import { rgba, withAlpha } from './paint';
import type { Cache } from '../sim';

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  kind: 'spark' | 'smoke' | 'wisp';
}

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  rot: number;
}

interface StreamSpark {
  stream: number;
  base: number;
  lateral: number;
  speed: number;
  len: number;
}

interface Star {
  x: number;
  y: number;
  size: number;
  phase: number;
  speed: number;
  bright: number;
}

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  readonly game: Game;
  ctx: CanvasRenderingContext2D;
  cam: Camera;
  t = 0;
  dpr = 1;
  width = 800;
  height = 600;
  /** Scale that fits the whole island in the battlefield area. */
  fitScale = 0.4;
  /** Scale used when the player has not zoomed. */
  homeScale = 0.7;
  maxScale = 1.5;
  private homeCx = 0;
  private homeCy = 0;
  private viewScale = 0.7;
  private panX = 0;
  private panY = 0;
  private viewInit = false;
  private staticDirty = false;
  private staticLayer: HTMLCanvasElement | null = null;
  private skyLayer: HTMLCanvasElement | null = null;
  private stars: Star[] = [];
  private particles: Particle[] = [];
  private ambient: AmbientParticle[] = [];
  private streamSparks: StreamSpark[] = [];
  private pointer: { x: number; y: number } | null = null;
  private pointerTile: Vec | null = null;

  constructor(canvas: HTMLCanvasElement, game: Game) {
    this.canvas = canvas;
    this.game = game;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.cam = fitCamera(game.map.bounds, 800, 600, 128, 24, 112);
    this.buildStreamSparks();
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width;
    this.height = height;
    this.dpr = Math.min(2, Math.max(1, dpr));
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.computeRanges();
    if (!this.viewInit) {
      this.viewScale = this.homeScale;
      this.viewInit = true;
    }
    this.applyView();
    this.rebuildStatic();
    this.resetAmbient();
  }

  /** Island footprint on screen at scale 1. */
  private mapScreenSize(): { w: number; h: number } {
    const b = this.game.map.bounds;
    const w = (b.x1 - b.x0 + (b.y1 - b.y0)) * TILE_W * 0.5;
    return { w, h: w * (TILE_H / TILE_W) };
  }

  /** Inner rectangle that holds the road, pads and core. */
  private focusArea(): { x0: number; y0: number; x1: number; y1: number } {
    const map = this.game.map;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const take = (p: Vec) => {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    };
    map.path.forEach(take);
    map.pads.forEach(take);
    take(map.core);
    const b = map.bounds;
    return {
      x0: Math.max(b.x0, x0 - 1.1),
      y0: Math.max(b.y0, y0 - 1.1),
      x1: Math.min(b.x1, x1 + 1.1),
      y1: Math.min(b.y1, y1 + 1.1),
    };
  }

  /** Work out the fit and home scales for the current canvas size. */
  private computeRanges(): void {
    const { w, h } = this.mapScreenSize();
    const focus = this.focusArea();
    const fw = (focus.x1 - focus.x0 + (focus.y1 - focus.y0)) * TILE_W * 0.5;
    const fh = fw * (TILE_H / TILE_W);
    const availW = Math.max(200, this.width - 18);
    const topHud = this.height < 620 ? 82 : 96;
    const bottomHud = this.height < 620 ? 128 : 158;
    const availH = Math.max(180, this.height - topHud - bottomHud);
    this.fitScale = Math.min(availW / (w + 40), availH / (h + 80));
    // Frame the play area, not the decorative shoreline. A portrait screen is
    // twice as tall as it is wide, so this trades a slice of width for a
    // battlefield you can actually read. The home view zooms in enough that
    // towers and enemies stay clear; the minimap and edge markers cover the rest.
    const byHeight = availH / (fh * 0.72 + 46);
    const byWidth = availW / (fw * 0.48);
    this.homeScale = Math.max(this.fitScale, Math.min(byHeight, byWidth));
    this.maxScale = this.homeScale * 2.2;
    this.homeCx = (focus.x0 + focus.x1) / 2;
    this.homeCy = (focus.y0 + focus.y1) / 2;
  }

  private applyView(): void {
    const cx = this.homeCx;
    const cy = this.homeCy;
    this.viewScale = clamp(this.viewScale, this.fitScale * 0.96, this.maxScale);
    const scale = this.viewScale;
    const { w, h } = this.mapScreenSize();
    const maxPanX = Math.max(0, (w * scale) / 2 + 26 - this.width / 2);
    const maxPanY = Math.max(0, (h * scale) / 2 + 54 - this.height / 2);
    this.panX = clamp(this.panX, -maxPanX, maxPanX);
    this.panY = clamp(this.panY, -maxPanY, maxPanY);
    this.cam.scale = scale;
    this.cam.width = this.width;
    this.cam.height = this.height;
    this.cam.ox = this.width / 2 - (cx - cy) * (TILE_W / 2) * scale + this.panX;
    this.cam.oy = this.height / 2 - (cx + cy) * (TILE_H / 2) * scale + this.panY - this.height * 0.015;
    this.staticDirty = true;
  }

  /** Zoom around a screen point. */
  zoomBy(factor: number, sx = this.width / 2, sy = this.height / 2): void {
    const anchor = unproject(this.cam, sx, sy);
    this.viewScale = clamp(this.viewScale * factor, this.fitScale * 0.96, this.maxScale);
    this.applyView();
    const after = project(this.cam, anchor.x, anchor.y);
    this.panX += sx - after.x;
    this.panY += sy - after.y;
    this.applyView();
  }

  panBy(dx: number, dy: number): void {
    this.panX += dx;
    this.panY += dy;
    this.applyView();
  }

  resetView(): void {
    this.viewScale = this.homeScale;
    this.panX = 0;
    this.panY = 0;
    this.applyView();
  }

  surveyView(): void {
    this.viewScale = this.fitScale;
    this.panX = 0;
    this.panY = 0;
    this.applyView();
  }

  private rebuildStatic(): void {
    let canvas = this.staticLayer;
    if (!canvas) {
      canvas = document.createElement('canvas');
      this.staticLayer = canvas;
    }
    const w = Math.round(this.width * this.dpr);
    const h = Math.round(this.height * this.dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    // Sky and island live on separate layers so the sky can carry stars, a sun
    // and a moon while the island keeps its cached pixels.
    let sky = this.skyLayer;
    if (!sky) {
      sky = document.createElement('canvas');
      this.skyLayer = sky;
    }
    if (sky.width !== w || sky.height !== h) {
      sky.width = w;
      sky.height = h;
    }
    const sctx = sky.getContext('2d')!;
    sctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    sctx.clearRect(0, 0, this.width, this.height);
    paintBackground(sctx, this.game.map, this.width, this.height);
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    paintIsland(ctx, this.game.map, this.cam, 0);
    this.staticDirty = false;
  }

  private buildStars(): void {
    const rand = rng(this.game.map.seed ^ 0x57a75);
    const count = Math.round((this.width * this.height) / 3200);
    this.stars = Array.from({ length: count }, () => ({
      x: rand() * this.width,
      y: rand() * this.height * 0.74,
      size: 0.5 + rand() * 1.45,
      phase: rand() * Math.PI * 2,
      speed: 0.5 + rand() * 1.9,
      bright: 0.35 + rand() * 0.65,
    }));
  }

  private resetAmbient(): void {
    this.buildStars();
    const rand = rng(this.game.map.seed ^ 0xa51f);
    const count = this.width < 720 ? 30 : 52;
    this.ambient = Array.from({ length: count }, () => ({
      x: rand() * this.width,
      y: rand() * this.height,
      vx: 0,
      vy: 0,
      size: 0.8 + rand() * 2.2,
      phase: rand() * Math.PI * 2,
      rot: rand() * Math.PI,
    }));
  }

  private buildStreamSparks(): void {
    const rand = rng(this.game.map.seed ^ 0x2cc9);
    this.streamSparks = [];
    this.game.map.streams.forEach((_, idx) => {
      for (let i = 0; i < 12; i++) {
        this.streamSparks.push({
          stream: idx,
          base: rand(),
          lateral: (rand() - 0.5) * 0.8,
          speed: 0.25 + rand() * 0.5,
          len: 3 + rand() * 6,
        });
      }
    });
  }

  setPointer(clientX: number, clientY: number, inside: boolean): void {
    if (!inside) {
      this.pointer = null;
      this.pointerTile = null;
      this.game.hoverAt(-99, -99);
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    this.pointer = { x, y };
    const tile = unproject(this.cam, x, y);
    this.pointerTile = tile;
    if (!this.game.pulse.armed) {
      this.game.hoverAt(tile.x, tile.y);
    } else {
      this.game.hoverAt(-99, -99);
    }
  }

  toTile(clientX: number, clientY: number): Vec {
    const rect = this.canvas.getBoundingClientRect();
    return unproject(this.cam, clientX - rect.left, clientY - rect.top);
  }

  frame(dt: number): void {
    const game = this.game;
    const anim = game.paused ? 0 : Math.min(0.1, dt * game.speed);
    this.t += anim;
    const ctx = this.ctx;
    const shake = game.shake * game.shakeScale;
    this.cam.shakeX = shake > 0.01 ? (Math.random() - 0.5) * 16 * shake : 0;
    this.cam.shakeY = shake > 0.01 ? (Math.random() - 0.5) * 10 * shake : 0;

    if (!this.staticLayer || this.staticDirty) this.rebuildStatic();
    ctx.fillStyle = game.map.palette.skyTop;
    ctx.fillRect(0, 0, this.width, this.height);
    if (this.skyLayer) ctx.drawImage(this.skyLayer, 0, 0, this.width, this.height);
    this.drawCelestial();
    if (this.staticLayer) {
      ctx.drawImage(this.staticLayer, this.cam.shakeX, this.cam.shakeY, this.width, this.height);
    }
    this.drawRoadFlow();

    this.drainFx();
    this.updateParticles(anim);
    this.drawStreamGlints();

    // Ground-level overlays.
    for (const f of game.fields) drawField(ctx, this.cam, f, this.t);
    this.drawPadHints();
    this.drawBuildOverlays();

    const items: { depth: number; draw: () => void }[] = [];
    for (const d of game.map.decorations) {
      items.push({
        depth: d.x + d.y,
        draw: () => drawDecor(ctx, game.map, this.cam, d),
      });
    }
    items.push({
      depth: game.map.path[0].x + game.map.path[0].y + 0.02,
      draw: () => drawPortal(ctx, game.map, this.cam, this.t),
    });
    items.push({
      depth: game.map.core.x + game.map.core.y + 0.04,
      draw: () => drawCore(ctx, game.map, this.cam, this.t, game.coreHp / game.coreMax, game.coreFlash),
    });
    for (const tower of game.towers) {
      const pos = game.towerPosition(tower);
      items.push({
        depth: pos.x + pos.y + 0.06,
        draw: () => drawTower(ctx, game.map, this.cam, tower, TOWERS[tower.type], pos, this.t),
      });
    }
    for (const cache of game.caches) {
      items.push({
        depth: cache.x + cache.y + 0.05,
        draw: () => this.drawCache(cache),
      });
    }
    for (const enemy of game.enemies) {
      if (enemy.dead) continue;
      items.push({
        depth: enemy.pos.x + enemy.pos.y + 0.03,
        draw: () => drawEnemy(ctx, game.map, this.cam, enemy, game.time),
      });
    }
    for (const p of game.projectiles) {
      items.push({
        depth: p.x + p.y + 0.5,
        draw: () => drawProjectile(ctx, this.cam, p, this.t),
      });
    }
    items.sort((a, b) => a.depth - b.depth);
    for (const item of items) item.draw();

    for (const b of game.blasts) drawBlast(ctx, this.cam, b);
    for (const b of game.beams) drawBeam(ctx, this.cam, b, this.t);
    for (const f of game.floaters) drawFloater(ctx, this.cam, f);
    this.drawParticles();
    this.drawAmbient(anim);
    this.drawLighting();
    this.drawVignette();
    this.drawStars();
    this.drawLanterns();
    this.drawMinimap();
    this.drawEdgeMarkers();
  }

  // ------------------------------------------------------------- day & night

  /** Sun and moon ride the sky behind the island as the light drains away. */
  private drawCelestial(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const t = clamp(1 - this.game.light, 0, 1);
    const sunA = clamp(1 - t * 1.12, 0, 1);
    if (sunA > 0.01) {
      const sx = w * (0.1 + 0.8 * t);
      const sy = h * (0.13 - 0.05 * Math.sin(Math.PI * t)) - h * 0.05 * Math.max(0, t - 0.72);
      const r = Math.max(30, Math.min(w, h) * 0.11);
      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 3.4);
      glow.addColorStop(0, `rgba(255, 236, 170, ${0.55 * sunA})`);
      glow.addColorStop(0.35, `rgba(255, 196, 110, ${0.24 * sunA})`);
      glow.addColorStop(1, 'rgba(255, 170, 80, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sx, sy, r * 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 244, 208, ${0.95 * sunA})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 220, 150, ${0.35 * sunA})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();
    }
    const moonA = clamp((t - 0.56) / 0.3, 0, 1);
    if (moonA > 0.01) {
      const mx = w * (0.86 - 0.34 * ((t - 0.56) / 0.44));
      const my = h * (0.12 + 0.03 * Math.sin(Math.PI * clamp((t - 0.56) / 0.44, 0, 1)));
      const r = Math.max(24, Math.min(w, h) * 0.08);
      const glow = ctx.createRadialGradient(mx, my, 0, mx, my, r * 3.2);
      glow.addColorStop(0, `rgba(190, 214, 255, ${0.34 * moonA})`);
      glow.addColorStop(1, 'rgba(150, 180, 255, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my, r * 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(232, 240, 255, ${0.94 * moonA})`;
      ctx.beginPath();
      ctx.arc(mx, my, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(178, 196, 236, ${0.5 * moonA})`;
      ctx.beginPath();
      ctx.arc(mx - r * 0.16, my - r * 0.1, r * 0.11, 0, Math.PI * 2);
      ctx.arc(mx + r * 0.14, my + r * 0.12, r * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Warm noon wash, amber dusk and deep-blue night, multiplied over the world. */
  private drawLighting(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const L = clamp(this.game.light, 0, 1);
    // Dusk and night tint the island gold, violet and blue without crushing it
    // to black: the battle must stay readable under the stars.
    const stops = [
      { l: 1.0, r: 255, g: 251, b: 238, a: 0 },
      { l: 0.82, r: 255, g: 240, b: 208, a: 0.07 },
      { l: 0.56, r: 255, g: 186, b: 126, a: 0.22 },
      { l: 0.36, r: 176, g: 130, b: 170, a: 0.34 },
      { l: 0.16, r: 74, g: 92, b: 160, a: 0.52 },
      { l: 0.0, r: 42, g: 56, b: 128, a: 0.62 },
    ];
    let i = 0;
    while (i < stops.length - 2 && L < stops[i + 1].l) i++;
    const a = stops[i];
    const b = stops[i + 1];
    const k = clamp((a.l - L) / (a.l - b.l), 0, 1);
    const r = Math.round(a.r + (b.r - a.r) * k);
    const g = Math.round(a.g + (b.g - a.g) * k);
    const bl = Math.round(a.b + (b.b - a.b) * k);
    const alpha = a.a + (b.a - a.a) * k;
    ctx.save();
    if (alpha > 0.005) {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, `rgba(${Math.min(255, r + 14)}, ${Math.min(255, g + 12)}, ${Math.min(255, bl + 12)}, 1)`);
      grad.addColorStop(0.55, `rgb(${r}, ${g}, ${bl})`);
      grad.addColorStop(1, `rgb(${Math.round(r * 0.78)}, ${Math.round(g * 0.78)}, ${Math.round(bl * 0.82)})`);
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = alpha;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    // Light source glow: sun above the horizon, moon below it.
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 1;
    if (L > 0.5) {
      const sa = (L - 0.5) * 0.2;
      const g2 = ctx.createLinearGradient(0, 0, 0, h * 0.62);
      g2.addColorStop(0, `rgba(255, 228, 164, ${sa})`);
      g2.addColorStop(1, 'rgba(255, 228, 164, 0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);
    } else {
      // Moonlit screen wash keeps night shapes crisp.
      const na = (0.5 - L) * 0.26;
      const g2 = ctx.createLinearGradient(0, 0, 0, h * 0.8);
      g2.addColorStop(0, `rgba(132, 168, 255, ${na})`);
      g2.addColorStop(1, 'rgba(120, 158, 255, 0.02)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  /** Stars come out in the sky around the island once the sun is low. */
  private drawStars(): void {
    const L = clamp(this.game.light, 0, 1);
    const vis = clamp((0.6 - L) / 0.42, 0, 1);
    if (vis <= 0.01) return;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const outline = islandOutline(this.game.map).map((p) => project(this.cam, p.x, p.y));
    ctx.save();
    ctx.beginPath();
    ctx.rect(-2, -2, w + 4, h + 4);
    outline.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y + 14 * this.cam.scale + 4);
      else ctx.lineTo(p.x, p.y + 14 * this.cam.scale + 4);
    });
    ctx.closePath();
    ctx.clip('evenodd');
    for (const s of this.stars) {
      const tw = 0.55 + 0.45 * Math.sin(this.t * s.speed + s.phase);
      const alpha = vis * s.bright * tw;
      if (alpha < 0.03) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.size > 1.3 ? '#fff4d6' : '#d8e4ff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
      if (s.size > 1.5) {
        ctx.globalAlpha = alpha * 0.5;
        ctx.strokeStyle = '#eaf1ff';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(s.x - s.size * 3, s.y);
        ctx.lineTo(s.x + s.size * 3, s.y);
        ctx.moveTo(s.x, s.y - s.size * 3);
        ctx.lineTo(s.x, s.y + s.size * 3);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** Warm lantern pools under every tower once dusk settles in. */
  private drawLanterns(): void {
    const night = clamp((0.52 - this.game.light) / 0.45, 0, 1);
    if (night <= 0.02) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const tower of this.game.towers) {
      const pos = this.game.towerPosition(tower);
      const p = project(this.cam, pos.x, pos.y, 1.25);
      const rad = Math.max(16, 36 * this.cam.scale);
      const flick = 0.86 + 0.14 * Math.sin(this.t * 5 + tower.uid * 1.7);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad * 2);
      g.addColorStop(0, `rgba(255, 206, 122, ${0.46 * night * flick})`);
      g.addColorStop(0.45, `rgba(255, 168, 82, ${0.17 * night * flick})`);
      g.addColorStop(1, 'rgba(255, 150, 60, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    const core = project(this.cam, this.game.map.core.x, this.game.map.core.y, 1.6);
    const cr = Math.max(26, 64 * this.cam.scale);
    const cg = ctx.createRadialGradient(core.x, core.y, 0, core.x, core.y, cr * 2);
    cg.addColorStop(0, `rgba(255, 214, 140, ${0.5 * night})`);
    cg.addColorStop(1, 'rgba(255, 190, 110, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(core.x, core.y, cr * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ------------------------------------------------------------- supply caches

  private drawCache(c: Cache): void {
    const ctx = this.ctx;
    const p = project(this.cam, c.x, c.y, 0);
    const s = this.cam.scale;
    const bob = Math.sin(this.t * 2.8 + c.id * 1.3) * 2.4 * s;
    const fade = c.ttl < 3 ? 0.45 + 0.55 * Math.abs(Math.sin(this.t * 8)) : 1;
    const col = c.kind === 'credits' ? '#ffcf6a' : c.kind === 'pulse' ? '#8ff0ff' : '#ff9c8f';
    const r = 13.5 * s;
    ctx.save();
    ctx.globalAlpha = fade;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.2);
    g.addColorStop(0, withAlpha(col, 0.5));
    g.addColorStop(1, withAlpha(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 3.2, r * 1.7, 0, 0, Math.PI * 2);
    ctx.fill();
    // Light pillar so a crate is easy to spot anywhere on the map.
    const beam = ctx.createLinearGradient(p.x, p.y - r * 8, p.x, p.y);
    beam.addColorStop(0, withAlpha(col, 0));
    beam.addColorStop(1, withAlpha(col, 0.42));
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.6, p.y);
    ctx.lineTo(p.x - r * 0.16, p.y - r * 8);
    ctx.lineTo(p.x + r * 0.16, p.y - r * 8);
    ctx.lineTo(p.x + r * 0.6, p.y);
    ctx.closePath();
    ctx.fill();
    // Ring timer.
    ctx.strokeStyle = 'rgba(6, 10, 16, 0.6)';
    ctx.lineWidth = Math.max(2.6, 3.8 * s);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 1.5, r * 0.8, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = withAlpha(col, 0.92);
    ctx.lineWidth = Math.max(1.5, 2.2 * s);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 1.5, r * 0.8, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (c.ttl / c.maxTtl));
    ctx.stroke();
    // Chest.
    const cy = p.y - r * 1.15 + bob;
    ctx.fillStyle = '#2c1f17';
    ctx.strokeStyle = '#0b0e16';
    ctx.lineWidth = Math.max(2.6, 3.4 * s);
    ctx.beginPath();
    ctx.roundRect(p.x - r, cy - r * 0.62, r * 2, r * 1.24, r * 0.3);
    ctx.stroke();
    ctx.fillStyle = '#33241a';
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1.4, 2 * s);
    ctx.stroke();
    ctx.strokeStyle = withAlpha('#ffffff', 0.5);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.86, cy - r * 0.16);
    ctx.lineTo(p.x + r * 0.86, cy - r * 0.16);
    ctx.stroke();
    // Kind glyph on the lid.
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1.3, 1.7 * s);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (c.kind === 'credits') {
      ctx.beginPath();
      ctx.arc(p.x, cy, r * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3a2708';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(p.x, cy - r * 0.15);
      ctx.lineTo(p.x, cy + r * 0.15);
      ctx.stroke();
    } else if (c.kind === 'pulse') {
      ctx.beginPath();
      ctx.moveTo(p.x + r * 0.1, cy - r * 0.36);
      ctx.lineTo(p.x - r * 0.16, cy + r * 0.02);
      ctx.lineTo(p.x + r * 0.08, cy + r * 0.02);
      ctx.lineTo(p.x - r * 0.1, cy + r * 0.36);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(p.x - r * 0.22, cy);
      ctx.lineTo(p.x + r * 0.22, cy);
      ctx.moveTo(p.x, cy - r * 0.24);
      ctx.lineTo(p.x, cy + r * 0.24);
      ctx.stroke();
    }
    // Bouncing chevron above the crate says "tap me".
    const bounce = Math.sin(this.t * 4 + c.id) * 2.2 * s;
    const ay = cy - r * 1.5 + bounce;
    ctx.fillStyle = col;
    ctx.strokeStyle = 'rgba(6, 10, 16, 0.65)';
    ctx.lineWidth = Math.max(1.6, 2.2 * s);
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.42, ay + r * 0.32);
    ctx.lineTo(p.x, ay - r * 0.24);
    ctx.lineTo(p.x + r * 0.42, ay + r * 0.32);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  // ------------------------------------------------------------------ minimap

  private minimapBounds(): { x: number; y: number; w: number; h: number } {
    const w = clamp(this.width * 0.235, 84, 106);
    const h = w * (TILE_H / TILE_W);
    return { x: this.width - w - 10, y: 100, w, h };
  }

  private minimapPoint(x: number, y: number, r: { x: number; y: number; w: number; h: number }): { x: number; y: number } {
    const b = this.game.map.bounds;
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const halfW = (b.x1 - b.x0 + b.y1 - b.y0) * TILE_W * 0.25;
    const halfH = halfW * (TILE_H / TILE_W);
    const u = (x - y - (cx - cy)) * TILE_W * 0.5;
    const v = (x + y - (cx + cy)) * TILE_H * 0.5;
    return {
      x: r.x + r.w / 2 + (u / halfW) * (r.w / 2 - 4),
      y: r.y + r.h / 2 + (v / halfH) * (r.h / 2 - 3),
    };
  }

  /** Click inside the minimap to jump the camera there. Returns true if used. */
  clickMinimap(sx: number, sy: number): boolean {
    const r = this.minimapBounds();
    if (sx < r.x - 2 || sx > r.x + r.w + 2 || sy < r.y - 2 || sy > r.y + r.h + 2) return false;
    const b = this.game.map.bounds;
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const halfW = (b.x1 - b.x0 + b.y1 - b.y0) * TILE_W * 0.25;
    const halfH = halfW * (TILE_H / TILE_W);
    const u = ((sx - (r.x + r.w / 2)) / (r.w / 2 - 4)) * halfW;
    const v = ((sy - (r.y + r.h / 2)) / (r.h / 2 - 3)) * halfH;
    const a = u / (TILE_W * 0.5) + (cx - cy);
    const c = v / (TILE_H * 0.5) + (cx + cy);
    const x = clamp((a + c) / 2, b.x0, b.x1);
    const y = clamp((c - a) / 2, b.y0, b.y1);
    this.panX = -((x - y) - (cx - cy)) * (TILE_W * 0.5) * this.viewScale;
    this.panY = -((x + y) - (cx + cy)) * (TILE_H * 0.5) * this.viewScale + this.height * 0.015;
    this.applyView();
    return true;
  }

  private drawMinimap(): void {
    const ctx = this.ctx;
    const game = this.game;
    const map = game.map;
    const r = this.minimapBounds();
    const P = map.palette;
    ctx.save();
    ctx.globalAlpha = 0.97;
    ctx.fillStyle = 'rgba(4, 9, 20, 0.9)';
    ctx.strokeStyle = 'rgba(255, 214, 140, 0.62)';
    ctx.lineWidth = 1.4;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 11);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.stroke();
    ctx.clip();
    // Island diamond.
    const b = map.bounds;
    const corners = [
      this.minimapPoint(b.x0, b.y0, r),
      this.minimapPoint(b.x1, b.y0, r),
      this.minimapPoint(b.x1, b.y1, r),
      this.minimapPoint(b.x0, b.y1, r),
    ];
    ctx.beginPath();
    corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = withAlpha(P.grassA, 0.42);
    ctx.fill();
    ctx.strokeStyle = withAlpha(P.grassB, 0.75);
    ctx.lineWidth = 0.9;
    ctx.stroke();
    // Road.
    ctx.beginPath();
    const pts = map.track.pts;
    for (let i = 0; i < pts.length; i += 3) {
      const p = this.minimapPoint(pts[i].x, pts[i].y, r);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    const lastP = this.minimapPoint(pts[pts.length - 1].x, pts[pts.length - 1].y, r);
    ctx.lineTo(lastP.x, lastP.y);
    ctx.strokeStyle = 'rgba(60, 36, 12, 0.7)';
    ctx.lineWidth = 3.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = '#ffe8bd';
    ctx.lineWidth = 2.1;
    ctx.stroke();
    // Free pads.
    ctx.fillStyle = 'rgba(255, 222, 150, 0.9)';
    for (const pad of game.pads) {
      if (pad.tower) continue;
      const p = this.minimapPoint(pad.pos.x, pad.pos.y, r);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
    // Towers.
    for (const tower of game.towers) {
      const pos = game.towerPosition(tower);
      const p = this.minimapPoint(pos.x, pos.y, r);
      ctx.fillStyle = 'rgba(6, 10, 18, 0.85)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = TOWERS[tower.type].color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
    // Rift, core, caches, enemies.
    const rift = this.minimapPoint(map.path[0].x, map.path[0].y, r);
    ctx.fillStyle = '#c9a6ff';
    ctx.beginPath();
    ctx.arc(rift.x, rift.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    const core = this.minimapPoint(map.core.x, map.core.y, r);
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(core.x, core.y, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(core.x, core.y, 4.2, 0, Math.PI * 2);
    ctx.stroke();
    for (const c of game.caches) {
      const p = this.minimapPoint(c.x, c.y, r);
      ctx.fillStyle = '#8ff0ff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ff7364';
    ctx.strokeStyle = 'rgba(20, 6, 6, 0.85)';
    ctx.lineWidth = 0.8;
    for (const e of game.enemies) {
      if (e.dead) continue;
      const p = this.minimapPoint(e.pos.x, e.pos.y, r);
      const rad = e.type === 'boss' ? 2.8 : 1.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // Viewport.
    const tl = this.minimapPoint(unproject(this.cam, 0, 0).x, unproject(this.cam, 0, 0).y, r);
    const tr = this.minimapPoint(unproject(this.cam, this.width, 0).x, unproject(this.cam, this.width, 0).y, r);
    const br = this.minimapPoint(unproject(this.cam, this.width, this.height).x, unproject(this.cam, this.width, this.height).y, r);
    const bl = this.minimapPoint(unproject(this.cam, 0, this.height).x, unproject(this.cam, 0, this.height).y, r);
    ctx.beginPath();
    [tl, tr, br, bl].forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();
  }

  /** Arrow badges that point at the core and rift when they sit off screen. */
  private drawEdgeMarkers(): void {
    const ctx = this.ctx;
    const targets = [
      { at: this.game.map.core, label: 'Core', color: '#ffd166' },
      { at: this.game.map.path[0], label: 'Rift', color: '#c9a6ff' },
    ];
    const pad = 34;
    const cx = this.width / 2;
    const cy = this.height / 2;
    ctx.save();
    ctx.font = "700 10px 'Rubik', system-ui, sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of targets) {
      const p = project(this.cam, t.at.x, t.at.y, 0.4);
      if (p.x > pad && p.x < this.width - pad && p.y > pad && p.y < this.height - pad) continue;
      let dx = p.x - cx;
      let dy = p.y - cy;
      const kx = (this.width / 2 - pad) / Math.max(1, Math.abs(dx));
      const ky = (this.height / 2 - pad) / Math.max(1, Math.abs(dy));
      const k = Math.min(kx, ky);
      dx *= k;
      dy *= k;
      const x = clamp(cx + dx, pad, this.width - pad);
      const y = clamp(cy + dy, pad, this.height - pad);
      const angle = Math.atan2(dy, dx);
      const w = 64;
      const h = 21;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = 'rgba(5, 15, 16, 0.86)';
      ctx.strokeStyle = withAlpha(t.color, 0.5);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = t.color;
      ctx.fillText(t.label.toUpperCase(), 0, 0.5);
      // chevron just outside the pill, pointing off screen
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(w / 2 + 8, 0);
      ctx.lineTo(w / 2 + 2, -4.5);
      ctx.lineTo(w / 2 + 2, 4.5);
      ctx.closePath();
      ctx.fillStyle = t.color;
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /** Empty pads carry a soft gold ring and diamond so build spots read at a glance. */
  private drawPadHints(): void {
    const game = this.game;
    if (game.phase === 'won' || game.phase === 'lost') return;
    const ctx = this.ctx;
    const s = this.cam.scale;
    const building = game.buildType !== null;
    const afford = building && game.credits >= TOWERS[game.buildType!].cost;
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 3);
    for (const pad of game.pads) {
      if (pad.tower) continue;
      const p = project(this.cam, pad.pos.x, pad.pos.y);
      if (p.x < -30 || p.x > this.width + 30 || p.y < -24 || p.y > this.height + 24) continue;
      const isHover = game.hoverPad === pad.index;
      const rx = (building ? 0.82 : 0.64) * (TILE_W / 2) * s;
      const ry = rx * (TILE_H / TILE_W);
      const color = building ? (afford ? '#b6f58c' : '#ff9a7a') : '#ffdf9b';
      const alpha = building ? (isHover ? 1 : 0.62 + pulse * 0.24) : 0.34 + pulse * 0.22;
      ctx.save();
      ctx.strokeStyle = withAlpha(color, alpha);
      ctx.lineWidth = Math.max(1.1, (isHover ? 2.6 : 1.6) * s);
      if (!building) ctx.setLineDash([4 * s, 4 * s]);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (!building) {
        const r = Math.max(2.4, 3.4 * s);
        ctx.fillStyle = withAlpha('#ffe4ab', 0.5 + pulse * 0.35);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - r);
        ctx.lineTo(p.x + r * 1.5, p.y);
        ctx.lineTo(p.x, p.y + r);
        ctx.lineTo(p.x - r * 1.5, p.y);
        ctx.closePath();
        ctx.fill();
      } else if (afford && !isHover) {
        const r = Math.max(2.6, 3.6 * s);
        ctx.strokeStyle = withAlpha('#ecffd8', 0.9);
        ctx.lineWidth = Math.max(1.3, 2 * s);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x - r, p.y);
        ctx.lineTo(p.x + r, p.y);
        ctx.moveTo(p.x, p.y - r * 0.7);
        ctx.lineTo(p.x, p.y + r * 0.7);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** Small cream chevrons drift along the road toward the core and show the enemy route. */
  private drawRoadFlow(): void {
    const game = this.game;
    if (game.phase === 'won' || game.phase === 'lost') return;
    const track = game.map.track;
    const ctx = this.ctx;
    const s = this.cam.scale;
    const spacing = 3.3;
    const count = Math.floor(track.total / spacing);
    const drift = (this.t * 0.5) % spacing;
    const size = Math.max(3.6, 5.4 * s);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < count; i++) {
      const d = i * spacing + drift;
      if (d < 1.4 || d > track.total - 1.4) continue;
      const smp = sampleTrack(track, d);
      const p = project(this.cam, smp.x, smp.y);
      if (p.x < -16 || p.x > this.width + 16 || p.y < -16 || p.y > this.height + 16) continue;
      const q = project(this.cam, smp.x + Math.cos(smp.angle) * 0.25, smp.y + Math.sin(smp.angle) * 0.25);
      const ang = Math.atan2(q.y - p.y, q.x - p.x);
      const fade = Math.min(1, d / 2.4, (track.total - d) / 2.4) * 0.85;
      for (const pass of [
        { color: `rgba(58, 36, 12, ${0.34 * fade})`, width: size * 0.66 },
        { color: `rgba(255, 243, 214, ${0.72 * fade})`, width: size * 0.34 },
      ]) {
        ctx.strokeStyle = pass.color;
        ctx.lineWidth = pass.width;
        ctx.beginPath();
        ctx.moveTo(p.x - Math.cos(ang - 0.66) * size, p.y - Math.sin(ang - 0.66) * size);
        ctx.lineTo(p.x + Math.cos(ang) * size * 0.52, p.y + Math.sin(ang) * size * 0.52);
        ctx.lineTo(p.x - Math.cos(ang + 0.66) * size, p.y - Math.sin(ang + 0.66) * size);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawBuildOverlays(): void {
    const game = this.game;
    const ctx = this.ctx;
    if (game.buildType) {
      const hovered = game.pads[game.hoverPad];
      if (hovered) {
        const stats = TOWERS[game.buildType].stats;
        if (!hovered.tower) {
          drawPadRing(ctx, this.cam, hovered.pos, '#e6ffb8', 1);
          drawRangeIndicator(ctx, this.cam, hovered.pos, stats.range, '#a9f27c', true);
        } else {
          drawPadRing(ctx, this.cam, hovered.pos, '#ff7a6a', 1);
        }
      }
    } else if (game.selectedUid != null) {
      const tower = game.towers.find((t) => t.uid === game.selectedUid);
      if (tower) {
        const pos = game.towerPosition(tower);
        drawRangeIndicator(ctx, this.cam, pos, tower.stats.range, '#ffe3a3', false);
        drawPadRing(ctx, this.cam, pos, '#ffe3a3', 0.7);
      }
    }

    if (game.pulse.armed && this.pointerTile) {
      const t = this.pointerTile;
      drawRangeIndicator(ctx, this.cam, t, 2.7, '#8ff0ff', true);
      const p = project(this.cam, t.x, t.y);
      ctx.strokeStyle = 'rgba(190, 250, 255, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
      ctx.moveTo(p.x - 15, p.y);
      ctx.lineTo(p.x - 6, p.y);
      ctx.moveTo(p.x + 6, p.y);
      ctx.lineTo(p.x + 15, p.y);
      ctx.stroke();
    }

    if (game.invalidFlash) {
      drawInvalid(ctx, this.cam, game.invalidFlash.x, game.invalidFlash.y, game.invalidFlash.ttl);
    }
    if (this.pointer && !game.pulse.armed && game.buildType) {
      // subtle aim reticle
      const p = this.pointer;
      ctx.strokeStyle = 'rgba(230, 255, 190, 0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private drawStreamGlints(): void {
    const ctx = this.ctx;
    const map = this.game.map;
    const tracks = streamTracks(map);
    if (!tracks.length) return;
    for (const spark of this.streamSparks) {
      const track = tracks[spark.stream];
      const stream = map.streams[spark.stream];
      if (!track || !stream) continue;
      const d = ((spark.base + this.t * spark.speed * 0.08) % 1) * track.total;
      const s = sampleTrack(track, d);
      const alpha = 0.15 + 0.25 * Math.abs(Math.sin(this.t * 2 + spark.base * 12));
      const color = stream.kind === 'lava' ? '#ffe08a' : '#ffffff';
      ctx.strokeStyle = withAlpha(color, alpha);
      ctx.lineWidth = 1;
      ctx.beginPath();
      const a = project(this.cam, s.x + s.nx * spark.lateral, s.y + s.ny * spark.lateral);
      const b = project(this.cam, s.x + s.nx * (spark.lateral + 0.05) + Math.cos(s.angle) * 0.1, s.y + s.ny * (spark.lateral + 0.05) + Math.sin(s.angle) * 0.1);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  private drainFx(): void {
    if (this.game.fx.length === 0) return;
    const events = this.game.fx;
    this.game.fx = [];
    for (const ev of events) {
      switch (ev.kind) {
        case 'impact': {
          const colors: Record<string, string> = {
            arrow: '#e6d4a8',
            cannon: '#ffb05e',
            ice: '#b6ecff',
            lightning: '#d8bcff',
          };
          const count = ev.attack === 'cannon' ? 14 : 8;
          for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const speed = ev.attack === 'cannon' ? 2.4 : 1.4;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              z: ev.z,
              vx: Math.cos(a) * speed * (0.4 + Math.random()),
              vy: Math.sin(a) * speed * (0.4 + Math.random()),
              vz: 30 + Math.random() * 70,
              life: 0.5 + Math.random() * 0.4,
              maxLife: 0.9,
              size: 1.4 + Math.random() * 2.4,
              color: colors[ev.attack] ?? '#ffffff',
              gravity: 190,
              kind: ev.attack === 'cannon' ? 'smoke' : 'spark',
            });
          }
          break;
        }
        case 'death': {
          const def = { grunt: '#8fbe55', sprinter: '#9b7fe0', bulwark: '#8a8174', shieldbearer: '#9fc2d8', boss: '#c98bff' }[ev.enemy];
          const count = ev.enemy === 'boss' ? 60 : 16;
          for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const speed = ev.enemy === 'boss' ? 3.8 : 1.6;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              z: ev.enemy === 'boss' ? 60 : 18,
              vx: Math.cos(a) * speed * (0.4 + Math.random()),
              vy: Math.sin(a) * speed * (0.4 + Math.random()),
              vz: 50 + Math.random() * 110,
              life: 0.7 + Math.random() * 0.9,
              maxLife: 1.6,
              size: 1.8 + Math.random() * 3,
              color: i % 3 === 0 ? '#ffffff' : def,
              gravity: 170,
              kind: 'spark',
            });
          }
          this.particles.push({
            x: ev.x,
            y: ev.y,
            z: 12,
            vx: 0,
            vy: 0,
            vz: 46,
            life: 1.2,
            maxLife: 1.2,
            size: ev.enemy === 'boss' ? 14 : 4,
            color: def,
            gravity: -12,
            kind: 'wisp',
          });
          break;
        }
        case 'mark':
          this.spawnBurst(ev.x, ev.y, 16, 6, '#ffe08a', 45, 0.7);
          break;
        case 'resonance':
          this.spawnBurst(ev.x, ev.y, 24, 9, '#ffd166', 60, 0.9);
          break;
        case 'summon':
          for (let i = 0; i < 18; i++) {
            this.particles.push({
              x: ev.x + (Math.random() - 0.5) * 1.4,
              y: ev.y + (Math.random() - 0.5) * 1.4,
              z: 0,
              vx: 0,
              vy: 0,
              vz: 70 + Math.random() * 70,
              life: 0.8 + Math.random() * 0.5,
              maxLife: 1.3,
              size: 2 + Math.random() * 2,
              color: '#cf9bff',
              gravity: 10,
              kind: 'wisp',
            });
          }
          break;
        case 'shieldBreak':
          for (let i = 0; i < 22; i++) {
            const a = Math.random() * Math.PI * 2;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              z: 60,
              vx: Math.cos(a) * (1 + Math.random() * 2),
              vy: Math.sin(a) * (1 + Math.random() * 2),
              vz: 30 + Math.random() * 80,
              life: 0.6 + Math.random() * 0.6,
              maxLife: 1.2,
              size: 1.6 + Math.random() * 2.4,
              color: '#bfeaff',
              gravity: 200,
              kind: 'spark',
            });
          }
          break;
        case 'shieldRestore':
          this.spawnBurst(ev.x, ev.y, 60, 18, '#a9e6ff', 30, 1);
          break;
        case 'upgrade':
          for (let i = 0; i < 16; i++) {
            this.particles.push({
              x: ev.x + (Math.random() - 0.5) * 0.6,
              y: ev.y + (Math.random() - 0.5) * 0.6,
              z: 20 + Math.random() * 70,
              vx: (Math.random() - 0.5) * 0.6,
              vy: (Math.random() - 0.5) * 0.6,
              vz: 50 + Math.random() * 50,
              life: 0.6 + Math.random() * 0.4,
              maxLife: 1,
              size: 1.6 + Math.random() * 2,
              color: '#ffe3a3',
              gravity: -20,
              kind: 'wisp',
            });
          }
          break;
        case 'bossPhase':
          for (let i = 0; i < 30; i++) {
            const a = (i / 30) * Math.PI * 2;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              z: 50,
              vx: Math.cos(a) * 3,
              vy: Math.sin(a) * 3,
              vz: 10,
              life: 1,
              maxLife: 1,
              size: 2,
              color: ev.phase === 3 ? '#ff9a6a' : '#9fdcff',
              gravity: 0,
              kind: 'spark',
            });
          }
          break;
        case 'coreHit':
          for (let i = 0; i < 20; i++) {
            const a = Math.random() * Math.PI * 2;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              z: 40,
              vx: Math.cos(a) * 2,
              vy: Math.sin(a) * 2,
              vz: 40 + Math.random() * 60,
              life: 0.7,
              maxLife: 0.7,
              size: 2 + Math.random() * 2,
              color: '#ff7566',
              gravity: 100,
              kind: 'spark',
            });
          }
          break;
        case 'pulse':
          for (let i = 0; i < 44; i++) {
            const a = Math.random() * Math.PI * 2;
            const r = ev.radius * Math.random();
            this.particles.push({
              x: ev.x + Math.cos(a) * r,
              y: ev.y + Math.sin(a) * r,
              z: 0,
              vx: 0,
              vy: 0,
              vz: 40 + Math.random() * 80,
              life: 0.9 + Math.random() * 0.7,
              maxLife: 1.6,
              size: 1.4 + Math.random() * 2.4,
              color: '#b6f6ff',
              gravity: -10,
              kind: 'wisp',
            });
          }
          break;
      }
    }
    if (this.particles.length > 520) this.particles.splice(0, this.particles.length - 520);
  }

  private spawnBurst(x: number, y: number, z: number, count: number, color: string, vz = 40, life = 0.8): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(a) * (0.4 + Math.random() * 1.6),
        vy: Math.sin(a) * (0.4 + Math.random() * 1.6),
        vz: vz * (0.4 + Math.random()),
        life: life * (0.5 + Math.random() * 0.7),
        maxLife: life,
        size: 1.4 + Math.random() * 2.2,
        color,
        gravity: 80,
        kind: 'spark',
      });
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vz -= p.gravity * dt;
      if (p.z < 0) {
        p.z = 0;
        p.vz *= -0.35;
        p.vx *= 0.8;
        p.vy *= 0.8;
      }
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  private drawParticles(): void {
    const ctx = this.ctx;
    for (const p of this.particles) {
      const s = project(this.cam, p.x, p.y, p.z);
      const fade = Math.max(0, Math.min(1, p.life / p.maxLife));
      const size = p.size * this.cam.scale * (p.kind === 'smoke' ? 1.8 + (1 - fade) * 2 : 1);
      ctx.globalAlpha = fade * (p.kind === 'wisp' ? 0.85 : 0.9);
      if (p.kind === 'wisp') {
        const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, size * 3);
        g.addColorStop(0, p.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(s.x, s.y, size * 3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawAmbient(dt: number): void {
    const ctx = this.ctx;
    const kind = this.game.map.ambient;
    const w = this.width;
    const h = this.height;
    for (const p of this.ambient) {
      p.phase += dt * 0.8;
      if (kind === 'snow') {
        p.y += (14 + p.size * 4) * dt;
        p.x += Math.sin(p.phase * 0.8) * 12 * dt;
        if (p.y > h + 6) {
          p.y = -6;
          p.x = Math.random() * w;
        }
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'ember') {
        p.y -= (10 + p.size * 3) * dt;
        p.x += Math.sin(p.phase + p.y * 0.01) * 10 * dt;
        if (p.y < -6) {
          p.y = h + 6;
          p.x = Math.random() * w;
        }
        const alpha = 0.35 + Math.abs(Math.sin(p.phase * 2)) * 0.4;
        ctx.fillStyle = `rgba(255, 154, 74, ${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'leaves') {
        p.y += (9 + p.size * 3) * dt;
        p.x += Math.sin(p.phase) * 18 * dt;
        p.rot += dt * 1.3;
        if (p.y > h + 8) {
          p.y = -8;
          p.x = Math.random() * w;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = 'rgba(226, 138, 60, 0.55)';
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 1.6, p.size * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        p.y -= (4 + p.size) * dt;
        p.x += Math.sin(p.phase) * 8 * dt;
        if (p.y < -6) {
          p.y = h + 6;
          p.x = Math.random() * w;
        }
        ctx.fillStyle = 'rgba(210, 255, 172, 0.3)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawVignette(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const g = ctx.createRadialGradient(w / 2, h * 0.48, Math.min(w, h) * 0.35, w / 2, h * 0.5, Math.max(w, h) * 0.78);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(2, 6, 14, 0.46)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (this.game.coreFlash > 0.01) {
      const flash = this.game.coreFlash;
      const fg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.7);
      fg.addColorStop(0, 'rgba(255, 80, 60, 0)');
      fg.addColorStop(1, `rgba(255, 60, 45, ${0.28 * flash})`);
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, w, h);
    }
    if (this.game.pulse.armed) {
      ctx.strokeStyle = rgba('#9ff5ff', 0.25 + Math.sin(this.t * 4) * 0.1);
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, w - 4, h - 4);
    }
  }
}

export function towerPreviewRange(type: TowerId): number {
  return TOWERS[type].stats.range * 2;
}
