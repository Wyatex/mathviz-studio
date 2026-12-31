import type { Mat2, Vec2 } from '@/engine/math/core';
import { det2, mulMat2Vec2 } from '@/engine/math/core';
import { MANIM_COLORS } from '@/types/lesson';

export interface Viewport2D {
  width: number;
  height: number;
  originX: number; // pixel x of world (0,0)
  originY: number; // pixel y of world (0,0)
  scale: number; // pixels per world unit
}

export function createViewport(
  width: number,
  height: number,
  worldSpanX = 12,
  centerWorld: Vec2 = [0, 0],
): Viewport2D {
  const scale = Math.min(width / worldSpanX, height / (worldSpanX * 0.68));
  return {
    width,
    height,
    originX: width / 2 - centerWorld[0] * scale,
    originY: height / 2 + centerWorld[1] * scale,
    scale,
  };
}

export function worldToScreen(vp: Viewport2D, wx: number, wy: number): Vec2 {
  return [vp.originX + wx * vp.scale, vp.originY - wy * vp.scale];
}

export function screenToWorld(vp: Viewport2D, sx: number, sy: number): Vec2 {
  return [(sx - vp.originX) / vp.scale, (vp.originY - sy) / vp.scale];
}

export function clearCinemaCanvas(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    20,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.78,
  );
  grad.addColorStop(0, '#121826');
  grad.addColorStop(1, '#090C12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

export function drawCoordinateGrid(
  ctx: CanvasRenderingContext2D,
  vp: Viewport2D,
  options?: {
    showNumbers?: boolean;
    step?: number;
    opacity?: number;
    xLabel?: string;
    yLabel?: string;
  },
): void {
  const step = options?.step ?? 1;
  const opacity = options?.opacity ?? 1;
  const showNumbers = options?.showNumbers ?? true;

  const minX = Math.floor(-vp.originX / vp.scale / step) * step - step;
  const maxX = Math.ceil((vp.width - vp.originX) / vp.scale / step) * step + step;
  const minY = Math.floor((vp.originY - vp.height) / vp.scale / step) * step - step;
  const maxY = Math.ceil(vp.originY / vp.scale / step) * step + step;

  ctx.save();
  ctx.globalAlpha = opacity;

  // Minor grid lines (half-step)
  ctx.strokeStyle = MANIM_COLORS.gridMinor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = minX; x <= maxX; x += step / 2) {
    const [sx] = worldToScreen(vp, x, 0);
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, vp.height);
  }
  for (let y = minY; y <= maxY; y += step / 2) {
    const [, sy] = worldToScreen(vp, 0, y);
    ctx.moveTo(0, sy);
    ctx.lineTo(vp.width, sy);
  }
  ctx.stroke();

  // Major grid lines
  ctx.strokeStyle = MANIM_COLORS.gridMajor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = minX; x <= maxX; x += step) {
    const [sx] = worldToScreen(vp, x, 0);
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, vp.height);
  }
  for (let y = minY; y <= maxY; y += step) {
    const [, sy] = worldToScreen(vp, 0, y);
    ctx.moveTo(0, sy);
    ctx.lineTo(vp.width, sy);
  }
  ctx.stroke();

  // Principal axes
  ctx.strokeStyle = MANIM_COLORS.axis;
  ctx.lineWidth = 1.75;
  ctx.beginPath();
  ctx.moveTo(0, vp.originY);
  ctx.lineTo(vp.width, vp.originY);
  ctx.moveTo(vp.originX, 0);
  ctx.lineTo(vp.originX, vp.height);
  ctx.stroke();

  // Axis arrowheads
  ctx.fillStyle = MANIM_COLORS.axis;
  // +x arrow
  ctx.beginPath();
  ctx.moveTo(vp.width - 4, vp.originY);
  ctx.lineTo(vp.width - 13, vp.originY - 4.5);
  ctx.lineTo(vp.width - 13, vp.originY + 4.5);
  ctx.closePath();
  ctx.fill();
  // +y arrow
  ctx.beginPath();
  ctx.moveTo(vp.originX, 4);
  ctx.lineTo(vp.originX - 4.5, 13);
  ctx.lineTo(vp.originX + 4.5, 13);
  ctx.closePath();
  ctx.fill();

  if (showNumbers) {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let x = minX; x <= maxX; x += step) {
      if (Math.abs(x) < 1e-6) continue;
      const [sx] = worldToScreen(vp, x, 0);
      if (sx > 18 && sx < vp.width - 24) {
        ctx.fillText(String(Number(x.toFixed(2))), sx, vp.originY + 6);
      }
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let y = minY; y <= maxY; y += step) {
      if (Math.abs(y) < 1e-6) continue;
      const [, sy] = worldToScreen(vp, 0, y);
      if (sy > 20 && sy < vp.height - 16) {
        ctx.fillText(String(Number(y.toFixed(2))), vp.originX - 7, sy);
      }
    }
  }

  // Axis labels
  ctx.fillStyle = '#CBD5E1';
  ctx.font = 'italic 600 13px "Inter", sans-serif';
  if (options?.xLabel) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(options.xLabel, vp.width - 14, vp.originY - 8);
  }
  if (options?.yLabel) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(options.yLabel, vp.originX + 10, 10);
  }

  ctx.restore();
}

/**
 * 3Blue1Brown signature warped grid under linear transformation M!
 */
export function drawTransformedGrid(
  ctx: CanvasRenderingContext2D,
  vp: Viewport2D,
  matrix: Mat2,
  options?: {
    range?: number;
    showUnitSquare?: boolean;
    gridOpacity?: number;
  },
): void {
  const range = options?.range ?? 8;
  const gridOpacity = options?.gridOpacity ?? 0.72;

  ctx.save();
  // Transformed grid lines in glowing Manim blue
  for (let i = -range; i <= range; i++) {
    const isAxis = i === 0;
    ctx.strokeStyle = isAxis
      ? `rgba(88, 196, 221, ${Math.min(1, gridOpacity + 0.25)})`
      : `rgba(88, 196, 221, ${gridOpacity * 0.42})`;
    ctx.lineWidth = isAxis ? 2 : 1.1;

    // Vertical original line x = i
    const p1 = mulMat2Vec2(matrix, [i, -range]);
    const p2 = mulMat2Vec2(matrix, [i, range]);
    const s1 = worldToScreen(vp, p1[0], p1[1]);
    const s2 = worldToScreen(vp, p2[0], p2[1]);
    ctx.beginPath();
    ctx.moveTo(s1[0], s1[1]);
    ctx.lineTo(s2[0], s2[1]);
    ctx.stroke();

    // Horizontal original line y = i
    const q1 = mulMat2Vec2(matrix, [-range, i]);
    const q2 = mulMat2Vec2(matrix, [range, i]);
    const t1 = worldToScreen(vp, q1[0], q1[1]);
    const t2 = worldToScreen(vp, q2[0], q2[1]);
    ctx.beginPath();
    ctx.moveTo(t1[0], t1[1]);
    ctx.lineTo(t2[0], t2[1]);
    ctx.stroke();
  }

  // Unit square -> Determinant parallelogram
  if (options?.showUnitSquare) {
    const det = det2(matrix);
    const o = worldToScreen(vp, 0, 0);
    const pI = mulMat2Vec2(matrix, [1, 0]);
    const pJ = mulMat2Vec2(matrix, [0, 1]);
    const pIJ = mulMat2Vec2(matrix, [1, 1]);

    const sI = worldToScreen(vp, pI[0], pI[1]);
    const sJ = worldToScreen(vp, pJ[0], pJ[1]);
    const sIJ = worldToScreen(vp, pIJ[0], pIJ[1]);

    ctx.beginPath();
    ctx.moveTo(o[0], o[1]);
    ctx.lineTo(sI[0], sI[1]);
    ctx.lineTo(sIJ[0], sIJ[1]);
    ctx.lineTo(sJ[0], sJ[1]);
    ctx.closePath();

    const positive = det >= 0;
    ctx.fillStyle = positive ? 'rgba(247, 208, 96, 0.24)' : 'rgba(252, 98, 85, 0.28)';
    ctx.fill();
    ctx.strokeStyle = positive ? '#F7D060' : '#FC6255';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  ctx.restore();
}

export function drawVector(
  ctx: CanvasRenderingContext2D,
  vp: Viewport2D,
  from: Vec2,
  to: Vec2,
  options: {
    color: string;
    lineWidth?: number;
    headLength?: number;
    glow?: boolean;
    dashed?: boolean;
    label?: string;
    labelOffset?: Vec2;
  },
): void {
  const [x1, y1] = worldToScreen(vp, from[0], from[1]);
  const [x2, y2] = worldToScreen(vp, to[0], to[1]);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1.5) return;

  const angle = Math.atan2(dy, dx);
  const headLen = Math.min(options.headLength ?? 12, len * 0.45);
  const lineWidth = options.lineWidth ?? 2.8;

  ctx.save();
  if (options.glow) {
    ctx.shadowColor = options.color;
    ctx.shadowBlur = 12;
  }
  if (options.dashed) {
    ctx.setLineDash([6, 5]);
  }

  ctx.strokeStyle = options.color;
  ctx.fillStyle = options.color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';

  // Shaft stops slightly before tip so arrowhead stays razor sharp
  const shaftEndX = x2 - Math.cos(angle) * (headLen * 0.72);
  const shaftEndY = y2 - Math.sin(angle) * (headLen * 0.72);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();

  ctx.setLineDash([]);
  // Arrowhead
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle - Math.PI / 6.5),
    y2 - headLen * Math.sin(angle - Math.PI / 6.5),
  );
  ctx.lineTo(
    x2 - headLen * Math.cos(angle + Math.PI / 6.5),
    y2 - headLen * Math.sin(angle + Math.PI / 6.5),
  );
  ctx.closePath();
  ctx.fill();

  if (options.label) {
    ctx.shadowBlur = 0;
    const ox = options.labelOffset?.[0] ?? 12;
    const oy = options.labelOffset?.[1] ?? -12;
    drawMathBadge(ctx, options.label, x2 + ox, y2 + oy, options.color);
  }
  ctx.restore();
}

export function drawFunctionCurve(
  ctx: CanvasRenderingContext2D,
  vp: Viewport2D,
  fn: (x: number) => number,
  options: {
    color: string;
    lineWidth?: number;
    glow?: boolean;
    dashed?: boolean;
    xMin?: number;
    xMax?: number;
    samples?: number;
    progress?: number; // 0..1 for Manim-style curve drawing animation
  },
): void {
  const worldLeft = options.xMin ?? screenToWorld(vp, 0, 0)[0] - 0.5;
  const worldRight = options.xMax ?? screenToWorld(vp, vp.width, 0)[0] + 0.5;
  const progress = options.progress ?? 1;
  const endX = worldLeft + (worldRight - worldLeft) * progress;
  const samples = options.samples ?? 320;

  ctx.save();
  ctx.strokeStyle = options.color;
  ctx.lineWidth = options.lineWidth ?? 2.8;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (options.glow) {
    ctx.shadowColor = options.color;
    ctx.shadowBlur = 12;
  }
  if (options.dashed) {
    ctx.setLineDash([7, 6]);
  }

  ctx.beginPath();
  let penDown = false;
  let prevSy = 0;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const x = worldLeft + (endX - worldLeft) * t;
    const y = fn(x);
    if (!Number.isFinite(y) || Math.abs(y) > 1e4) {
      penDown = false;
      continue;
    }
    const [sx, sy] = worldToScreen(vp, x, y);
    if (sy < -vp.height * 2 || sy > vp.height * 3) {
      penDown = false;
      continue;
    }
    if (penDown && Math.abs(sy - prevSy) > vp.height * 0.9) {
      penDown = false;
    }
    if (!penDown) {
      ctx.moveTo(sx, sy);
      penDown = true;
    } else {
      ctx.lineTo(sx, sy);
    }
    prevSy = sy;
  }
  ctx.stroke();
  ctx.restore();
}

export function drawPointHandle(
  ctx: CanvasRenderingContext2D,
  vp: Viewport2D,
  pos: Vec2,
  options: {
    color: string;
    radius?: number;
    active?: boolean;
    label?: string;
    labelOffset?: Vec2;
  },
): void {
  const [sx, sy] = worldToScreen(vp, pos[0], pos[1]);
  const r = options.radius ?? 7;

  ctx.save();
  // Outer interactive pulse ring
  ctx.beginPath();
  ctx.arc(sx, sy, options.active ? r + 8 : r + 5, 0, Math.PI * 2);
  ctx.fillStyle = `${options.color}28`;
  ctx.fill();
  ctx.strokeStyle = `${options.color}99`;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Core dot
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fillStyle = options.color;
  ctx.shadowColor = options.color;
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.strokeStyle = '#0B0E14';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (options.label) {
    ctx.shadowBlur = 0;
    const ox = options.labelOffset?.[0] ?? 14;
    const oy = options.labelOffset?.[1] ?? -14;
    drawMathBadge(ctx, options.label, sx + ox, sy + oy, options.color);
  }
  ctx.restore();
}

export function drawMathBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
): void {
  ctx.save();
  ctx.font = '600 12px "JetBrains Mono", "Noto Sans SC", monospace';
  const metrics = ctx.measureText(text);
  const padX = 7;
  const h = 22;
  const w = metrics.width + padX * 2;
  const bx = x - w / 2;
  const by = y - h / 2;

  ctx.fillStyle = 'rgba(11, 14, 20, 0.86)';
  ctx.strokeStyle = `${color}88`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}
