import React, { useCallback, useRef } from 'react';
import type { Vec2 } from '@/engine/math/core';
import { clamp } from '@/engine/math/core';
import type { CanvasRenderInfo } from '@/engine/stage2d/CanvasStage2D';
import { CanvasStage2D } from '@/engine/stage2d/CanvasStage2D';
import {
  clearCinemaCanvas,
  createViewport,
  drawCoordinateGrid,
  drawMathBadge,
  drawPointHandle,
  screenToWorld,
  worldToScreen,
} from '@/engine/stage2d/drawPrimitives';
import { soundEngine } from '@/engine/audio/sound';
import { classifyFromEccentricity } from './conicMath';

interface OpticsCanvas2DProps {
  /** Eccentricity e in [0, 1.9]: 0=circle, (0,1)=ellipse, 1=parabola, >1=hyperbola. */
  eccentricity: number;
  /** Number of evenly-distributed background rays in the fan. */
  rayCount: number;
  /** Photon animation speed multiplier (0.2 .. 2.2). */
  speed: number;
  /** Interactive highlighted probe ray launch angle (degrees). */
  probeAngleDeg: number;
  /** Callback when user drags to aim the probe ray. */
  onProbeAngleChange: (deg: number) => void;
  /** Counter incremented when user clicks "Fire Burst" button to trigger a synchronized wavefront pulse. */
  burstNonce: number;
}

interface BurstWave {
  startTimeSec: number;
  rayAngles: number[];
}

interface RayGeometry {
  origin: Vec2;
  hit: Vec2;
  /** Reflected ray endpoint (F2 for ellipse, far right for parabola/hyperbola). */
  reflectedEnd: Vec2;
  /** Optional dashed virtual extension back to virtual focus (hyperbola). */
  virtualFocus?: Vec2;
  /** Unit surface normal pointing inward toward the active focus. */
  normalIn: Vec2;
  /** Unit tangent along the curve at the hit point. */
  tangent: Vec2;
  d1: number; // |origin -> hit|
  d2: number; // |hit -> reflectedEnd|
}

const ELLIPSE_A = 4.15;
const PARABOLA_P = 1.55;
const PARABOLA_XV = -3.1;
const HYPERBOLA_A = 1.55;

function reflectDir(d: Vec2, nIn: Vec2): Vec2 {
  const dot = d[0] * nIn[0] + d[1] * nIn[1];
  const rx = d[0] - 2 * dot * nIn[0];
  const ry = d[1] - 2 * dot * nIn[1];
  const len = Math.hypot(rx, ry) || 1;
  return [rx / len, ry / len];
}

function computeRay(e: number, angleRad: number): RayGeometry | null {
  const dx = Math.cos(angleRad);
  const dy = Math.sin(angleRad);
  const info = classifyFromEccentricity(e);

  // Circle or Ellipse (0 <= e < 1)
  if (info.kind === 'circle' || info.kind === 'ellipse') {
    const ecc = info.kind === 'circle' ? 0 : clamp(e, 0.02, 0.94);
    const a = ELLIPSE_A;
    const c = a * ecc;
    const b = a * Math.sqrt(Math.max(0.05, 1 - ecc * ecc));
    const f1: Vec2 = [-c, 0];
    const f2: Vec2 = [c, 0];

    // Exact polar distance from F1 = (-c, 0): r = (b^2 / a) / (1 - e * cos(angle))
    const r = (b * b) / (a * (1 - ecc * dx));
    const hit: Vec2 = [f1[0] + r * dx, f1[1] + r * dy];

    // Outward normal ~ (hx/a^2, hy/b^2) -> inward normal is opposite
    const nxRaw = -hit[0] / (a * a);
    const nyRaw = -hit[1] / (b * b);
    const nLen = Math.hypot(nxRaw, nyRaw) || 1;
    const normalIn: Vec2 = [nxRaw / nLen, nyRaw / nLen];
    const tangent: Vec2 = [-normalIn[1], normalIn[0]];

    const refDir = reflectDir([dx, dy], normalIn);
    // Exact distance from hit to F2 is 2a - r (verified along refDir!)
    const d2 = Math.max(0.01, 2 * a - r);
    const reflectedEnd: Vec2 = [hit[0] + refDir[0] * d2, hit[1] + refDir[1] * d2];
    // For tiny numeric drift, note reflectedEnd coincides with f2 to < 1e-12
    void f2;

    return {
      origin: f1,
      hit,
      reflectedEnd,
      normalIn,
      tangent,
      d1: r,
      d2,
    };
  }

  // Parabola (e == 1): y^2 = 4p(x - xv), focus at F = (xv + p, 0)
  if (info.kind === 'parabola') {
    const p = PARABOLA_P;
    const xv = PARABOLA_XV;
    const focus: Vec2 = [xv + p, 0];
    const denom = 1 - dx;
    if (denom < 0.14) return null; // shoots right out of the open mouth

    const r = (2 * p) / denom;
    const hit: Vec2 = [focus[0] + r * dx, focus[1] + r * dy];
    if (hit[0] > 5.2 || Math.abs(hit[1]) > 4.6) return null;

    // Gradient of y^2 - 4p(x - xv) = 0 is (-4p, 2y); inward toward focus is (+2p, -y)
    const nxRaw = 2 * p;
    const nyRaw = -hit[1];
    const nLen = Math.hypot(nxRaw, nyRaw) || 1;
    const normalIn: Vec2 = [nxRaw / nLen, nyRaw / nLen];
    const tangent: Vec2 = [-normalIn[1], normalIn[0]];

    const refDir = reflectDir([dx, dy], normalIn);
    // Target vertical wavefront plane at x = 6.2 so constant-speed photons align vertically!
    const targetX = 6.2;
    const d2 = Math.max(0.8, (targetX - hit[0]) / Math.max(0.2, refDir[0]));
    const reflectedEnd: Vec2 = [hit[0] + refDir[0] * d2, hit[1] + refDir[1] * d2];

    return {
      origin: focus,
      hit,
      reflectedEnd,
      normalIn,
      tangent,
      d1: r,
      d2,
    };
  }

  // Hyperbola (e > 1): x^2/a^2 - y^2/b^2 = 1
  // Source at F2 = (+c, 0), hits right branch (x >= a), reflects rightward diverging from virtual focus F1 = (-c, 0)
  const ecc = clamp(e, 1.08, 1.95);
  const a = HYPERBOLA_A;
  const c = a * ecc;
  const b = a * Math.sqrt(ecc * ecc - 1);
  const f1: Vec2 = [-c, 0];
  const f2: Vec2 = [c, 0];

  const denom = 1 - ecc * dx;
  if (denom <= 0.12) return null; // shoots outside asymptote cone

  const r = (b * b) / (a * denom);
  const hit: Vec2 = [f2[0] + r * dx, f2[1] + r * dy];
  if (hit[0] > 5.8 || Math.abs(hit[1]) > 4.6) return null;

  // Inward normal of right branch (toward F2) ~ (+x/a^2, -y/b^2)
  const nxRaw = hit[0] / (a * a);
  const nyRaw = -hit[1] / (b * b);
  const nLen = Math.hypot(nxRaw, nyRaw) || 1;
  const normalIn: Vec2 = [nxRaw / nLen, nyRaw / nLen];
  const tangent: Vec2 = [-normalIn[1], normalIn[0]];

  const refDir = reflectDir([dx, dy], normalIn);
  const d2 = 5.4;
  const reflectedEnd: Vec2 = [hit[0] + refDir[0] * d2, hit[1] + refDir[1] * d2];

  return {
    origin: f2,
    hit,
    reflectedEnd,
    virtualFocus: f1,
    normalIn,
    tangent,
    d1: r,
    d2,
  };
}

function getActiveSourceFocus(e: number): Vec2 {
  const info = classifyFromEccentricity(e);
  if (info.kind === 'circle') return [0, 0];
  if (info.kind === 'ellipse') return [-ELLIPSE_A * clamp(e, 0.02, 0.94), 0];
  if (info.kind === 'parabola') return [PARABOLA_XV + PARABOLA_P, 0];
  return [HYPERBOLA_A * clamp(e, 1.08, 1.95), 0];
}

export const OpticsCanvas2D: React.FC<OpticsCanvas2DProps> = ({
  eccentricity,
  rayCount,
  speed,
  probeAngleDeg,
  onProbeAngleChange,
  burstNonce,
}) => {
  const draggingRef = useRef(false);
  const lastBurstNonceRef = useRef(burstNonce);
  const burstsRef = useRef<BurstWave[]>([]);
  const lastTimeSecRef = useRef(0);

  const spawnBurst = useCallback((nowSec: number) => {
    const angles: number[] = [];
    const n = 28;
    for (let i = 0; i < n; i++) {
      angles.push(((2 * Math.PI * i) / n) + 0.07);
    }
    burstsRef.current = [
      ...burstsRef.current.filter((bw) => nowSec - bw.startTimeSec < 4.5),
      { startTimeSec: nowSec, rayAngles: angles },
    ];
    soundEngine.playTick(680);
  }, []);

  const updateAngleFromPointer = useCallback(
    (x: number, y: number, width: number, height: number) => {
      const vp = createViewport(width, height, 12.6, [0, 0]);
      const [wx, wy] = screenToWorld(vp, x, y);
      const src = getActiveSourceFocus(eccentricity);
      const rad = Math.atan2(wy - src[1], wx - src[0]);
      let deg = (rad * 180) / Math.PI;
      if (deg < 0) deg += 360;
      onProbeAngleChange(Math.round(deg));
    },
    [eccentricity, onProbeAngleChange],
  );

  const handlePointerDown = useCallback(
    (pos: { x: number; y: number; width: number; height: number; event: React.PointerEvent<HTMLCanvasElement> }) => {
      pos.event.currentTarget.setPointerCapture(pos.event.pointerId);
      draggingRef.current = true;
      updateAngleFromPointer(pos.x, pos.y, pos.width, pos.height);
      spawnBurst(lastTimeSecRef.current);
    },
    [spawnBurst, updateAngleFromPointer],
  );

  const handlePointerMove = useCallback(
    (pos: { x: number; y: number; width: number; height: number }) => {
      if (!draggingRef.current) return;
      updateAngleFromPointer(pos.x, pos.y, pos.width, pos.height);
    },
    [updateAngleFromPointer],
  );

  const handlePointerUp = useCallback(() => {
    draggingRef.current = false;
  }, []);

  const onRender = useCallback(
    ({ ctx, width, height, timeSec }: CanvasRenderInfo) => {
      lastTimeSecRef.current = timeSec;

      if (burstNonce !== lastBurstNonceRef.current) {
        lastBurstNonceRef.current = burstNonce;
        spawnBurst(timeSec);
      }

      clearCinemaCanvas(ctx, width, height);
      const vp = createViewport(width, height, 12.6, [0, 0]);
      drawCoordinateGrid(ctx, vp, { step: 1, opacity: 0.48, showNumbers: true, xLabel: 'x', yLabel: 'y' });

      const info = classifyFromEccentricity(eccentricity);
      const photonSpeed = 4.6 * speed; // world units / sec

      // =====================================================
      // 1. Draw Conic Mirror Curve + Auxiliary Geometry
      // =====================================================
      ctx.save();
      if (info.kind === 'circle' || info.kind === 'ellipse') {
        const ecc = info.kind === 'circle' ? 0 : clamp(eccentricity, 0.02, 0.94);
        const a = ELLIPSE_A;
        const b = a * Math.sqrt(Math.max(0.05, 1 - ecc * ecc));

        // Soft interior fill
        ctx.beginPath();
        for (let i = 0; i <= 180; i++) {
          const t = (2 * Math.PI * i) / 180;
          const [sx, sy] = worldToScreen(vp, a * Math.cos(t), b * Math.sin(t));
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fillStyle = `${info.color}0E`;
        ctx.fill();

        // Luminous mirror rim
        ctx.strokeStyle = info.color;
        ctx.lineWidth = 3.2;
        ctx.shadowColor = info.color;
        ctx.shadowBlur = 14;
        ctx.stroke();
      } else if (info.kind === 'parabola') {
        const p = PARABOLA_P;
        const xv = PARABOLA_XV;
        const directrixX = xv - p;

        // Directrix dashed line
        const [dxScreen] = worldToScreen(vp, directrixX, 0);
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = 'rgba(154, 114, 172, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(dxScreen, 0);
        ctx.lineTo(dxScreen, height);
        ctx.stroke();
        ctx.restore();
        drawMathBadge(ctx, '准线', dxScreen + 24, 34, '#9A72AC');

        // Parabola mirror dish: x = xv + y^2 / (4p)
        ctx.beginPath();
        const yMax = 5.4;
        for (let i = 0; i <= 160; i++) {
          const y = -yMax + (2 * yMax * i) / 160;
          const x = xv + (y * y) / (4 * p);
          const [sx, sy] = worldToScreen(vp, x, y);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.strokeStyle = info.color;
        ctx.lineWidth = 3.4;
        ctx.shadowColor = info.color;
        ctx.shadowBlur = 14;
        ctx.stroke();
      } else {
        // Hyperbola
        const ecc = clamp(eccentricity, 1.08, 1.95);
        const a = HYPERBOLA_A;
        const b = a * Math.sqrt(ecc * ecc - 1);

        // Dashed asymptotes y = +/- (b/a) x
        ctx.save();
        ctx.setLineDash([5, 6]);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 1.3;
        for (const sgn of [-1, 1]) {
          const [x1, y1] = worldToScreen(vp, -7, -7 * sgn * (b / a));
          const [x2, y2] = worldToScreen(vp, 7, 7 * sgn * (b / a));
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.restore();

        // Left branch (ghosted mirror) & Right branch (active mirror)
        for (const side of [-1, 1]) {
          ctx.beginPath();
          const tMax = 1.9;
          for (let i = 0; i <= 140; i++) {
            const t = -tMax + (2 * tMax * i) / 140;
            const x = side * a * Math.cosh(t);
            const y = b * Math.sinh(t);
            const [sx, sy] = worldToScreen(vp, x, y);
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          }
          ctx.strokeStyle = side === 1 ? info.color : `${info.color}66`;
          ctx.lineWidth = side === 1 ? 3.4 : 2.0;
          ctx.shadowColor = info.color;
          ctx.shadowBlur = side === 1 ? 14 : 4;
          ctx.stroke();
        }
      }
      ctx.restore();

      // =====================================================
      // 2. Continuous Fan of Laser Rays + Animated Photons
      // =====================================================
      const rays: RayGeometry[] = [];
      for (let i = 0; i < rayCount; i++) {
        const angle =
          info.kind === 'parabola'
            ? (Math.PI * 0.24) + ((Math.PI * 1.52) * i) / Math.max(1, rayCount - 1)
            : info.kind === 'hyperbola'
              ? (Math.PI * 0.52) + ((Math.PI * 0.96) * i) / Math.max(1, rayCount - 1)
              : (2 * Math.PI * i) / rayCount + 0.12;
        const ray = computeRay(eccentricity, angle);
        if (ray) rays.push(ray);
      }

      // Synchronized cycle distance so ellipse photons implode simultaneously at F2
      // and parabola photons form a flat vertical wavefront!
      const cycleDist =
        info.kind === 'circle' || info.kind === 'ellipse'
          ? 2 * ELLIPSE_A
          : info.kind === 'parabola'
            ? 6.2 - (PARABOLA_XV - PARABOLA_P) // constant optical path from F to x = 6.2!
            : 8.4;

      const phaseDist = (timeSec * photonSpeed) % cycleDist;

      ctx.save();
      for (const ray of rays) {
        const [ox, oy] = worldToScreen(vp, ray.origin[0], ray.origin[1]);
        const [hx, hy] = worldToScreen(vp, ray.hit[0], ray.hit[1]);
        const [ex, ey] = worldToScreen(vp, ray.reflectedEnd[0], ray.reflectedEnd[1]);

        // Incident beam (warm amber)
        ctx.strokeStyle = 'rgba(247, 208, 96, 0.26)';
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        // Reflected beam (luminous cyan-emerald)
        ctx.strokeStyle =
          info.kind === 'hyperbola'
            ? 'rgba(252, 98, 85, 0.34)'
            : 'rgba(88, 196, 221, 0.34)';
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Virtual focus dashed extension for hyperbola
        if (ray.virtualFocus) {
          const [vx, vy] = worldToScreen(vp, ray.virtualFocus[0], ray.virtualFocus[1]);
          ctx.save();
          ctx.setLineDash([4, 5]);
          ctx.strokeStyle = 'rgba(131, 193, 103, 0.22)';
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.moveTo(vx, vy);
          ctx.lineTo(hx, hy);
          ctx.stroke();
          ctx.restore();
        }

        // Hit spark dot
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.beginPath();
        ctx.arc(hx, hy, 2.2, 0, Math.PI * 2);
        ctx.fill();

        // Traveling synchronized photon along the ray
        const total = ray.d1 + ray.d2;
        if (phaseDist <= total) {
          let px: number;
          let py: number;
          let pColor: string;
          if (phaseDist <= ray.d1) {
            const t = phaseDist / ray.d1;
            px = ray.origin[0] + (ray.hit[0] - ray.origin[0]) * t;
            py = ray.origin[1] + (ray.hit[1] - ray.origin[1]) * t;
            pColor = '#F7D060';
          } else {
            const t = (phaseDist - ray.d1) / ray.d2;
            px = ray.hit[0] + (ray.reflectedEnd[0] - ray.hit[0]) * t;
            py = ray.hit[1] + (ray.reflectedEnd[1] - ray.hit[1]) * t;
            pColor = info.kind === 'hyperbola' ? '#FF8A7A' : '#58C4DD';
          }
          const [spx, spy] = worldToScreen(vp, px, py);
          ctx.save();
          ctx.shadowColor = pColor;
          ctx.shadowBlur = 10;
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(spx, spy, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = pColor;
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();

      // =====================================================
      // 3. User-Triggered Synchronized Burst Wavefronts
      // =====================================================
      burstsRef.current = burstsRef.current.filter((bw) => {
        const dist = (timeSec - bw.startTimeSec) * photonSpeed * 1.15;
        return dist < cycleDist + 1.5;
      });

      for (const bw of burstsRef.current) {
        const dist = (timeSec - bw.startTimeSec) * photonSpeed * 1.15;
        ctx.save();
        for (const aRad of bw.rayAngles) {
          const ray = computeRay(eccentricity, aRad);
          if (!ray) continue;
          const total = ray.d1 + ray.d2;
          if (dist > total) continue;

          let px: number;
          let py: number;
          let col: string;
          if (dist <= ray.d1) {
            const t = dist / ray.d1;
            px = ray.origin[0] + (ray.hit[0] - ray.origin[0]) * t;
            py = ray.origin[1] + (ray.hit[1] - ray.origin[1]) * t;
            col = '#FFE066';
          } else {
            const t = (dist - ray.d1) / ray.d2;
            px = ray.hit[0] + (ray.reflectedEnd[0] - ray.hit[0]) * t;
            py = ray.hit[1] + (ray.reflectedEnd[1] - ray.hit[1]) * t;
            col = '#5CD0B3';
          }
          const [spx, spy] = worldToScreen(vp, px, py);
          ctx.shadowColor = col;
          ctx.shadowBlur = 12;
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(spx, spy, 4.0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // =====================================================
      // 4. Highlighted Interactive Probe Ray (with Tangent & Normal)
      // =====================================================
      const probeRay = computeRay(eccentricity, (probeAngleDeg * Math.PI) / 180);
      if (probeRay) {
        const [ox, oy] = worldToScreen(vp, probeRay.origin[0], probeRay.origin[1]);
        const [hx, hy] = worldToScreen(vp, probeRay.hit[0], probeRay.hit[1]);
        const [ex, ey] = worldToScreen(vp, probeRay.reflectedEnd[0], probeRay.reflectedEnd[1]);

        ctx.save();
        // Tangent line at hit point P
        const tLen = 1.65;
        const [tx1, ty1] = worldToScreen(
          vp,
          probeRay.hit[0] - probeRay.tangent[0] * tLen,
          probeRay.hit[1] - probeRay.tangent[1] * tLen,
        );
        const [tx2, ty2] = worldToScreen(
          vp,
          probeRay.hit[0] + probeRay.tangent[0] * tLen,
          probeRay.hit[1] + probeRay.tangent[1] * tLen,
        );
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tx1, ty1);
        ctx.lineTo(tx2, ty2);
        ctx.stroke();

        // Normal line at hit point P
        const nLen = 1.15;
        const [nx2, ny2] = worldToScreen(
          vp,
          probeRay.hit[0] + probeRay.normalIn[0] * nLen,
          probeRay.hit[1] + probeRay.normalIn[1] * nLen,
        );
        ctx.strokeStyle = '#9A72AC';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(nx2, ny2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Virtual extension for hyperbola probe ray
        if (probeRay.virtualFocus) {
          const [vx, vy] = worldToScreen(vp, probeRay.virtualFocus[0], probeRay.virtualFocus[1]);
          ctx.setLineDash([6, 5]);
          ctx.strokeStyle = '#83C167';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(vx, vy);
          ctx.lineTo(hx, hy);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Bright incident laser
        ctx.shadowColor = '#F7D060';
        ctx.shadowBlur = 14;
        ctx.strokeStyle = '#FFE066';
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        // Bright reflected laser
        ctx.shadowColor = '#58C4DD';
        ctx.shadowBlur = 14;
        ctx.strokeStyle = '#58C4DD';
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.restore();

        // Hit point P marker
        drawPointHandle(ctx, vp, probeRay.hit, {
          color: '#FFFFFF',
          radius: 5,
          label: 'P (∠i = ∠r)',
          labelOffset: [16, -18],
        });
      }

      // =====================================================
      // 5. Foci Markers & Convergence Flash
      // =====================================================
      if (info.kind === 'circle') {
        drawPointHandle(ctx, vp, [0, 0], {
          color: '#83C167',
          radius: 7,
          active: true,
          label: 'O (F₁ = F₂)',
          labelOffset: [0, -24],
        });
      } else if (info.kind === 'ellipse') {
        const c = ELLIPSE_A * clamp(eccentricity, 0.02, 0.94);
        // Subtle convergence flash at F2 when synchronized wavefront arrives
        const arriveDelta = Math.min(Math.abs(phaseDist - cycleDist), phaseDist);
        if (arriveDelta < 0.55) {
          const strength = 1 - arriveDelta / 0.55;
          const [fx2, fy2] = worldToScreen(vp, c, 0);
          ctx.save();
          ctx.beginPath();
          ctx.arc(fx2, fy2, 10 + 22 * (1 - strength), 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(88, 196, 221, ${strength * 0.85})`;
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.restore();
        }
        drawPointHandle(ctx, vp, [-c, 0], {
          color: '#F7D060',
          radius: 7,
          active: true,
          label: 'F₁ 发射源',
          labelOffset: [0, 24],
        });
        drawPointHandle(ctx, vp, [c, 0], {
          color: '#58C4DD',
          radius: 7,
          active: true,
          label: 'F₂ 100%汇聚',
          labelOffset: [0, 24],
        });
      } else if (info.kind === 'parabola') {
        drawPointHandle(ctx, vp, [PARABOLA_XV + PARABOLA_P, 0], {
          color: '#F7D060',
          radius: 7,
          active: true,
          label: 'F 焦点光源',
          labelOffset: [0, 24],
        });
      } else {
        const c = HYPERBOLA_A * clamp(eccentricity, 1.08, 1.95);
        drawPointHandle(ctx, vp, [-c, 0], {
          color: '#83C167',
          radius: 7,
          label: 'F₁ 虚焦点',
          labelOffset: [0, 24],
        });
        drawPointHandle(ctx, vp, [c, 0], {
          color: '#F7D060',
          radius: 7,
          active: true,
          label: 'F₂ 发射源',
          labelOffset: [0, 24],
        });
      }

      // =====================================================
      // 6. Top-Right Optical Invariant HUD
      // =====================================================
      const hudText =
        info.kind === 'circle'
          ? `圆 · e = 0.00 · 所有光线原路返回圆心`
          : info.kind === 'ellipse'
            ? `椭圆 · e = ${eccentricity.toFixed(2)} · |PF₁| + |PF₂| = 2a = ${(2 * ELLIPSE_A).toFixed(1)} (等时汇聚)`
            : info.kind === 'parabola'
              ? `抛物线 · e = 1.00 · 焦点光束 ⟶ 完美平行光`
              : `双曲线 · e = ${eccentricity.toFixed(2)} · |PF₁| − |PF₂| = 2a (似从虚焦点 F₁ 射出)`;

      ctx.save();
      ctx.font = '600 12px "JetBrains Mono", "Noto Sans SC", monospace';
      const hudW = ctx.measureText(hudText).width + 14;
      ctx.restore();
      drawMathBadge(ctx, hudText, Math.max(hudW / 2 + 12, width - hudW / 2 - 14), 26, info.color);
    },
    [burstNonce, eccentricity, probeAngleDeg, rayCount, spawnBurst, speed],
  );

  return (
    <CanvasStage2D
      onRender={onRender}
      animate
      cursor="crosshair"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    />
  );
};
