// Enemies, projectiles and combat effects.

import { ENEMIES, type MapDef } from '../config';
import { project, sampleTrack, TILE_H, TILE_W, type Camera, type Vec } from '../geom';
import type { Beam, Blast, Enemy, Floater, Projectile, PulseField } from '../sim';
import { mixHex, rgba, shade, withAlpha } from './paint';

type Pal = Record<string, string>;

function shadow(ctx: CanvasRenderingContext2D, rx: number, ry: number, alpha = 0.3): void {
  const g = ctx.createRadialGradient(0, 2, 1, 0, 2, rx);
  g.addColorStop(0, `rgba(5, 9, 7, ${alpha})`);
  g.addColorStop(0.7, `rgba(5, 9, 7, ${alpha * 0.4})`);
  g.addColorStop(1, 'rgba(5, 9, 7, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 2, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function faceAngle(map: MapDef, e: Enemy): number {
  return sampleTrack(map.track, Math.max(0, e.dist)).angle;
}

function healthBar(ctx: CanvasRenderingContext2D, e: Enemy, now: number, top: number, scale = 1): void {
  const boss = e.type === 'boss';
  if (!boss && !(e.hp < e.maxHp || now < e.hpShowUntil)) return;
  const w = (boss ? 54 : 32) * scale;
  const h = (boss ? 5.4 : 4.2) * scale;
  const y = top;
  ctx.fillStyle = 'rgba(6, 10, 14, 0.86)';
  ctx.beginPath();
  ctx.roundRect(-w / 2 - 1.2, y - 1.2, w + 2.4, h + 2.4, h + 1);
  ctx.fill();
  const ratio = Math.max(0, e.hp / e.maxHp);
  const color = ratio > 0.55 ? '#7ddc63' : ratio > 0.28 ? '#ffd166' : '#ff6b5a';
  const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, shade(color, -0.2));
  g.addColorStop(1, mixHex(color, '#ffffff', 0.2));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(-w / 2, y, w * ratio, h, h);
  ctx.fill();
  if (boss && e.shieldMax > 0) {
    ctx.fillStyle = 'rgba(140, 220, 255, 0.85)';
    const sr = Math.max(0, e.shield / e.shieldMax);
    ctx.beginPath();
    ctx.roundRect(-w / 2, y - h - 2, w * sr, h * 0.7, h);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.roundRect(-w / 2, y, w, h, h);
  ctx.stroke();
}

function chillOverlay(ctx: CanvasRenderingContext2D, now: number, e: Enemy, h: number): void {
  if (now >= e.slowUntil) return;
  const a = 0.16 + Math.min(0.16, (e.slowUntil - now) * 0.06);
  ctx.fillStyle = `rgba(158, 226, 255, ${a})`;
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.45, 10, h * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(220, 247, 255, 0.75)';
  for (let i = 0; i < 3; i++) {
    const x = -7 + i * 7;
    ctx.beginPath();
    ctx.moveTo(x, -h - 2);
    ctx.lineTo(x + 2, -h - 6);
    ctx.lineTo(x + 4, -h - 2);
    ctx.closePath();
    ctx.fill();
  }
}

function statusMarkers(ctx: CanvasRenderingContext2D, now: number, e: Enemy, h: number): void {
  if (now < e.markUntil) {
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.9)';
    ctx.lineWidth = 1;
    const y = -h - 16;
    const s = 6;
    ctx.beginPath();
    ctx.moveTo(-s, y - s);
    ctx.lineTo(-s, y);
    ctx.lineTo(0, y);
    ctx.moveTo(s, y - s);
    ctx.lineTo(s, y);
    ctx.lineTo(0, y);
    ctx.moveTo(-s, y + s);
    ctx.lineTo(-s, y);
    ctx.moveTo(s, y + s);
    ctx.lineTo(s, y);
    ctx.stroke();
  }
  if (e.resonanceFlash > 0) {
    ctx.strokeStyle = `rgba(255, 236, 176, ${e.resonanceFlash * 1.4})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, -h * 0.5, 14 + (1 - e.resonanceFlash) * 10, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function hitFlash(ctx: CanvasRenderingContext2D, e: Enemy, h: number): void {
  if (e.hitFlash <= 0) return;
  ctx.fillStyle = `rgba(255,255,255,${Math.min(0.5, e.hitFlash * 0.45)})`;
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.45, 12, h * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
}

// ---------------------------------------------------------------- enemies

function drawGrunt(ctx: CanvasRenderingContext2D, P: Pal, e: Enemy, now: number): void {
  const bob = Math.sin(e.anim * 2) * 1.2;
  const swing = Math.sin(e.anim * 2);
  shadow(ctx, 18, 7);
  // legs
  ctx.fillStyle = '#4f7a31';
  ctx.beginPath();
  ctx.roundRect(-6, -12, 4.6, 12, 2);
  ctx.roundRect(1.4, -12, 4.6, 12, 2);
  ctx.fill();
  ctx.fillStyle = '#3c5c24';
  ctx.beginPath();
  ctx.ellipse(-3.4, -1, 3.6, 2.2, 0, 0, Math.PI * 2);
  ctx.ellipse(3.6, -1, 3.6, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  // torso
  const g = ctx.createLinearGradient(-8, -30, 8, -12);
  g.addColorStop(0, '#8cbb59');
  g.addColorStop(1, '#587c34');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-8, -12 + bob);
  ctx.quadraticCurveTo(-10, -26 + bob, -5, -29 + bob);
  ctx.lineTo(5, -29 + bob);
  ctx.quadraticCurveTo(10, -26 + bob, 8, -12 + bob);
  ctx.closePath();
  ctx.fill();
  // harness
  ctx.strokeStyle = '#8a6236';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-7, -26 + bob);
  ctx.lineTo(7, -14 + bob);
  ctx.stroke();
  ctx.fillStyle = '#6b4c2c';
  ctx.fillRect(-8, -18 + bob, 16, 3);
  // arm + club
  ctx.save();
  ctx.translate(7, -22 + bob);
  ctx.rotate(swing * 0.3);
  ctx.strokeStyle = '#5d8a3b';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(6, 7);
  ctx.stroke();
  ctx.strokeStyle = '#6e4b28';
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  ctx.moveTo(6, 7);
  ctx.lineTo(12, 14);
  ctx.stroke();
  ctx.fillStyle = '#7c5230';
  ctx.beginPath();
  ctx.arc(13.5, 15.5, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // other arm
  ctx.strokeStyle = '#5d8a3b';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-7, -24 + bob);
  ctx.lineTo(-10, -16 + bob);
  ctx.stroke();
  // head
  ctx.save();
  ctx.translate(0, -33 + bob);
  ctx.fillStyle = '#94c45e';
  ctx.beginPath();
  ctx.ellipse(0, 0, 7.2, 6.4, 0, 0, Math.PI * 2);
  ctx.fill();
  // ears
  ctx.beginPath();
  ctx.moveTo(-6, -2);
  ctx.lineTo(-14, -6);
  ctx.lineTo(-6.5, 2.5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(6, -2);
  ctx.lineTo(14, -6);
  ctx.lineTo(6.5, 2.5);
  ctx.closePath();
  ctx.fill();
  // eyes
  ctx.fillStyle = '#ffe066';
  ctx.beginPath();
  ctx.ellipse(-2.6, -1, 1.5, 1.1, 0, 0, Math.PI * 2);
  ctx.ellipse(2.6, -1, 1.5, 1.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(-2.4, -1, 0.6, 0, Math.PI * 2);
  ctx.arc(2.8, -1, 0.6, 0, Math.PI * 2);
  ctx.fill();
  // tusks
  ctx.fillStyle = '#f0e7cf';
  ctx.beginPath();
  ctx.moveTo(-3.4, 3.4);
  ctx.lineTo(-2.4, 6);
  ctx.lineTo(-1.2, 3.6);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(3.4, 3.4);
  ctx.lineTo(2.4, 6);
  ctx.lineTo(1.2, 3.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  chillOverlay(ctx, now, e, 36);
  hitFlash(ctx, e, 36);
}

function drawSprinter(ctx: CanvasRenderingContext2D, P: Pal, e: Enemy, now: number): void {
  const bob = Math.sin(e.anim * 1.4) * 1.6;
  // smoke trail
  for (let i = 0; i < 4; i++) {
    const t = (now * 2 + i * 0.25) % 1;
    ctx.fillStyle = `rgba(116, 86, 180, ${0.18 * (1 - t)})`;
    ctx.beginPath();
    ctx.ellipse(-10 - i * 6 - t * 6, -10 - i * 2.5 - bob, 5 + t * 5, 3 + t * 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  shadow(ctx, 15, 5.5, 0.26);
  // legs
  ctx.strokeStyle = '#4c3678';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-2, -14);
  ctx.lineTo(-6, -6);
  ctx.lineTo(-10, -2);
  ctx.moveTo(2, -14);
  ctx.lineTo(7, -7);
  ctx.lineTo(9, -2);
  ctx.stroke();
  // torso
  ctx.save();
  ctx.rotate(-0.08);
  const g = ctx.createLinearGradient(-8, -36, 8, -12);
  g.addColorStop(0, '#a98ce8');
  g.addColorStop(1, '#553a94');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-7, -13 + bob);
  ctx.quadraticCurveTo(-9, -27 + bob, 0, -34 + bob);
  ctx.quadraticCurveTo(8, -27 + bob, 7, -13 + bob);
  ctx.closePath();
  ctx.fill();
  // head
  ctx.fillStyle = '#8d6fd0';
  ctx.beginPath();
  ctx.ellipse(0, -36 + bob, 6.4, 6.8, 0.1, 0, Math.PI * 2);
  ctx.fill();
  // horns
  ctx.fillStyle = '#d9c9ff';
  ctx.beginPath();
  ctx.moveTo(-4, -41 + bob);
  ctx.lineTo(-8, -48 + bob);
  ctx.lineTo(-1.5, -42 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4, -41 + bob);
  ctx.lineTo(8, -48 + bob);
  ctx.lineTo(1.5, -42 + bob);
  ctx.closePath();
  ctx.fill();
  // eyes
  ctx.fillStyle = '#ebe0ff';
  ctx.beginPath();
  ctx.ellipse(-2.4, -36 + bob, 1.5, 1, 0, 0, Math.PI * 2);
  ctx.ellipse(2.4, -36 + bob, 1.5, 1, 0, 0, Math.PI * 2);
  ctx.fill();
  // arms/claws
  ctx.strokeStyle = '#6d4eae';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-6, -27 + bob);
  ctx.lineTo(-11, -20 + bob);
  ctx.moveTo(6, -27 + bob);
  ctx.lineTo(11, -21 + bob);
  ctx.stroke();
  ctx.strokeStyle = '#e8dbff';
  ctx.lineWidth = 1;
  for (const [x, y] of [
    [-12, -20],
    [12, -21],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 2, y + 4);
    ctx.moveTo(x, y);
    ctx.lineTo(x + 1, y + 4.5);
    ctx.stroke();
  }
  ctx.restore();
  chillOverlay(ctx, now, e, 40);
  hitFlash(ctx, e, 40);
}

function drawBulwark(ctx: CanvasRenderingContext2D, P: Pal, e: Enemy, now: number): void {
  const stomp = Math.abs(Math.sin(e.anim * 1.3)) * 2;
  shadow(ctx, 30, 12, 0.36);
  // legs
  ctx.fillStyle = '#5b554b';
  ctx.beginPath();
  ctx.roundRect(-16, -18, 11, 18, 4);
  ctx.roundRect(5, -18, 11, 18, 4);
  ctx.fill();
  ctx.fillStyle = '#403b34';
  ctx.beginPath();
  ctx.roundRect(-18, -4, 15, 5, 2);
  ctx.roundRect(3, -4, 15, 5, 2);
  ctx.fill();
  // arms
  ctx.fillStyle = '#6a6357';
  ctx.beginPath();
  ctx.roundRect(-30, -48 + stomp, 14, 28, 6);
  ctx.roundRect(16, -48 + stomp, 14, 28, 6);
  ctx.fill();
  ctx.fillStyle = '#857d6f';
  ctx.beginPath();
  ctx.arc(-23, -20 + stomp, 9, 0, Math.PI * 2);
  ctx.arc(23, -20 + stomp, 9, 0, Math.PI * 2);
  ctx.fill();
  // torso
  const g = ctx.createLinearGradient(-22, -60, 22, -20);
  g.addColorStop(0, '#8b8275');
  g.addColorStop(0.5, '#6b6458');
  g.addColorStop(1, '#4c463e');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-20, -22);
  ctx.quadraticCurveTo(-26, -48, -15, -58 + stomp);
  ctx.quadraticCurveTo(0, -64 + stomp, 15, -58 + stomp);
  ctx.quadraticCurveTo(26, -48, 20, -22);
  ctx.closePath();
  ctx.fill();
  // stone plates
  ctx.strokeStyle = 'rgba(30,28,24,0.5)';
  ctx.lineWidth = 1.4;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 10, -56 + stomp);
    ctx.lineTo(i * 8, -26);
    ctx.stroke();
  }
  // glowing cracks
  ctx.strokeStyle = `rgba(255, 150, 60, ${0.6 + Math.sin(now * 2) * 0.12})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-12, -50 + stomp);
  ctx.lineTo(-6, -42);
  ctx.lineTo(-9, -34);
  ctx.lineTo(-3, -28);
  ctx.moveTo(9, -54 + stomp);
  ctx.lineTo(12, -44);
  ctx.lineTo(8, -38);
  ctx.stroke();
  // head
  ctx.fillStyle = '#7d7568';
  ctx.beginPath();
  ctx.roundRect(-8, -68 + stomp, 16, 12, 4);
  ctx.fill();
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.roundRect(-5, -64 + stomp, 4, 2.2, 1);
  ctx.roundRect(1, -64 + stomp, 4, 2.2, 1);
  ctx.fill();
  chillOverlay(ctx, now, e, 60);
  hitFlash(ctx, e, 60);
}

function drawShieldbearer(ctx: CanvasRenderingContext2D, P: Pal, e: Enemy, now: number): void {
  const bob = Math.sin(e.anim * 1.8) * 0.8;
  // ward bubble
  const pulse = 0.5 + Math.sin(now * 2.4 + e.id) * 0.5;
  ctx.save();
  ctx.strokeStyle = `rgba(150, 219, 255, ${0.22 + pulse * 0.12 + e.auraFlash * 0.4})`;
  ctx.fillStyle = `rgba(120, 200, 255, ${0.045 + e.auraFlash * 0.07})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, -2, 34, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -14, 27, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  shadow(ctx, 18, 7);
  // legs
  ctx.fillStyle = '#5b6f80';
  ctx.beginPath();
  ctx.roundRect(-6, -12, 4.6, 12, 2);
  ctx.roundRect(1.4, -12, 4.6, 12, 2);
  ctx.fill();
  ctx.fillStyle = '#3f4f5c';
  ctx.beginPath();
  ctx.roundRect(-7, -3, 6, 3.4, 1.6);
  ctx.roundRect(1, -3, 6, 3.4, 1.6);
  ctx.fill();
  // torso armor
  const g = ctx.createLinearGradient(-9, -32, 9, -12);
  g.addColorStop(0, '#a9c1d2');
  g.addColorStop(0.5, '#7794a9');
  g.addColorStop(1, '#4e687a');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-8, -12 + bob);
  ctx.quadraticCurveTo(-10, -27 + bob, -5, -31 + bob);
  ctx.lineTo(5, -31 + bob);
  ctx.quadraticCurveTo(10, -27 + bob, 8, -12 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#c3a35f';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-8, -18 + bob);
  ctx.lineTo(8, -18 + bob);
  ctx.stroke();
  // head / helm
  ctx.fillStyle = '#8ba7b8';
  ctx.beginPath();
  ctx.roundRect(-6, -42 + bob, 12, 11, 3.4);
  ctx.fill();
  ctx.fillStyle = '#39505e';
  ctx.fillRect(-4, -38 + bob, 8, 2.4);
  ctx.fillStyle = '#d6e7f0';
  ctx.beginPath();
  ctx.moveTo(0, -45 + bob);
  ctx.quadraticCurveTo(-2, -52 + bob, -7, -50 + bob);
  ctx.quadraticCurveTo(-3, -50 + bob, 0, -45 + bob);
  ctx.fill();
  // sword arm
  ctx.strokeStyle = '#7e98a8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-7, -26 + bob);
  ctx.lineTo(-13, -17 + bob);
  ctx.stroke();
  ctx.strokeStyle = '#d7e3ea';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-13, -17 + bob);
  ctx.lineTo(-19, -28 + bob);
  ctx.stroke();
  ctx.strokeStyle = '#c3a35f';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-17, -15 + bob);
  ctx.lineTo(-11, -19 + bob);
  ctx.stroke();
  // shield
  ctx.save();
  ctx.translate(7, -24 + bob);
  ctx.rotate(-0.14);
  const sg = ctx.createLinearGradient(-8, -14, 8, 14);
  sg.addColorStop(0, '#b9d2e2');
  sg.addColorStop(0.5, '#7e9db2');
  sg.addColorStop(1, '#4a6476');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.moveTo(-7, -15);
  ctx.lineTo(7, -13);
  ctx.quadraticCurveTo(10, 2, 0, 16);
  ctx.quadraticCurveTo(-10, 2, -7, -15);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d3e5ef';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = withAlpha('#e8c47a', 0.9);
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(4, -2);
  ctx.lineTo(0, 7);
  ctx.lineTo(-4, -2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  chillOverlay(ctx, now, e, 42);
  hitFlash(ctx, e, 42);
}

function drawBoss(ctx: CanvasRenderingContext2D, P: Pal, e: Enemy, now: number): void {
  const bob = Math.sin(e.anim) * 3;
  const phaseColor = e.phase === 3 ? '#ff7a4d' : e.phase === 2 ? '#7fd9ff' : '#c98bff';
  // tendrils
  ctx.strokeStyle = withAlpha('#1d1226', 0.85);
  ctx.lineWidth = 4;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 14, -22);
    ctx.bezierCurveTo(i * 26, -6, i * 30 + 12, 2, i * 20 + Math.sin(now + i) * 8, 10);
    ctx.stroke();
  }
  shadow(ctx, 42, 16, 0.45);

  // cape
  ctx.fillStyle = withAlpha('#241a33', 0.95);
  ctx.beginPath();
  ctx.moveTo(-18, -92 + bob);
  ctx.quadraticCurveTo(-42, -60, -30 + Math.sin(now) * 4, -8);
  ctx.lineTo(0, -20);
  ctx.lineTo(30 + Math.sin(now + 1) * 4, -8);
  ctx.quadraticCurveTo(42, -60, 18, -92 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = withAlpha(phaseColor, 0.25);
  ctx.lineWidth = 1;
  ctx.stroke();

  // Legs/feet
  ctx.fillStyle = '#3c2c4a';
  ctx.beginPath();
  ctx.roundRect(-16, -24 + bob, 10, 22, 4);
  ctx.roundRect(6, -24 + bob, 10, 22, 4);
  ctx.fill();

  // torso
  const g = ctx.createLinearGradient(-30, -100, 30, -20);
  g.addColorStop(0, '#5b4568');
  g.addColorStop(0.45, '#3c2d4b');
  g.addColorStop(1, '#241a2e');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-22, -24 + bob);
  ctx.quadraticCurveTo(-32, -66, -18, -92 + bob);
  ctx.quadraticCurveTo(0, -104 + bob, 18, -92 + bob);
  ctx.quadraticCurveTo(32, -66, 22, -24 + bob);
  ctx.closePath();
  ctx.fill();
  // armor trim
  ctx.strokeStyle = withAlpha(phaseColor, 0.6);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-20, -42 + bob);
  ctx.quadraticCurveTo(0, -36 + bob, 20, -42 + bob);
  ctx.stroke();

  // chest core
  const coreY = -66 + bob;
  const glow = ctx.createRadialGradient(0, coreY, 2, 0, coreY, 28);
  glow.addColorStop(0, withAlpha(phaseColor, 0.8));
  glow.addColorStop(1, withAlpha(phaseColor, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, coreY, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = withAlpha('#f5ecff', 0.95);
  ctx.beginPath();
  ctx.moveTo(0, coreY - 10);
  ctx.lineTo(6, coreY);
  ctx.lineTo(0, coreY + 10);
  ctx.lineTo(-6, coreY);
  ctx.closePath();
  ctx.fill();

  // shoulder plates
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#4b3a5b';
    ctx.beginPath();
    ctx.moveTo(s * 18, -88 + bob);
    ctx.quadraticCurveTo(s * 38, -92 + bob, s * 34, -72 + bob);
    ctx.quadraticCurveTo(s * 26, -74 + bob, s * 18, -78 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = withAlpha(phaseColor, 0.35);
    ctx.stroke();
    ctx.fillStyle = '#2a2035';
    ctx.beginPath();
    ctx.moveTo(s * 30, -92 + bob);
    ctx.lineTo(s * 36, -106 + bob);
    ctx.lineTo(s * 38, -90 + bob);
    ctx.closePath();
    ctx.fill();
  }

  // arms
  ctx.strokeStyle = '#3c2d4b';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-24, -82 + bob);
  ctx.quadraticCurveTo(-42, -64, -36, -44 + bob);
  ctx.moveTo(24, -82 + bob);
  ctx.quadraticCurveTo(42, -64, 36, -44 + bob);
  ctx.stroke();
  ctx.fillStyle = '#241a2e';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * 36, -42 + bob, 6, 0, Math.PI * 2);
    ctx.fill();
    for (let k = -1; k <= 1; k++) {
      ctx.strokeStyle = '#6d547e';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(s * 36 + k * 3, -40 + bob);
      ctx.lineTo(s * 36 + k * 4, -30 + bob);
      ctx.stroke();
    }
  }

  // helm
  const hy = -106 + bob;
  ctx.fillStyle = '#392944';
  ctx.beginPath();
  ctx.roundRect(-14, hy - 6, 28, 22, 7);
  ctx.fill();
  ctx.strokeStyle = withAlpha(phaseColor, 0.5);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // crown/horns
  ctx.fillStyle = '#4c3859';
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 9 - 3, hy - 4);
    ctx.lineTo(i * 10, hy - 24 - Math.abs(i) * 2);
    ctx.lineTo(i * 9 + 3, hy - 4);
    ctx.closePath();
    ctx.fill();
  }
  // eyes
  ctx.fillStyle = phaseColor;
  ctx.beginPath();
  ctx.ellipse(-5, hy + 5, 3, 1.8, 0, 0, Math.PI * 2);
  ctx.ellipse(5, hy + 5, 3, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // orbiting rift shards
  for (let i = 0; i < 4; i++) {
    const a = now * 1.1 + (i / 4) * Math.PI * 2;
    const x = Math.cos(a) * 34;
    const y = -60 + Math.sin(a) * 16 + bob;
    ctx.fillStyle = withAlpha(phaseColor, 0.8);
    ctx.beginPath();
    ctx.moveTo(x, y - 5);
    ctx.lineTo(x + 3, y);
    ctx.lineTo(x, y + 5);
    ctx.lineTo(x - 3, y);
    ctx.closePath();
    ctx.fill();
  }

  // shield bubble
  if (e.shield > 0) {
    const pulse = 0.55 + Math.sin(now * 3) * 0.15;
    ctx.save();
    ctx.strokeStyle = withAlpha('#a9e6ff', pulse + e.shieldFlash);
    ctx.fillStyle = withAlpha('#7fd4ff', 0.06 + e.shieldFlash * 0.08);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, -62 + bob, 44, 60, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = withAlpha('#d9f6ff', 0.35);
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 3; i++) {
      const a = now * 0.7 + (i / 3) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(0, -62 + bob, 44, 60, a * 0.2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (e.hitFlash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${e.hitFlash * 0.22})`;
    ctx.beginPath();
    ctx.ellipse(0, -64, 30, 46, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawEnemy(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  cam: Camera,
  e: Enemy,
  now: number,
): void {
  const p = project(cam, e.pos.x, e.pos.y);
  const def = ENEMIES[e.type];
  const angle = faceAngle(map, e);
  const facingRight = Math.cos(angle) - Math.sin(angle) >= 0;
  const baseScale = e.type === 'boss' ? 1 : e.type === 'bulwark' ? 1.3 : e.type === 'shieldbearer' ? 1.1 : e.type === 'sprinter' ? 1 : 1.02;
  const height = e.type === 'boss' ? 100 : e.type === 'bulwark' ? 58 : e.type === 'shieldbearer' ? 42 : e.type === 'sprinter' ? 38 : 36;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(cam.scale, cam.scale);

  // Hostile ground ring: enemies stay readable on sunlit grass and under the stars.
  const ringRx = e.type === 'boss' ? 40 : e.type === 'bulwark' ? 23 : e.type === 'shieldbearer' ? 19 : 16;
  const ringRy = ringRx * 0.46;
  ctx.save();
  ctx.fillStyle = 'rgba(8, 10, 16, 0.24)';
  ctx.beginPath();
  ctx.ellipse(0, 2, ringRx, ringRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = withAlpha('#ffb078', 0.62);
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.ellipse(0, 2, ringRx, ringRy, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.scale(facingRight ? baseScale : -baseScale, baseScale);
  switch (e.type) {
    case 'grunt':
      drawGrunt(ctx, map.palette, e, now);
      break;
    case 'sprinter':
      drawSprinter(ctx, map.palette, e, now);
      break;
    case 'bulwark':
      drawBulwark(ctx, map.palette, e, now);
      break;
    case 'shieldbearer':
      drawShieldbearer(ctx, map.palette, e, now);
      break;
    case 'boss':
      drawBoss(ctx, map.palette, e, now);
      break;
  }
  ctx.restore();

  healthBar(ctx, e, now, -height * baseScale - 12, e.type === 'boss' ? 1 : 0.9);
  statusMarkers(ctx, now, e, height * baseScale);
  ctx.restore();
  void def;
}

// ---------------------------------------------------------------- projectiles

export function drawProjectile(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  p: Projectile,
  now: number,
): void {
  const s = project(cam, p.x, p.y, p.z);
  const groundP = project(cam, p.x, p.y, 0);
  const scale = cam.scale;

  if (p.kind === 'shell' || p.kind === 'shard') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(groundP.x, groundP.y, (p.kind === 'shell' ? 4 : 3) * scale, 2 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.scale(scale, scale);
  const angle = Math.atan2(Math.sin(p.angle) + Math.cos(p.angle), Math.cos(p.angle) - Math.sin(p.angle));

  if (p.kind === 'arrow') {
    ctx.rotate(angle);
    ctx.strokeStyle = '#e9d8b0';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.lineTo(5, 0);
    ctx.stroke();
    ctx.fillStyle = '#d9e6ea';
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(4, -2);
    ctx.lineTo(4, 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#b8764b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.lineTo(-10, -2.4);
    ctx.moveTo(-7, 0);
    ctx.lineTo(-10, 2.4);
    ctx.stroke();
  } else if (p.kind === 'shell') {
    ctx.fillStyle = '#2f363b';
    ctx.beginPath();
    ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#71808a';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.fillStyle = `rgba(255, 168, 72, ${0.5 + Math.sin(now * 20) * 0.2})`;
    ctx.beginPath();
    ctx.arc(-2, -2, 1.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.kind === 'ice') {
    ctx.rotate(now * 4);
    ctx.fillStyle = 'rgba(167, 233, 255, 0.9)';
    ctx.beginPath();
    ctx.moveTo(0, -5.5);
    ctx.lineTo(3.4, 0);
    ctx.lineTo(0, 5.5);
    ctx.lineTo(-3.4, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  } else {
    ctx.rotate(now * 6 + p.spin);
    ctx.fillStyle = '#c9f3ff';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(3, 0);
    ctx.lineTo(0, 7);
    ctx.lineTo(-3, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- effects

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

export function drawBlast(ctx: CanvasRenderingContext2D, cam: Camera, b: Blast): void {
  const p = project(cam, b.x, b.y);
  const t = 1 - b.ttl / b.maxTtl;
  const fade = Math.pow(1 - t, 1.6);
  const rx = b.radius * (TILE_W / 2) * cam.scale * (0.35 + easeOut(t) * 0.9);
  const ry = b.radius * (TILE_H / 2) * cam.scale * (0.35 + easeOut(t) * 0.9);

  if (b.kind === 'pulse') {
    ctx.strokeStyle = `rgba(147, 238, 255, ${fade * 0.8})`;
    ctx.lineWidth = 2.4 * cam.scale;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 255, 255, ${fade * 0.5})`;
    ctx.lineWidth = 1 * cam.scale;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx * 0.8, ry * 0.8, 0, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + t * 2;
      ctx.fillStyle = `rgba(147, 238, 255, ${fade * 0.7})`;
      ctx.beginPath();
      ctx.ellipse(p.x + Math.cos(a) * rx, p.y + Math.sin(a) * ry, 2.4 * cam.scale, 1.2 * cam.scale, a, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  const color =
    b.kind === 'cannon'
      ? '255, 168, 80'
      : b.kind === 'cluster'
        ? '255, 130, 66'
        : b.kind === 'ice'
          ? '150, 228, 255'
          : b.kind === 'summon'
            ? '190, 140, 255'
            : '210, 240, 255';
  const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, Math.max(rx, 4));
  g.addColorStop(0, `rgba(${color}, ${fade * (b.kind === 'shield' ? 0.3 : 0.55)})`);
  g.addColorStop(0.6, `rgba(${color}, ${fade * 0.16})`);
  g.addColorStop(1, `rgba(${color}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(${color}, ${fade * 0.8})`;
  ctx.lineWidth = 1.6 * cam.scale;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  if (b.kind === 'ice') {
    ctx.strokeStyle = `rgba(255,255,255,${fade * 0.6})`;
    ctx.lineWidth = 1 * cam.scale;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * rx * 0.4, p.y + Math.sin(a) * ry * 0.4);
      ctx.lineTo(p.x + Math.cos(a) * rx * 1.05, p.y + Math.sin(a) * ry * 1.05);
      ctx.stroke();
    }
  }
}

export function drawBeam(ctx: CanvasRenderingContext2D, cam: Camera, beam: Beam, time: number): void {
  if (beam.pts.length < 2) return;
  const fade = Math.max(0, beam.ttl / beam.maxTtl);
  const screenPts = beam.pts.map((pt) => project(cam, pt.x, pt.y, pt.z));
  const paths: { x: number; y: number }[][] = [];
  for (let i = 0; i < screenPts.length - 1; i++) {
    const a = screenPts[i];
    const b = screenPts[i + 1];
    const pts: { x: number; y: number }[] = [];
    const segs = 5;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      let x = a.x + (b.x - a.x) * t;
      let y = a.y + (b.y - a.y) * t;
      if (s > 0 && s < segs) {
        const jitter = Math.sin(beam.seed + i * 7.3 + s * 3.1 + time * 24) * 7 * cam.scale;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        x += (-dy / len) * jitter;
        y += (dx / len) * jitter;
      }
      pts.push({ x, y });
    }
    paths.push(pts);
  }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const pass of [
    { width: 8, color: `rgba(120, 84, 255, ${0.22 * fade})` },
    { width: 3.2, color: `rgba(196, 160, 255, ${0.85 * fade})` },
    { width: 1.2, color: `rgba(255, 255, 255, ${fade})` },
  ]) {
    ctx.strokeStyle = pass.color;
    ctx.lineWidth = pass.width * cam.scale;
    for (const pts of paths) {
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    }
  }
  // forks
  const last = screenPts[screenPts.length - 1];
  ctx.strokeStyle = `rgba(224, 200, 255, ${0.6 * fade})`;
  ctx.lineWidth = 1 * cam.scale;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + time;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(last.x + Math.cos(a) * 10 * cam.scale, last.y + Math.sin(a) * 8 * cam.scale);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawField(ctx: CanvasRenderingContext2D, cam: Camera, f: PulseField, time: number): void {
  const p = project(cam, f.x, f.y);
  const rx = f.radius * (TILE_W / 2) * cam.scale;
  const ry = f.radius * (TILE_H / 2) * cam.scale;
  const t = 1 - f.ttl / f.maxTtl;
  const fade = Math.min(1, t * 5) * Math.min(1, f.ttl * 2.4);
  const g = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, Math.max(rx, ry));
  g.addColorStop(0, `rgba(120, 230, 255, ${0.26 * fade})`);
  g.addColorStop(0.7, `rgba(120, 230, 255, ${0.13 * fade})`);
  g.addColorStop(1, `rgba(120, 230, 255, ${0.03 * fade})`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.shadowColor = `rgba(120, 230, 255, ${0.6 * fade})`;
  ctx.shadowBlur = 16 * cam.scale;
  ctx.strokeStyle = `rgba(190, 250, 255, ${0.9 * fade})`;
  ctx.lineWidth = 2.4 * cam.scale;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = `rgba(120, 230, 255, ${0.22 * fade})`;
  ctx.lineWidth = 6 * cam.scale;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, Math.max(1, rx - 3 * cam.scale), Math.max(1, ry - 2 * cam.scale), 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = `rgba(220, 255, 255, ${0.25 * fade})`;
  ctx.lineWidth = 1 * cam.scale;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + time * 0.5;
    const x = p.x + Math.cos(a) * rx * 0.94;
    const y = p.y + Math.sin(a) * ry * 0.94;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = `rgba(190, 250, 255, ${0.55 * fade})`;
    ctx.beginPath();
    ctx.moveTo(0, -3 * cam.scale);
    ctx.lineTo(2 * cam.scale, 0);
    ctx.lineTo(0, 3 * cam.scale);
    ctx.lineTo(-2 * cam.scale, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

export function drawFloater(ctx: CanvasRenderingContext2D, cam: Camera, f: Floater): void {
  const p = project(cam, f.x, f.y, f.z);
  const fade = Math.min(1, f.ttl / f.maxTtl);
  const size = Math.max(10, f.size * 0.95);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.font = `700 ${size}px Rubik, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(5, 8, 10, 0.75)';
  ctx.strokeText(f.text, p.x, p.y);
  ctx.fillStyle = f.color;
  ctx.fillText(f.text, p.x, p.y);
  ctx.restore();
}

export function drawRangeIndicator(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  pos: Vec,
  range: number,
  color: string,
  strong = false,
): void {
  const p = project(cam, pos.x, pos.y);
  const rx = range * (TILE_W / 2) * cam.scale;
  const ry = range * (TILE_H / 2) * cam.scale;
  const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, Math.max(rx, ry));
  g.addColorStop(0, rgba(color, strong ? 0.18 : 0.09));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.setLineDash([8 * cam.scale, 6 * cam.scale]);
  ctx.strokeStyle = 'rgba(6, 10, 16, 0.5)';
  ctx.lineWidth = Math.max(2.2, (strong ? 3.4 : 2.6) * cam.scale);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = rgba(color, strong ? 0.95 : 0.72);
  ctx.lineWidth = Math.max(1.3, (strong ? 2.1 : 1.7) * cam.scale);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawPadRing(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  pos: Vec,
  color: string,
  strength = 1,
): void {
  const p = project(cam, pos.x, pos.y);
  const rx = 0.84 * (TILE_W / 2) * cam.scale;
  const ry = 0.84 * (TILE_H / 2) * cam.scale;
  ctx.strokeStyle = rgba(color, 0.8 * strength);
  ctx.lineWidth = Math.max(1.2, 2 * cam.scale);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = rgba(color, 0.1 * strength);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawInvalid(ctx: CanvasRenderingContext2D, cam: Camera, x: number, y: number, ttl: number): void {
  const p = project(cam, x, y);
  const s = 12 * cam.scale;
  ctx.save();
  ctx.globalAlpha = Math.min(1, ttl * 2);
  ctx.strokeStyle = '#ff6b5a';
  ctx.lineWidth = 3 * cam.scale;
  ctx.beginPath();
  ctx.moveTo(p.x - s, p.y - s * 0.5);
  ctx.lineTo(p.x + s, p.y + s * 0.5);
  ctx.moveTo(p.x + s, p.y - s * 0.5);
  ctx.lineTo(p.x - s, p.y + s * 0.5);
  ctx.stroke();
  ctx.restore();
}
