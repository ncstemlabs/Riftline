// Static map paintings used by menus, the map select screen and the backdrop.

import type { MapDef } from '../config';
import { fitCamera } from '../geom';
import { drawDecor } from './decor';
import { drawCore, drawPortal } from './structures';
import { paintBackground, paintIsland } from './terrain';

export function paintMapPreview(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  width: number,
  height: number,
  options: { pads?: boolean; vignette?: boolean; entities?: boolean } = {},
): void {
  const cam = fitCamera(map.bounds, width, height, 6, 8, 6);
  paintBackground(ctx, map, width, height);
  paintIsland(ctx, map, cam, 0, options.pads ?? false);

  if (options.entities !== false) {
    const items: { depth: number; draw: () => void }[] = [];
    for (const d of map.decorations) {
      items.push({ depth: d.x + d.y, draw: () => drawDecor(ctx, map, cam, d) });
    }
    items.push({ depth: map.path[0].x + map.path[0].y + 0.02, draw: () => drawPortal(ctx, map, cam, 1.2) });
    items.push({
      depth: map.core.x + map.core.y + 0.04,
      draw: () => drawCore(ctx, map, cam, 1.2, 1, 0),
    });
    items.sort((a, b) => a.depth - b.depth);
    for (const item of items) item.draw();
  }

  if (options.vignette !== false) {
    const g = ctx.createRadialGradient(width / 2, height * 0.48, Math.min(width, height) * 0.25, width / 2, height * 0.5, Math.max(width, height) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(3, 8, 9, 0.6)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }
}
