import { memo, useEffect, useRef } from 'react';
import { ENEMIES, TOWERS, type MapDef, type TowerId } from '../game/config';
import type { Camera } from '../game/geom';
import type { Enemy, Tower } from '../game/sim';
import { drawTower } from '../game/render/structures';
import { drawEnemy } from '../game/render/units';
import { paintMapPreview } from '../game/render/preview';
import { MAPS } from '../game/maps';

function makeCam(width: number, height: number, scale: number, ox: number, oy: number): Camera {
  return { scale, ox, oy, width, height, shakeX: 0, shakeY: 0 };
}

function fakeTower(type: TowerId): Tower {
  const def = TOWERS[type];
  return {
    uid: 1,
    type,
    pad: 0,
    branch: null,
    tier: 0,
    stats: def.stats,
    invested: def.cost,
    cooldown: 0,
    shardCooldown: 0,
    targetMode: 'first',
    targetId: null,
    aimAngle: -0.75,
    recoil: 0,
    flash: 0,
    idle: 1.3,
    resonanceLock: 0,
  };
}

function fakeEnemy(type: keyof typeof ENEMIES): Enemy {
  const def = ENEMIES[type];
  return {
    id: 1,
    type,
    hp: def.hp,
    maxHp: def.hp,
    armor: def.armor,
    speed: def.speed,
    reward: def.reward,
    coreDamage: def.coreDamage,
    pulse: def.pulse,
    dist: 0,
    lane: 0,
    pos: { x: 0, y: 0 },
    radius: def.radius,
    dead: false,
    slowFactor: 0,
    slowUntil: 0,
    markBonus: 0,
    markUntil: 0,
    shield: def.shield ?? 0,
    shieldMax: def.shield ?? 0,
    shieldDelay: 0,
    shieldRegen: def.shieldRegen ?? 0,
    shieldFlash: 0,
    hpShowUntil: 0,
    hitFlash: 0,
    auraFlash: 0,
    resonanceFlash: 0,
    phase: 1,
    summonTimer: 0,
    anim: 0,
  };
}

export const MapPreview = memo(function MapPreview({
  map,
  className,
  showPads = false,
}: {
  map: MapDef;
  className?: string;
  showPads?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    let frame = 0;
    const paint = () => {
      const rect = host.getBoundingClientRect();
      const w = Math.max(200, rect.width);
      const h = Math.max(140, rect.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      paintMapPreview(ctx, map, w, h, { pads: showPads });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
    };
    const ro = new ResizeObserver(schedule);
    ro.observe(host);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [map, showPads]);
  return (
    <div ref={hostRef} className={className} style={{ width: '100%', height: '100%' }}>
      <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-hidden="true" />
    </div>
  );
});

export const TowerIcon = memo(function TowerIcon({ type, className }: { type: TowerId; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = 120;
    const h = 132;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const map = MAP_ART[type];
    const cam = makeCam(w, h, 1.02, w / 2, h - 12);
    drawTower(ctx, map, cam, fakeTower(type), TOWERS[type], { x: 0, y: 0 }, 0.7);
  }, [type]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
});

// A neutral map palette is enough to light the UI tower art; each theme keeps its own look in game.
const MAP_ART: Record<TowerId, MapDef> = {
  ranger: MAPS[0],
  bombard: MAPS[0],
  frostwell: MAPS[2],
  stormcoil: MAPS[0],
};

export const EnemyIcon = memo(function EnemyIcon({
  type,
  className,
}: {
  type: keyof typeof ENEMIES;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = 54;
    const h = 58;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const scale = type === 'boss' ? 0.34 : type === 'bulwark' ? 0.6 : 0.8;
    const cam = makeCam(w, h, scale, w / 2, h - 7);
    drawEnemy(ctx, MAPS[0], cam, fakeEnemy(type), 0);
  }, [type]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
});
