// Canvas compositor for the battlefield: terrain cache, depth-sorted actors, effects.

import { TOWERS, type TowerId } from '../config';
import { TILE_H, TILE_W, clamp, project, sampleTrack, unproject, fitCamera, rng, type Camera, type Vec } from '../geom';
import type { Game } from '../sim';
import { drawDecor } from './decor';
import { paintBackground, paintIsland, streamTracks } from './terrain';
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
    const topHud = this.height < 620 ? 70 : 84;
    const bottomHud = this.height < 620 ? 124 : 152;
    const availH = Math.max(180, this.height - topHud - bottomHud);
    this.fitScale = Math.min(availW / (w + 40), availH / (h + 80));
    // Frame the play area, not the decorative shoreline. A portrait screen is
    // twice as tall as it is wide, so this trades a slice of width for a
    // battlefield you can actually read.
    const byHeight = availH / (fh + 46);
    const byWidth = availW / (fw * 0.72);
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
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    paintBackground(ctx, this.game.map, this.width, this.height);
    paintIsland(ctx, this.game.map, this.cam, 0);
    this.staticDirty = false;
  }

  private resetAmbient(): void {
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
    this.t += dt;
    const ctx = this.ctx;
    const game = this.game;
    const shake = game.shake;
    this.cam.shakeX = shake > 0.01 ? (Math.random() - 0.5) * 16 * shake : 0;
    this.cam.shakeY = shake > 0.01 ? (Math.random() - 0.5) * 10 * shake : 0;

    if (!this.staticLayer || this.staticDirty) this.rebuildStatic();
    ctx.fillStyle = game.map.palette.skyTop;
    ctx.fillRect(0, 0, this.width, this.height);
    if (this.staticLayer) {
      ctx.drawImage(this.staticLayer, this.cam.shakeX, this.cam.shakeY, this.width, this.height);
    }

    this.drainFx();
    this.updateParticles(dt);
    this.drawStreamGlints();

    // Ground-level overlays.
    for (const f of game.fields) drawField(ctx, this.cam, f, this.t);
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
    this.drawAmbient(dt);
    this.drawVignette();
    this.drawEdgeMarkers();
  }

  /** Arrow badges that point at the core and rift when they sit off screen. */
  private drawEdgeMarkers(): void {
    const ctx = this.ctx;
    const targets = [
      { at: this.game.map.core, label: 'Core', color: '#ffd166' },
      { at: this.game.map.path[0], label: 'Rift', color: '#c9a6ff' },
    ];
    const pad = 30;
    const cx = this.width / 2;
    const cy = this.height / 2;
    ctx.save();
    ctx.font = "600 8px 'Rubik', system-ui, sans-serif";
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
      const w = 52;
      const h = 17;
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

  private drawBuildOverlays(): void {
    const game = this.game;
    const ctx = this.ctx;
    if (game.buildType) {
      for (const pad of game.pads) {
        if (!pad.tower) {
          const afford = game.credits >= TOWERS[game.buildType].cost;
          drawPadRing(ctx, this.cam, pad.pos, afford ? '#9fe37a' : '#ff9a72', 0.5);
        }
      }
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
    g.addColorStop(1, 'rgba(2, 6, 7, 0.55)');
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
