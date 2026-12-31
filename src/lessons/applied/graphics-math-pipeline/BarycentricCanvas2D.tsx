import React, { useCallback, useRef, useState } from 'react';
import type { Vec2 } from '@/engine/math/core';
import { clamp } from '@/engine/math/core';
import type { CanvasRenderInfo } from '@/engine/stage2d/CanvasStage2D';
import { CanvasStage2D } from '@/engine/stage2d/CanvasStage2D';
import type { Viewport2D } from '@/engine/stage2d/drawPrimitives';
import {
  clearCinemaCanvas,
  createViewport,
  drawCoordinateGrid,
  drawMathBadge,
  drawPointHandle,
  drawVector,
  screenToWorld,
  worldToScreen,
} from '@/engine/stage2d/drawPrimitives';
import { soundEngine } from '@/engine/audio/sound';

export type RasterVisualMode = 'cross-raster' | 'barycentric';

export interface BarycentricState {
  alpha: number;
  beta: number;
  gamma: number;
  crossAB: number;
  crossBC: number;
  crossCA: number;
  inside: boolean;
  mixedRgb: [number, number, number];
}

export interface BarycentricCanvas2DProps {
  vA: Vec2;
  vB: Vec2;
  vC: Vec2;
  probeP: Vec2;
  onChangeVertices: (next: { A: Vec2; B: Vec2; C: Vec2; P: Vec2 }) => void;
  visualMode: RasterVisualMode;
  pixelSize: number; // world units per raster pixel cell (e.g. 0.25 .. 0.55)
  showPixelGrid: boolean;
}

type DragTarget = 'A' | 'B' | 'C' | 'P' | null;

// Signature Manim vertex colors: A = Coral Red, B = Emerald Green, C = Bright Blue
export const COLOR_A = '#FC6255';
export const COLOR_B = '#83C167';
export const COLOR_C = '#58C4DD';
export const RGB_A: [number, number, number] = [252, 98, 85];
export const RGB_B: [number, number, number] = [131, 193, 103];
export const RGB_C: [number, number, number] = [88, 196, 221];

/** 2D cross product z-component: (u -> v) x (u -> w) */
export function cross2D(u: Vec2, v: Vec2, w: Vec2): number {
  return (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
}

export function computeBarycentric(A: Vec2, B: Vec2, C: Vec2, P: Vec2): BarycentricState {
  const area2 = cross2D(A, B, C);
  const cAB = cross2D(A, B, P);
  const cBC = cross2D(B, C, P);
  const cCA = cross2D(C, A, P);

  if (Math.abs(area2) < 1e-6) {
    return {
      alpha: 0,
      beta: 0,
      gamma: 0,
      crossAB: cAB,
      crossBC: cBC,
      crossCA: cCA,
      inside: false,
      mixedRgb: [120, 130, 145],
    };
  }

  // alpha opposite A (= S_PBC / S_ABC), beta opposite B (= S_PCA / S_ABC), gamma opposite C (= S_PAB / S_ABC)
  const alpha = cBC / area2;
  const beta = cCA / area2;
  const gamma = cAB / area2;
  const eps = -1e-4;
  const inside = alpha >= eps && beta >= eps && gamma >= eps;

  const r = clamp(Math.round(alpha * RGB_A[0] + beta * RGB_B[0] + gamma * RGB_C[0]), 0, 255);
  const g = clamp(Math.round(alpha * RGB_A[1] + beta * RGB_B[1] + gamma * RGB_C[1]), 0, 255);
  const b = clamp(Math.round(alpha * RGB_A[2] + beta * RGB_B[2] + gamma * RGB_C[2]), 0, 255);

  return {
    alpha,
    beta,
    gamma,
    crossAB: cAB,
    crossBC: cBC,
    crossCA: cCA,
    inside,
    mixedRgb: [r, g, b],
  };
}

function getViewport(width: number, height: number): Viewport2D {
  return createViewport(width, height, 10.6, [0, 0.1]);
}

export const BarycentricCanvas2D: React.FC<BarycentricCanvas2DProps> = ({
  vA,
  vB,
  vC,
  probeP,
  onChangeVertices,
  visualMode,
  pixelSize,
  showPixelGrid,
}) => {
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);
  const [hoverTarget, setHoverTarget] = useState<DragTarget>(null);
  const dragRef = useRef<DragTarget>(null);
  dragRef.current = dragTarget;
  const lastInsideRef = useRef<boolean>(true);

  const propsRef = useRef({
    vA,
    vB,
    vC,
    probeP,
    visualMode,
    pixelSize,
    showPixelGrid,
    dragTarget,
    hoverTarget,
  });
  propsRef.current = {
    vA,
    vB,
    vC,
    probeP,
    visualMode,
    pixelSize,
    showPixelGrid,
    dragTarget,
    hoverTarget,
  };

  const handleRender = useCallback((info: CanvasRenderInfo) => {
    const { ctx, width, height } = info;
    const st = propsRef.current;
    const vp = getViewport(width, height);
    const { vA: A, vB: B, vC: C, probeP: P } = st;
    const bary = computeBarycentric(A, B, C, P);
    const windingSign = cross2D(A, B, C) >= 0 ? 1 : -1;

    // 1. Cinema backdrop & subtle grid
    clearCinemaCanvas(ctx, width, height);
    drawCoordinateGrid(ctx, vp, {
      opacity: 0.28,
      showNumbers: true,
      xLabel: 'x (屏幕横坐标)',
      yLabel: 'y (屏幕纵坐标)',
    });

    // 2. Rasterized Pixel Grid inside the bounding box of the triangle (plus padding)
    if (st.showPixelGrid) {
      const cell = Math.max(0.18, st.pixelSize);
      const minX = Math.floor((Math.min(A[0], B[0], C[0], P[0]) - cell) / cell) * cell;
      const maxX = Math.ceil((Math.max(A[0], B[0], C[0], P[0]) + cell) / cell) * cell;
      const minY = Math.floor((Math.min(A[1], B[1], C[1], P[1]) - cell) / cell) * cell;
      const maxY = Math.ceil((Math.max(A[1], B[1], C[1], P[1]) + cell) / cell) * cell;

      const cellPx = cell * vp.scale;
      const probeCellX = Math.floor(P[0] / cell) * cell;
      const probeCellY = Math.floor(P[1] / cell) * cell;

      ctx.save();
      for (let gx = minX; gx <= maxX; gx += cell) {
        for (let gy = minY; gy <= maxY; gy += cell) {
          const cx = gx + cell * 0.5;
          const cy = gy + cell * 0.5;
          const cellBary = computeBarycentric(A, B, C, [cx, cy]);
          const [sx, syTop] = worldToScreen(vp, gx, gy + cell);
          const isProbeCell =
            Math.abs(gx - probeCellX) < cell * 0.25 && Math.abs(gy - probeCellY) < cell * 0.25;

          if (cellBary.inside) {
            const [r, g, b] = cellBary.mixedRgb;
            const fillAlpha = st.visualMode === 'barycentric' ? 0.42 : 0.74;
            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${fillAlpha})`;
            ctx.fillRect(sx + 0.6, syTop + 0.6, Math.max(1, cellPx - 1.2), Math.max(1, cellPx - 1.2));

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.lineWidth = 0.7;
            ctx.strokeRect(sx + 0.5, syTop + 0.5, cellPx - 1, cellPx - 1);

            // Pixel sample center dot in raster mode
            if (st.visualMode === 'cross-raster' && cellPx >= 12) {
              ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
              ctx.beginPath();
              ctx.arc(sx + cellPx * 0.5, syTop + cellPx * 0.5, 1.5, 0, Math.PI * 2);
              ctx.fill();
            }
          } else {
            // Unlit pixel grid outline
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
            ctx.lineWidth = 0.6;
            ctx.strokeRect(sx, syTop, cellPx, cellPx);
          }

          if (isProbeCell) {
            ctx.strokeStyle = bary.inside ? '#F7D060' : '#FC6255';
            ctx.lineWidth = 2.2;
            ctx.strokeRect(sx + 1, syTop + 1, cellPx - 2, cellPx - 2);
          }
        }
      }
      ctx.restore();
    }

    const sA = worldToScreen(vp, A[0], A[1]);
    const sB = worldToScreen(vp, B[0], B[1]);
    const sC = worldToScreen(vp, C[0], C[1]);
    const sP = worldToScreen(vp, P[0], P[1]);

    // 3. Barycentric Sub-Triangle Area Decomposition Overlay
    if (st.visualMode === 'barycentric') {
      const subTris: Array<{
        pts: [Vec2, Vec2, Vec2];
        color: string;
        label: string;
        val: number;
      }> = [
        { pts: [sP, sB, sC], color: COLOR_A, label: 'α', val: bary.alpha },
        { pts: [sP, sC, sA], color: COLOR_B, label: 'β', val: bary.beta },
        { pts: [sP, sA, sB], color: COLOR_C, label: 'γ', val: bary.gamma },
      ];

      ctx.save();
      for (const sub of subTris) {
        ctx.beginPath();
        ctx.moveTo(sub.pts[0][0], sub.pts[0][1]);
        ctx.lineTo(sub.pts[1][0], sub.pts[1][1]);
        ctx.lineTo(sub.pts[2][0], sub.pts[2][1]);
        ctx.closePath();

        if (bary.inside) {
          ctx.fillStyle = `${sub.color}36`;
          ctx.fill();
        }
        ctx.strokeStyle = `${sub.color}CC`;
        ctx.lineWidth = 1.6;
        ctx.setLineDash(bary.inside ? [] : [5, 4]);
        ctx.stroke();
      }
      ctx.restore();

      // Draw sub-triangle area labels at centroids
      for (const sub of subTris) {
        const cx = (sub.pts[0][0] + sub.pts[1][0] + sub.pts[2][0]) / 3;
        const cy = (sub.pts[0][1] + sub.pts[1][1] + sub.pts[2][1]) / 3;
        const pct = (sub.val * 100).toFixed(0);
        drawMathBadge(ctx, `${sub.label} = ${pct}%`, cx, cy, sub.color);
      }
    }

    // 4. Triangle Outline & Directed Edge Vectors
    if (st.visualMode === 'cross-raster') {
      // Directed edges AB, BC, CA
      drawVector(ctx, vp, A, B, { color: '#E2E8F0', lineWidth: 2.5, headLength: 13 });
      drawVector(ctx, vp, B, C, { color: '#E2E8F0', lineWidth: 2.5, headLength: 13 });
      drawVector(ctx, vp, C, A, { color: '#E2E8F0', lineWidth: 2.5, headLength: 13 });

      // Dashed probe vectors AP, BP, CP
      drawVector(ctx, vp, A, P, { color: '#F7D060AA', lineWidth: 1.8, headLength: 9, dashed: true });
      drawVector(ctx, vp, B, P, { color: '#F7D060AA', lineWidth: 1.8, headLength: 9, dashed: true });
      drawVector(ctx, vp, C, P, { color: '#F7D060AA', lineWidth: 1.8, headLength: 9, dashed: true });

      // Edge cross-product sign badges along edge midpoints
      const edges: Array<{
        from: Vec2;
        to: Vec2;
        name: string;
        crossVal: number;
      }> = [
        { from: A, to: B, name: 'AB×AP', crossVal: bary.crossAB },
        { from: B, to: C, name: 'BC×BP', crossVal: bary.crossBC },
        { from: C, to: A, name: 'CA×CP', crossVal: bary.crossCA },
      ];

      for (const e of edges) {
        const mx = (e.from[0] + e.to[0]) * 0.5;
        const my = (e.from[1] + e.to[1]) * 0.5;
        // Push badge slightly outward from triangle center
        const dx = e.to[0] - e.from[0];
        const dy = e.to[1] - e.from[1];
        const len = Math.hypot(dx, dy) || 1;
        const nx = (dy / len) * windingSign * 0.45;
        const ny = (-dx / len) * windingSign * 0.45;
        const [bx, by] = worldToScreen(vp, mx + nx, my + ny);

        const orientedVal = e.crossVal * windingSign;
        const pass = orientedVal >= -1e-3;
        const signStr = orientedVal >= 0 ? '+' : '';
        drawMathBadge(
          ctx,
          `${e.name}: ${signStr}${orientedVal.toFixed(1)} ${pass ? '✓' : '✗'}`,
          bx,
          by,
          pass ? '#83C167' : '#FC6255',
        );
      }
    } else {
      // Clean crisp triangle border in barycentric mode
      ctx.save();
      ctx.strokeStyle = 'rgba(238, 242, 248, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(sA[0], sA[1]);
      ctx.lineTo(sB[0], sB[1]);
      ctx.lineTo(sC[0], sC[1]);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // 5. Draggable Vertex Handles A, B, C
    drawPointHandle(ctx, vp, A, {
      color: COLOR_A,
      radius: 8,
      active: st.dragTarget === 'A' || st.hoverTarget === 'A',
      label: 'A (红)',
      labelOffset: [-28, 18],
    });
    drawPointHandle(ctx, vp, B, {
      color: COLOR_B,
      radius: 8,
      active: st.dragTarget === 'B' || st.hoverTarget === 'B',
      label: 'B (绿)',
      labelOffset: [28, 18],
    });
    drawPointHandle(ctx, vp, C, {
      color: COLOR_C,
      radius: 8,
      active: st.dragTarget === 'C' || st.hoverTarget === 'C',
      label: 'C (蓝)',
      labelOffset: [0, -24],
    });

    // 6. Draggable Probe Point P (colored with live mixed RGB when inside!)
    const mixedHex = `rgb(${bary.mixedRgb[0]}, ${bary.mixedRgb[1]}, ${bary.mixedRgb[2]})`;
    drawPointHandle(ctx, vp, P, {
      color: bary.inside ? '#F7D060' : '#FC6255',
      radius: 7.5,
      active: st.dragTarget === 'P' || st.hoverTarget === 'P',
      label: bary.inside ? 'P (内部 ✓)' : 'P (外部 ✗)',
      labelOffset: [0, -24],
    });

    // Inner live color preview dot right inside P
    if (bary.inside) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(sP[0], sP[1], 4.2, 0, Math.PI * 2);
      ctx.fillStyle = mixedHex;
      ctx.fill();
      ctx.restore();
    }
  }, []);

  const hitTest = useCallback((x: number, y: number, width: number, height: number): DragTarget => {
    const vp = getViewport(width, height);
    const st = propsRef.current;
    // Check P first so probe is always easy to grab even near vertices
    const targets: Array<{ id: Exclude<DragTarget, null>; pos: Vec2 }> = [
      { id: 'P', pos: st.probeP },
      { id: 'A', pos: st.vA },
      { id: 'B', pos: st.vB },
      { id: 'C', pos: st.vC },
    ];
    let best: DragTarget = null;
    let bestDist = 26;
    for (const t of targets) {
      const [sx, sy] = worldToScreen(vp, t.pos[0], t.pos[1]);
      const d = Math.hypot(x - sx, y - sy);
      if (d < bestDist) {
        bestDist = d;
        best = t.id;
      }
    }
    return best;
  }, []);

  const handlePointerDown = useCallback(
    (pos: {
      x: number;
      y: number;
      width: number;
      height: number;
      event: React.PointerEvent<HTMLCanvasElement>;
    }) => {
      const hit = hitTest(pos.x, pos.y, pos.width, pos.height);
      const vp = getViewport(pos.width, pos.height);
      const [wx, wy] = screenToWorld(vp, pos.x, pos.y);
      const st = propsRef.current;

      if (hit) {
        pos.event.currentTarget.setPointerCapture(pos.event.pointerId);
        setDragTarget(hit);
        soundEngine.playTick(hit === 'P' ? 860 : 660);
      } else {
        // Clicking anywhere on canvas teleports probe P right there and starts dragging P!
        pos.event.currentTarget.setPointerCapture(pos.event.pointerId);
        const clampedP: Vec2 = [clamp(wx, -4.8, 4.8), clamp(wy, -3.2, 3.2)];
        setDragTarget('P');
        onChangeVertices({ A: st.vA, B: st.vB, C: st.vC, P: clampedP });
        soundEngine.playTick(820);
      }
    },
    [hitTest, onChangeVertices],
  );

  const handlePointerMove = useCallback(
    (pos: {
      x: number;
      y: number;
      width: number;
      height: number;
      event: React.PointerEvent<HTMLCanvasElement>;
    }) => {
      const active = dragRef.current;
      if (!active) {
        const hovered = hitTest(pos.x, pos.y, pos.width, pos.height);
        setHoverTarget((prev) => (prev === hovered ? prev : hovered));
        return;
      }

      const vp = getViewport(pos.width, pos.height);
      const [rawX, rawY] = screenToWorld(vp, pos.x, pos.y);
      const wx = clamp(Number(rawX.toFixed(2)), -4.8, 4.8);
      const wy = clamp(Number(rawY.toFixed(2)), -3.2, 3.2);
      const st = propsRef.current;

      const next = {
        A: active === 'A' ? ([wx, wy] as Vec2) : st.vA,
        B: active === 'B' ? ([wx, wy] as Vec2) : st.vB,
        C: active === 'C' ? ([wx, wy] as Vec2) : st.vC,
        P: active === 'P' ? ([wx, wy] as Vec2) : st.probeP,
      };

      const nextBary = computeBarycentric(next.A, next.B, next.C, next.P);
      if (nextBary.inside !== lastInsideRef.current) {
        lastInsideRef.current = nextBary.inside;
        soundEngine.playTick(nextBary.inside ? 940 : 420);
      }

      onChangeVertices(next);
    },
    [hitTest, onChangeVertices],
  );

  const handlePointerUp = useCallback(
    (pos: {
      x: number;
      y: number;
      width: number;
      height: number;
      event: React.PointerEvent<HTMLCanvasElement>;
    }) => {
      if (dragRef.current) {
        try {
          pos.event.currentTarget.releasePointerCapture(pos.event.pointerId);
        } catch {
          // ignore
        }
        setDragTarget(null);
      }
    },
    [],
  );

  const liveBary = computeBarycentric(vA, vB, vC, probeP);
  const aPct = clamp(liveBary.alpha, 0, 1) * 100;
  const bPct = clamp(liveBary.beta, 0, 1) * 100;
  const cPct = clamp(liveBary.gamma, 0, 1) * 100;
  const swatchCss = `rgb(${liveBary.mixedRgb[0]}, ${liveBary.mixedRgb[1]}, ${liveBary.mixedRgb[2]})`;

  return (
    <div className="relative w-full h-full">
      <CanvasStage2D
        animate
        onRender={handleRender}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        cursor={dragTarget ? 'grabbing' : hoverTarget ? 'grab' : 'crosshair'}
      />

      {/* Top-Right Live Barycentric Color Mixer & Inside/Outside HUD */}
      <div className="pointer-events-none absolute top-3 right-3 z-10 w-60 rounded-xl border border-slate-700/70 bg-[#0B0E14]/88 p-2.5 text-[11px] backdrop-blur-md shadow-xl space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-300">
            {visualMode === 'cross-raster' ? '像素内外判定' : '重心坐标混色'}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
              liveBary.inside
                ? 'bg-[#83C167]/20 text-[#83C167]'
                : 'bg-[#FC6255]/20 text-[#FC6255]'
            }`}
          >
            {liveBary.inside ? 'INSIDE · 点亮' : 'OUTSIDE · 剔除'}
          </span>
        </div>

        {/* Live proportional alpha/beta/gamma mixing bar */}
        <div className="h-2.5 w-full rounded-full overflow-hidden bg-slate-800 flex">
          <div style={{ width: `${aPct}%`, backgroundColor: COLOR_A }} />
          <div style={{ width: `${bPct}%`, backgroundColor: COLOR_B }} />
          <div style={{ width: `${cPct}%`, backgroundColor: COLOR_C }} />
        </div>

        <div className="grid grid-cols-3 gap-1 font-mono text-[10px] text-center">
          <div className="rounded bg-slate-900/90 py-0.5 text-[#FC6255]">
            α={liveBary.alpha.toFixed(2)}
          </div>
          <div className="rounded bg-slate-900/90 py-0.5 text-[#83C167]">
            β={liveBary.beta.toFixed(2)}
          </div>
          <div className="rounded bg-slate-900/90 py-0.5 text-[#58C4DD]">
            γ={liveBary.gamma.toFixed(2)}
          </div>
        </div>

        {/* Resulting interpolated pixel color swatch */}
        <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-slate-800">
          <span className="text-slate-400">插值像素颜色</span>
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-200">
            <span
              className="inline-block w-3.5 h-3.5 rounded border border-white/30"
              style={{ backgroundColor: liveBary.inside ? swatchCss : '#1e293b' }}
            />
            {liveBary.inside
              ? `(${liveBary.mixedRgb[0]},${liveBary.mixedRgb[1]},${liveBary.mixedRgb[2]})`
              : '剔除 (透明)'}
          </div>
        </div>
      </div>
    </div>
  );
};
