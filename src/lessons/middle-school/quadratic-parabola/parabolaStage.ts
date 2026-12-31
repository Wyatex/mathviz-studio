import type { Vec2 } from '@/engine/math/core';
import { clamp, easeOutCubic } from '@/engine/math/core';
import {
  clearCinemaCanvas,
  drawCoordinateGrid,
  drawFunctionCurve,
  drawMathBadge,
  drawPointHandle,
  drawVector,
  screenToWorld,
  worldToScreen,
} from '@/engine/stage2d/drawPrimitives';
import type { Viewport2D } from '@/engine/stage2d/drawPrimitives';
import { MANIM_COLORS } from '@/types/lesson';
import type { QuadraticParams } from './beats';
import { computeQuadraticDerived, fmtNum } from './beats';

export type ActiveHandle = 'vertex' | 'width' | null;

export interface ParabolaStageOptions {
  ctx: CanvasRenderingContext2D;
  vp: Viewport2D;
  params: QuadraticParams;
  beatIndex: number;
  timeSec: number;
  /** Seconds elapsed since entering the current beat */
  beatAgeSec: number;
  activeHandle: ActiveHandle;
  hoveredHandle: ActiveHandle;
  showFocusDirectrix: boolean;
}

export function drawParabolaStage({
  ctx,
  vp,
  params,
  beatIndex,
  timeSec,
  beatAgeSec,
  activeHandle,
  hoveredHandle,
  showFocusDirectrix,
}: ParabolaStageOptions): void {
  const { width, height } = vp;
  const d = computeQuadraticDerived(params);
  const evalY = (x: number) => d.a * (x - d.h) * (x - d.h) + d.k;

  // 1. Cinema gradient background & coordinate grid
  clearCinemaCanvas(ctx, width, height);
  drawCoordinateGrid(ctx, vp, {
    showNumbers: true,
    step: 1,
    opacity: 0.92,
    xLabel: 'x',
    yLabel: 'y',
  });

  // 2. Reference ghost parabola y = x^2 in Beats 2 & 3 (or when shifted away from standard)
  const showGhostReference =
    (beatIndex === 1 || beatIndex === 2) &&
    (Math.abs(params.a - 1) > 0.05 || Math.abs(params.h) > 0.05 || Math.abs(params.k) > 0.05);
  if (showGhostReference) {
    drawFunctionCurve(ctx, vp, (x) => x * x, {
      color: 'rgba(148, 163, 184, 0.35)',
      lineWidth: 1.8,
      dashed: true,
      samples: 240,
    });
    const [gx, gy] = worldToScreen(vp, 1.85, 1.85 * 1.85);
    if (gy > 32 && gy < height - 56) {
      drawMathBadge(ctx, '基准 y = x²', gx + 42, gy, '#94A3B8');
    }
  }

  // 3. Axis of symmetry x = h (dashed golden line)
  if (!d.isDegenerate) {
    const [axX] = worldToScreen(vp, d.h, 0);
    ctx.save();
    ctx.strokeStyle =
      beatIndex === 5 ? 'rgba(247, 208, 96, 0.78)' : 'rgba(247, 208, 96, 0.42)';
    ctx.lineWidth = beatIndex === 5 ? 2.1 : 1.5;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(axX, 0);
    ctx.lineTo(axX, height);
    ctx.stroke();
    ctx.restore();

    if (beatIndex >= 2) {
      drawMathBadge(
        ctx,
        `对称轴 x = ${fmtNum(d.h, 2)}`,
        clamp(axX, 74, width - 74),
        26,
        MANIM_COLORS.yellow,
      );
    }
  }

  // 4. Optional Focus & Directrix + Optical reflection rays (Beat 6 or user toggled)
  const shouldShowOptics = (showFocusDirectrix || beatIndex === 5) && d.focusY !== null && d.directrixY !== null;
  if (shouldShowOptics && d.focusY !== null && d.directrixY !== null) {
    drawFocusAndDirectrix(ctx, vp, d.a, d.h, d.k, d.focusY, d.directrixY, timeSec);
  }

  // 5. Beat 3: Translation vectors (0,0) -> (h,0) -> (h,k)
  if (beatIndex === 2) {
    if (Math.abs(d.h) > 0.08) {
      drawVector(ctx, vp, [0, 0], [d.h, 0], {
        color: MANIM_COLORS.blue,
        lineWidth: 2.4,
        glow: true,
        label: `h = ${d.h >= 0 ? '+' : ''}${fmtNum(d.h, 1)}`,
        labelOffset: [0, d.k >= 0 ? 18 : -18],
      });
    }
    if (Math.abs(d.k) > 0.08) {
      drawVector(ctx, vp, [d.h, 0], [d.h, d.k], {
        color: MANIM_COLORS.yellow,
        lineWidth: 2.4,
        glow: true,
        label: `k = ${d.k >= 0 ? '+' : ''}${fmtNum(d.k, 1)}`,
        labelOffset: [d.h >= 0 ? 44 : -44, 0],
      });
    }
  }

  // 6. Main Parabola Curve (with symmetric growth draw-in on Beat 1!)
  if (beatIndex === 0) {
    const growT = easeOutCubic(clamp(beatAgeSec / 1.35, 0.04, 1));
    const maxWorldSpan = Math.max(
      Math.abs(screenToWorld(vp, 0, 0)[0] - d.h),
      Math.abs(screenToWorld(vp, width, 0)[0] - d.h),
    );
    const halfSpan = maxWorldSpan * growT;
    drawFunctionCurve(ctx, vp, evalY, {
      color: MANIM_COLORS.blue,
      lineWidth: 3.4,
      glow: true,
      xMin: d.h - halfSpan,
      xMax: d.h + halfSpan,
      samples: 320,
    });

    // Animated symmetric mirror pair (-x0, y0) <-> (+x0, y0)
    if (growT > 0.6) {
      const sampleDx = 0.85 + 0.95 * (0.5 + 0.5 * Math.sin(timeSec * 1.4));
      const syVal = evalY(d.h + sampleDx);
      const pL = worldToScreen(vp, d.h - sampleDx, syVal);
      const pR = worldToScreen(vp, d.h + sampleDx, syVal);
      const pAxis = worldToScreen(vp, d.h, syVal);

      ctx.save();
      ctx.strokeStyle = 'rgba(247, 208, 96, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(pL[0], pL[1]);
      ctx.lineTo(pR[0], pR[1]);
      ctx.stroke();
      ctx.restore();

      // Axis midpoint tick
      ctx.save();
      ctx.fillStyle = MANIM_COLORS.yellow;
      ctx.beginPath();
      ctx.arc(pAxis[0], pAxis[1], 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      drawGlowingDot(ctx, pL[0], pL[1], MANIM_COLORS.teal, 5.5);
      drawGlowingDot(ctx, pR[0], pR[1], MANIM_COLORS.teal, 5.5);
      drawMathBadge(ctx, `(${fmtNum(d.h - sampleDx, 1)}, ${fmtNum(syVal, 1)})`, pL[0] - 46, pL[1] - 14, MANIM_COLORS.teal);
      drawMathBadge(ctx, `(${fmtNum(d.h + sampleDx, 1)}, ${fmtNum(syVal, 1)})`, pR[0] + 46, pR[1] - 14, MANIM_COLORS.teal);
    }
  } else {
    drawFunctionCurve(ctx, vp, evalY, {
      color: d.isDegenerate ? MANIM_COLORS.muted : MANIM_COLORS.blue,
      lineWidth: 3.4,
      glow: !d.isDegenerate,
      samples: 360,
    });
  }

  // Degenerate line callout when a ≈ 0
  if (d.isDegenerate) {
    const [, lineY] = worldToScreen(vp, 0, d.k);
    drawMathBadge(ctx, `a = 0 退化为水平直线 y = ${fmtNum(d.k, 1)}`, width * 0.5, lineY - 24, MANIM_COLORS.orange);
  }

  // 7. Beat 2 & Sandbox: L-bracket showing +1 right -> a vertical step to Width Handle
  const widthHandlePos: Vec2 = [d.h + 1, d.k + params.a];
  {
    const sV = worldToScreen(vp, d.h, d.k);
    const sMid = worldToScreen(vp, d.h + 1, d.k);
    const sW = worldToScreen(vp, widthHandlePos[0], widthHandlePos[1]);

    ctx.save();
    ctx.strokeStyle =
      beatIndex === 1 || activeHandle === 'width' || hoveredHandle === 'width'
        ? 'rgba(131, 193, 103, 0.82)'
        : 'rgba(131, 193, 103, 0.36)';
    ctx.lineWidth = beatIndex === 1 ? 2 : 1.4;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(sV[0], sV[1]);
    ctx.lineTo(sMid[0], sMid[1]);
    ctx.lineTo(sW[0], sW[1]);
    ctx.stroke();
    ctx.restore();

    if (beatIndex === 1 || activeHandle === 'width' || hoveredHandle === 'width') {
      ctx.save();
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillStyle = MANIM_COLORS.green;
      ctx.textAlign = 'center';
      ctx.textBaseline = params.a >= 0 ? 'top' : 'bottom';
      ctx.fillText('+1', (sV[0] + sMid[0]) * 0.5, sMid[1] + (params.a >= 0 ? 5 : -5));
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `a=${fmtNum(params.a, 1)}`,
        sMid[0] + 7,
        (sMid[1] + sW[1]) * 0.5,
      );
      ctx.restore();
    }
  }

  // 8. Y-Intercept (0, c) when visible
  if (!d.isDegenerate) {
    const [cyX, cyY] = worldToScreen(vp, 0, d.c);
    if (cyY > 16 && cyY < height - 48 && Math.hypot(d.h, d.k - d.c) > 0.35) {
      drawGlowingDot(ctx, cyX, cyY, MANIM_COLORS.purple, 5);
      if (beatIndex >= 3) {
        drawMathBadge(
          ctx,
          `y截距 (0, ${fmtNum(d.c, 2)})`,
          cyX + (d.h >= 0 ? -62 : 62),
          cyY,
          MANIM_COLORS.purple,
        );
      }
    }
  }

  // 9. Roots x1, x2 & Discriminant visual storytelling (especially vibrant in Beats 4, 6, 7)
  if (!d.isDegenerate) {
    const highlightRoots = beatIndex === 3 || beatIndex === 6;
    if (d.roots.length === 2) {
      const [r1, r2] = d.roots;
      const [sx1, sy1] = worldToScreen(vp, r1, 0);
      const [sx2, sy2] = worldToScreen(vp, r2, 0);

      // Symmetric half-width chord along x-axis in Beat 4
      if (beatIndex === 3) {
        ctx.save();
        ctx.strokeStyle = 'rgba(252, 98, 85, 0.65)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx1, sy1);
        ctx.lineTo(sx2, sy2);
        ctx.stroke();
        ctx.restore();
      }

      drawGlowingDot(ctx, sx1, sy1, MANIM_COLORS.red, highlightRoots ? 6.8 : 5.2, true);
      drawGlowingDot(ctx, sx2, sy2, MANIM_COLORS.red, highlightRoots ? 6.8 : 5.2, true);

      if (highlightRoots || beatIndex >= 3) {
        const yOff = d.a > 0 ? -20 : 20;
        if (sx1 > 34 && sx1 < width - 34) {
          drawMathBadge(ctx, `x₁=${fmtNum(r1, 2)}`, sx1 - 14, sy1 + yOff, MANIM_COLORS.red);
        }
        if (sx2 > 34 && sx2 < width - 34) {
          drawMathBadge(ctx, `x₂=${fmtNum(r2, 2)}`, sx2 + 14, sy2 + yOff, MANIM_COLORS.red);
        }
      }
    } else if (d.roots.length === 1) {
      const [sx, sy] = worldToScreen(vp, d.roots[0], 0);
      const pulse = 13 + Math.sin(timeSec * 4.5) * 3;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(252, 98, 85, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      drawMathBadge(ctx, `重根 x₁=x₂=${fmtNum(d.roots[0], 2)} (Δ=0)`, sx, sy + (d.a > 0 ? 28 : -28), MANIM_COLORS.red);
    } else if (d.complexRoot && (beatIndex === 3 || beatIndex === 6)) {
      // Visual gap between vertex and x-axis showing why no real roots exist
      const [vx, vy] = worldToScreen(vp, d.h, d.k);
      const [, ox] = worldToScreen(vp, d.h, 0);
      ctx.save();
      ctx.strokeStyle = 'rgba(154, 114, 172, 0.72)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      ctx.lineTo(vx, ox);
      ctx.stroke();
      ctx.restore();

      drawMathBadge(
        ctx,
        `Δ < 0 · 无实根 (${fmtNum(d.complexRoot.real, 1)} ± ${fmtNum(d.complexRoot.imag, 2)}i)`,
        clamp(vx, 110, width - 110),
        (vy + ox) * 0.5,
        MANIM_COLORS.purple,
      );
    }
  }

  // 10. Beat 6: Animated projectile motion particle soaring along the parabola
  if (beatIndex === 5 && !d.isDegenerate) {
    const span = Math.min(3.4, Math.sqrt(Math.max(1.5, Math.abs(5.5 / d.a))));
    const cycle = (timeSec * 0.34) % 1;
    const px = d.h - span + cycle * (2 * span);
    const py = evalY(px);
    const [sx, sy] = worldToScreen(vp, px, py);

    if (sx > 12 && sx < width - 12 && sy > 12 && sy < height - 54) {
      // Glowing trail behind projectile
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 134, 47, 0.58)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const trailSteps = 14;
      for (let i = 0; i <= trailSteps; i++) {
        const backT = Math.max(0, cycle - (i / trailSteps) * 0.14);
        const tx = d.h - span + backT * (2 * span);
        const ty = evalY(tx);
        const [tsx, tsy] = worldToScreen(vp, tx, ty);
        if (i === 0) ctx.moveTo(tsx, tsy);
        else ctx.lineTo(tsx, tsy);
      }
      ctx.stroke();
      ctx.restore();

      drawGlowingDot(ctx, sx, sy, MANIM_COLORS.orange, 6.5, true);

      // Velocity tangent vector
      const slope = 2 * d.a * (px - d.h);
      const len = Math.hypot(1, slope) || 1;
      const vxDir = (1 / len) * 0.85;
      const vyDir = (slope / len) * 0.85;
      drawVector(ctx, vp, [px, py], [px + vxDir, py + vyDir], {
        color: MANIM_COLORS.orange,
        lineWidth: 2,
        headLength: 9,
      });
    }
  }

  // 11. Interactive Draggable Handles: Vertex (h, k) & Width/Opening Handle (h+1, k+a)
  drawPointHandle(ctx, vp, widthHandlePos, {
    color: MANIM_COLORS.green,
    radius: activeHandle === 'width' ? 8 : 6.5,
    active: activeHandle === 'width' || hoveredHandle === 'width',
    label: `a = ${fmtNum(params.a, 2)}`,
    labelOffset: [42, params.a >= 0 ? -16 : 16],
  });

  drawPointHandle(ctx, vp, [d.h, d.k], {
    color: MANIM_COLORS.yellow,
    radius: activeHandle === 'vertex' ? 8.5 : 7,
    active: activeHandle === 'vertex' || hoveredHandle === 'vertex',
    label: `顶点 (${fmtNum(d.h, 1)}, ${fmtNum(d.k, 1)})`,
    labelOffset: [0, params.a >= 0 ? 24 : -24],
  });
}

function drawFocusAndDirectrix(
  ctx: CanvasRenderingContext2D,
  vp: Viewport2D,
  a: number,
  h: number,
  k: number,
  focusY: number,
  directrixY: number,
  timeSec: number,
): void {
  const [fx, fy] = worldToScreen(vp, h, focusY);
  const [, dirY] = worldToScreen(vp, 0, directrixY);

  // Directrix dashed horizontal line
  if (dirY > -40 && dirY < vp.height + 40) {
    ctx.save();
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.58)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([8, 5]);
    ctx.beginPath();
    ctx.moveTo(0, dirY);
    ctx.lineTo(vp.width, dirY);
    ctx.stroke();
    ctx.restore();
    drawMathBadge(ctx, `准线 y = ${fmtNum(directrixY, 2)}`, 86, clamp(dirY - 14, 22, vp.height - 64), MANIM_COLORS.pink);
  }

  // Incoming parallel rays reflecting off two symmetric points directly to Focus F
  const rayOffsets = [-1.4, 1.4];
  const pulse = 0.55 + 0.35 * Math.sin(timeSec * 3);
  for (const dx of rayOffsets) {
    const px = h + dx;
    const py = a * dx * dx + k;
    const [sx, sy] = worldToScreen(vp, px, py);
    const farY = a > 0 ? 0 : vp.height;

    ctx.save();
    ctx.strokeStyle = `rgba(247, 208, 96, ${0.42 * pulse + 0.2})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    // Parallel ray entering along axis direction
    ctx.moveTo(sx, farY);
    ctx.lineTo(sx, sy);
    // Reflected ray straight into focus F
    ctx.lineTo(fx, fy);
    ctx.stroke();

    // Equal-distance drop to directrix (pink subtle dashed segment)
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.45)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx, dirY);
    ctx.stroke();
    ctx.restore();

    drawGlowingDot(ctx, sx, sy, MANIM_COLORS.yellow, 3.8);
  }

  // Focus star point F
  if (fy > -40 && fy < vp.height + 40) {
    drawGlowingDot(ctx, fx, fy, MANIM_COLORS.yellow, 6.2, true);
    drawMathBadge(
      ctx,
      `焦点 F(${fmtNum(h, 1)}, ${fmtNum(focusY, 2)})`,
      clamp(fx + 68, 76, vp.width - 76),
      fy,
      MANIM_COLORS.yellow,
    );
  }
}

function drawGlowingDot(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  color: string,
  radius: number,
  withRing = false,
): void {
  ctx.save();
  if (withRing) {
    ctx.beginPath();
    ctx.arc(sx, sy, radius + 4.5, 0, Math.PI * 2);
    ctx.fillStyle = `${color}28`;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(sx, sy, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.strokeStyle = '#0B0E14';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}
