import { clamp, easeInOutCubic, easeOutCubic, lerp } from '@/engine/math/core';
import { fmtNum } from './beats';

export interface CompletingSquareRenderOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  /** Positive linear coefficient b in x^2 + bx */
  b: number;
  /** Animation progress 0..1:
   *  0.00 -> 0.25: x^2 square + full (x * b) cyan rectangle side by side
   *  0.25 -> 0.48: slice cyan rectangle cleanly into two (x * b/2) pieces
   *  0.48 -> 0.74: rotate & glide second (x * b/2) piece under x^2 square
   *  0.74 -> 1.00: fly in golden (b/2)^2 corner square + sparkle completion!
   */
  progress: number;
  /** Overall opacity 0..1 for smooth fade in/out */
  alpha: number;
  timeSec: number;
}

/**
 * 3Blue1Brown-style geometric area proof of Completing the Square:
 *   x^2 + bx + (b/2)^2 = (x + b/2)^2
 */
export function drawCompletingSquareOverlay({
  ctx,
  width,
  height,
  b,
  progress,
  alpha,
  timeSec,
}: CompletingSquareRenderOptions): void {
  if (alpha <= 0.01) return;

  const p = clamp(progress, 0, 1);
  const safeB = clamp(b, 0.5, 6);
  const halfB = safeB / 2;
  const xLogical = 3.2; // Visual side length for abstract 'x'
  const totalSideLogical = xLogical + halfB;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Translucent dark cinema scrim so the geometric proof pops cleanly over the grid
  const scrimGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    30,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72,
  );
  scrimGrad.addColorStop(0, 'rgba(13, 18, 30, 0.94)');
  scrimGrad.addColorStop(1, 'rgba(8, 11, 18, 0.96)');
  ctx.fillStyle = scrimGrad;
  ctx.fillRect(0, 0, width, height);

  // Reserve space for top header (56px) and bottom caption (76px)
  const availW = Math.max(240, width - 96);
  const availH = Math.max(220, height - 180);

  // At progress=0, width is x + b; at progress=1, width & height are x + b/2
  const maxSpanW = Math.max(xLogical + safeB + 0.5, totalSideLogical + 0.5);
  const maxSpanH = totalSideLogical + 0.6;
  const unitPx = Math.min(availW / maxSpanW, availH / maxSpanH, 58);

  const xPx = xLogical * unitPx;
  const bPx = safeB * unitPx;
  const halfBPx = halfB * unitPx;
  const totalPx = xPx + halfBPx;

  // Center the completed (x + b/2) square smoothly
  const shiftFromInitial = easeInOutCubic(clamp((p - 0.35) / 0.35, 0, 1));
  const initialOriginX = (width - (xPx + bPx)) * 0.5;
  const finalOriginX = (width - totalPx) * 0.5;
  const originX = lerp(initialOriginX, finalOriginX, shiftFromInitial);

  const initialOriginY = (height - xPx) * 0.46;
  const finalOriginY = (height - totalPx) * 0.48;
  const originY = lerp(initialOriginY, finalOriginY, shiftFromInitial);

  // Phase curves
  const splitT = easeInOutCubic(clamp((p - 0.22) / 0.22, 0, 1));
  const moveT = easeInOutCubic(clamp((p - 0.44) / 0.28, 0, 1));
  const cornerT = easeOutCubic(clamp((p - 0.72) / 0.24, 0, 1));
  const completeGlow = easeOutCubic(clamp((p - 0.92) / 0.08, 0, 1));

  // Subtle top title pill inside canvas
  const phaseTitle =
    p < 0.22
      ? '① 原始图形：x² 正方形 + bx 矩形'
      : p < 0.44
        ? '② 沿中线劈开：将 bx 均分为两块 (b/2)·x'
        : p < 0.72
          ? '③ 旋转拼接：贴合至底部，露出右下角正方形缺口'
          : '④ 补齐缺口：飞入金色 (b/2)²，合成完整大正方形！';

  drawHeaderRibbon(ctx, width * 0.5, Math.max(58, originY - 48), phaseTitle);

  // ---------------------------------------------------
  // 1. Main Blue x * x Square
  // ---------------------------------------------------
  drawStyledRect(ctx, originX, originY, xPx, xPx, {
    fill: 'rgba(56, 152, 226, 0.28)',
    stroke: '#58C4DD',
    lineWidth: 2.4,
    label: 'x²',
    sublabel: 'x × x',
    labelColor: '#E2F6FC',
  });

  // ---------------------------------------------------
  // 2. First Cyan (b/2) * x Rectangle (stays on right of x^2)
  // ---------------------------------------------------
  const gapPx = lerp(0, 6, splitT) * (1 - moveT);
  const rect1X = originX + xPx + gapPx * 0.4;
  const rect1Y = originY;

  if (splitT < 0.02) {
    // Draw unified x * b rectangle before split
    drawStyledRect(ctx, originX + xPx, originY, bPx, xPx, {
      fill: 'rgba(92, 208, 179, 0.24)',
      stroke: '#5CD0B3',
      lineWidth: 2.2,
      label: `${fmtNum(safeB, 1)}x`,
      sublabel: `x × ${fmtNum(safeB, 1)}`,
      labelColor: '#D6FFF4',
    });
  } else {
    // Piece A: right strip
    drawStyledRect(ctx, rect1X, rect1Y, halfBPx, xPx, {
      fill: 'rgba(92, 208, 179, 0.26)',
      stroke: '#5CD0B3',
      lineWidth: 2.2,
      label: `${fmtNum(halfB, 2)}x`,
      sublabel: halfBPx > 46 ? `x × ${fmtNum(halfB, 2)}` : undefined,
      labelColor: '#D6FFF4',
    });

    // Dashed scissor cut line during split phase
    if (moveT < 0.15) {
      const cutAlpha = Math.sin(clamp(splitT, 0, 1) * Math.PI);
      if (cutAlpha > 0.05) {
        ctx.save();
        ctx.globalAlpha = alpha * cutAlpha * 0.9;
        ctx.strokeStyle = '#F7D060';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        const cutX = originX + xPx + halfBPx + gapPx * 0.7;
        ctx.beginPath();
        ctx.moveTo(cutX, originY - 14);
        ctx.lineTo(cutX, originY + xPx + 14);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Piece B: smoothly glides & rotates 90 deg from right-outer to bottom of x^2
    // Start center: (originX + xPx + halfBPx + gap + halfBPx/2, originY + xPx/2)
    // End center:   (originX + xPx/2, originY + xPx + halfBPx/2)
    const startCX = originX + xPx + halfBPx * 1.5 + gapPx * 1.4;
    const startCY = originY + xPx * 0.5;
    const endCX = originX + xPx * 0.5;
    const endCY = originY + xPx + halfBPx * 0.5;

    // Slight arc lift outward during rotation for cinematic 3B1B feel
    const arcLift = Math.sin(moveT * Math.PI) * (unitPx * 0.55);
    const curCX = lerp(startCX, endCX, moveT) + arcLift * 0.45;
    const curCY = lerp(startCY, endCY, moveT) + arcLift * 0.55;
    const curAngle = lerp(0, Math.PI / 2, moveT);

    ctx.save();
    ctx.translate(curCX, curCY);
    ctx.rotate(curAngle);
    drawStyledRect(ctx, -halfBPx / 2, -xPx / 2, halfBPx, xPx, {
      fill: 'rgba(92, 208, 179, 0.26)',
      stroke: '#5CD0B3',
      lineWidth: 2.2,
      label: `${fmtNum(halfB, 2)}x`,
      labelColor: '#D6FFF4',
      counterRotateRad: -curAngle,
    });
    ctx.restore();
  }

  // ---------------------------------------------------
  // 3. Missing Corner Outline & Flying Golden (b/2)^2 Square
  // ---------------------------------------------------
  const cornerX = originX + xPx;
  const cornerY = originY + xPx;

  if (moveT > 0.55) {
    const holeAlpha = easeOutCubic(clamp((moveT - 0.55) / 0.45, 0, 1));
    ctx.save();
    ctx.globalAlpha = alpha * holeAlpha * (1 - cornerT * 0.7);
    ctx.strokeStyle = '#F7D060';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.strokeRect(cornerX + 1, cornerY + 1, halfBPx - 2, halfBPx - 2);
    ctx.fillStyle = 'rgba(247, 208, 96, 0.08)';
    ctx.fillRect(cornerX + 1, cornerY + 1, halfBPx - 2, halfBPx - 2);

    if (cornerT < 0.2 && halfBPx > 28) {
      ctx.fillStyle = '#F7D060';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', cornerX + halfBPx / 2, cornerY + halfBPx / 2);
    }
    ctx.restore();
  }

  if (cornerT > 0.01) {
    const flyOffset = (1 - cornerT) * Math.min(110, unitPx * 2.4);
    const scaleBoost = lerp(1.18, 1, cornerT);
    const cx = cornerX + halfBPx / 2 + flyOffset;
    const cy = cornerY + halfBPx / 2 + flyOffset * 0.75;
    const sqArea = halfB * halfB;

    ctx.save();
    ctx.globalAlpha = alpha * clamp(cornerT * 1.35, 0, 1);
    ctx.translate(cx, cy);
    ctx.scale(scaleBoost, scaleBoost);

    // Golden aura
    ctx.shadowColor = '#F7D060';
    ctx.shadowBlur = 16 + Math.sin(timeSec * 4) * 5;
    drawStyledRect(ctx, -halfBPx / 2, -halfBPx / 2, halfBPx, halfBPx, {
      fill: 'rgba(247, 208, 96, 0.34)',
      stroke: '#F7D060',
      lineWidth: 2.6,
      label: halfBPx > 36 ? fmtNum(sqArea, 2) : undefined,
      sublabel: halfBPx > 58 ? `(${fmtNum(halfB, 2)})²` : undefined,
      labelColor: '#FEF3C7',
    });
    ctx.restore();
  }

  // ---------------------------------------------------
  // 4. Outer Completed Square Glow & Dimension Brackets
  // ---------------------------------------------------
  if (completeGlow > 0.02) {
    ctx.save();
    ctx.globalAlpha = alpha * completeGlow;
    ctx.strokeStyle = '#F7D060';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = '#F7D060';
    ctx.shadowBlur = 14;
    ctx.strokeRect(originX - 2, originY - 2, totalPx + 4, totalPx + 4);
    ctx.restore();
  }

  // Dimension ticks along Top & Left edges
  drawDimensionSpan(ctx, originX, originY - 12, originX + xPx, originY - 12, 'x', '#58C4DD', 'top');
  if (splitT < 0.02) {
    drawDimensionSpan(
      ctx,
      originX + xPx,
      originY - 12,
      originX + xPx + bPx,
      originY - 12,
      `b = ${fmtNum(safeB, 1)}`,
      '#5CD0B3',
      'top',
    );
  } else {
    drawDimensionSpan(
      ctx,
      originX + xPx,
      originY - 12,
      originX + xPx + halfBPx,
      originY - 12,
      `b/2 = ${fmtNum(halfB, 2)}`,
      '#5CD0B3',
      'top',
    );
  }

  drawDimensionSpan(ctx, originX - 12, originY, originX - 12, originY + xPx, 'x', '#58C4DD', 'left');
  if (moveT > 0.72) {
    const dimAlpha = clamp((moveT - 0.72) / 0.28, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha * dimAlpha;
    drawDimensionSpan(
      ctx,
      originX - 12,
      originY + xPx,
      originX - 12,
      originY + totalPx,
      fmtNum(halfB, 2),
      '#F7D060',
      'left',
    );
    ctx.restore();
  }

  // Live algebraic summary pill underneath the square
  const halfBStr = fmtNum(halfB, 2);
  const sqStr = fmtNum(halfB * halfB, 2);
  const eqText =
    cornerT > 0.5
      ? `x² + ${fmtNum(safeB, 1)}x + ${sqStr}  =  (x + ${halfBStr})²`
      : `x² + ${fmtNum(safeB, 1)}x  =  x² + 2 · (${halfBStr})x   [缺角面积 = (${halfBStr})² = ${sqStr}]`;

  const eqY = Math.min(height - 76, originY + (moveT > 0.4 ? totalPx : xPx) + 32);
  drawEquationPill(ctx, width * 0.5, eqY, eqText, cornerT > 0.5 ? '#F7D060' : '#58C4DD');

  ctx.restore();
}

function drawStyledRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    fill: string;
    stroke: string;
    lineWidth: number;
    label?: string;
    sublabel?: string;
    labelColor: string;
    counterRotateRad?: number;
  },
): void {
  ctx.save();
  ctx.fillStyle = opts.fill;
  ctx.strokeStyle = opts.stroke;
  ctx.lineWidth = opts.lineWidth;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.stroke();

  if (opts.label) {
    ctx.shadowBlur = 0;
    ctx.translate(x + w / 2, y + h / 2);
    if (opts.counterRotateRad) {
      ctx.rotate(opts.counterRotateRad);
    }
    ctx.fillStyle = opts.labelColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.fillText(opts.label, 0, opts.sublabel ? -7 : 0);
    if (opts.sublabel) {
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
      ctx.fillText(opts.sublabel, 0, 10);
    }
  }
  ctx.restore();
}

function drawDimensionSpan(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  label: string,
  color: string,
  side: 'top' | 'left',
): void {
  ctx.save();
  ctx.strokeStyle = `${color}AA`;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.4;

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  if (side === 'top') {
    ctx.moveTo(x1, y1 - 4);
    ctx.lineTo(x1, y1 + 4);
    ctx.moveTo(x2, y2 - 4);
    ctx.lineTo(x2, y2 + 4);
  } else {
    ctx.moveTo(x1 - 4, y1);
    ctx.lineTo(x1 + 4, y1);
    ctx.moveTo(x2 - 4, y2);
    ctx.lineTo(x2 + 4, y2);
  }
  ctx.stroke();

  ctx.font = '600 12px "JetBrains Mono", monospace';
  if (side === 'top') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(label, (x1 + x2) / 2, y1 - 5);
  } else {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x1 - 7, (y1 + y2) / 2);
  }
  ctx.restore();
}

function drawHeaderRibbon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
): void {
  ctx.save();
  ctx.font = '600 13px "Noto Sans SC", "Inter", sans-serif';
  const w = ctx.measureText(text).width + 28;
  const h = 28;
  ctx.fillStyle = 'rgba(17, 22, 34, 0.92)';
  ctx.strokeStyle = 'rgba(247, 208, 96, 0.42)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 999);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#F7D060';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 0.5);
  ctx.restore();
}

function drawEquationPill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  color: string,
): void {
  ctx.save();
  ctx.font = '700 13px "JetBrains Mono", "Noto Sans SC", monospace';
  const w = ctx.measureText(text).width + 28;
  const h = 30;
  ctx.fillStyle = 'rgba(11, 14, 20, 0.92)';
  ctx.strokeStyle = `${color}88`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 0.5);
  ctx.restore();
}
