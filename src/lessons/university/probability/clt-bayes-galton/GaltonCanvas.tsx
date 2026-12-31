import React, { useCallback, useEffect, useRef } from 'react';
import { CanvasStage2D, type CanvasRenderInfo } from '@/engine/stage2d/CanvasStage2D';
import { clearCinemaCanvas, drawMathBadge } from '@/engine/stage2d/drawPrimitives';
import { clamp, lerp, normalPdf } from '@/engine/math/core';
import { soundEngine } from '@/engine/audio/sound';
import { MANIM_COLORS } from '@/types/lesson';

export interface GaltonStats {
  total: number;
  sampleMean: number;
  sampleStd: number;
  activeBalls: number;
}

interface GaltonCanvasProps {
  rows: number;
  p: number;
  running: boolean;
  dropRate: number;
  showNormalCurve: boolean;
  showMeanStd: boolean;
  highlightSinglePath: boolean;
  burstSignal: number;
  clearSignal: number;
  onStatsChange?: (stats: GaltonStats) => void;
}

interface ActiveBall {
  id: number;
  row: number; // -1 = entering funnel -> peg(0,0); 0..rows-1 = bouncing from row r to r+1; rows = falling into bin
  col: number; // column at current row (0..row)
  nextCol: number; // target column at row + 1
  t: number; // 0..1 progress along current segment
  speed: number; // segments per second
  hueColor: string;
  path: Array<{ row: number; col: number }>;
}

const BALL_PALETTE = ['#58C4DD', '#7DD3FC', '#5CD0B3', '#F7D060', '#A78BFA'];

export const GaltonCanvas: React.FC<GaltonCanvasProps> = ({
  rows,
  p,
  running,
  dropRate,
  showNormalCurve,
  showMeanStd,
  highlightSinglePath,
  burstSignal,
  clearSignal,
  onStatsChange,
}) => {
  const rowsRef = useRef(rows);
  const pRef = useRef(p);
  const runningRef = useRef(running);
  const dropRateRef = useRef(dropRate);
  const showNormalRef = useRef(showNormalCurve);
  const showMeanStdRef = useRef(showMeanStd);
  const highlightPathRef = useRef(highlightSinglePath);
  const onStatsRef = useRef(onStatsChange);

  rowsRef.current = rows;
  pRef.current = p;
  runningRef.current = running;
  dropRateRef.current = dropRate;
  showNormalRef.current = showNormalCurve;
  showMeanStdRef.current = showMeanStd;
  highlightPathRef.current = highlightSinglePath;
  onStatsRef.current = onStatsChange;

  // Mutable simulation state stored in refs for silky 60fps without React re-renders
  const simRef = useRef({
    rows,
    bins: new Array<number>(rows + 1).fill(0),
    binFlash: new Array<number>(rows + 1).fill(0),
    pegGlow: [] as number[][],
    balls: [] as ActiveBall[],
    lastCompletedPath: [] as Array<{ row: number; col: number }>,
    lastCompletedBin: -1,
    totalLanded: 0,
    sumK: 0,
    sumK2: 0,
    spawnAccumulator: 0.92,
    pendingBurst: 0,
    nextBallId: 1,
    lastSoundMs: 0,
    lastStatsEmitMs: 0,
    normalAlpha: showNormalCurve ? 1 : 0,
    meanAlpha: showMeanStd ? 1 : 0,
  });

  const initPegGlow = (rCount: number): number[][] =>
    Array.from({ length: rCount }, (_, r) => new Array<number>(r + 1).fill(0));

  const resetSim = useCallback((rCount: number) => {
    const s = simRef.current;
    s.rows = rCount;
    s.bins = new Array<number>(rCount + 1).fill(0);
    s.binFlash = new Array<number>(rCount + 1).fill(0);
    s.pegGlow = initPegGlow(rCount);
    s.balls = [];
    s.lastCompletedPath = [];
    s.lastCompletedBin = -1;
    s.totalLanded = 0;
    s.sumK = 0;
    s.sumK2 = 0;
    s.spawnAccumulator = 0.92;
    s.pendingBurst = 0;
    onStatsRef.current?.({ total: 0, sampleMean: 0, sampleStd: 0, activeBalls: 0 });
  }, []);

  // Initialize pegGlow on mount / rows change
  useEffect(() => {
    resetSim(rows);
  }, [rows, resetSim]);

  // Handle Clear signal
  const prevClearRef = useRef(clearSignal);
  useEffect(() => {
    if (clearSignal !== prevClearRef.current) {
      prevClearRef.current = clearSignal;
      resetSim(rowsRef.current);
    }
  }, [clearSignal, resetSim]);

  // Handle Burst (+100 balls) signal
  const prevBurstRef = useRef(burstSignal);
  useEffect(() => {
    if (burstSignal !== prevBurstRef.current) {
      prevBurstRef.current = burstSignal;
      simRef.current.pendingBurst += 100;
    }
  }, [burstSignal]);

  const spawnBall = useCallback((fast: boolean) => {
    const s = simRef.current;
    const id = s.nextBallId++;
    const color = highlightPathRef.current
      ? MANIM_COLORS.yellow
      : BALL_PALETTE[id % BALL_PALETTE.length];
    s.balls.push({
      id,
      row: -1,
      col: 0,
      nextCol: 0,
      t: 0,
      speed: fast ? 7.8 + Math.random() * 1.8 : highlightPathRef.current ? 3.2 : 5.6 + Math.random() * 1.2,
      hueColor: color,
      path: [{ row: -1, col: 0 }],
    });
  }, []);

  const renderFrame = useCallback(
    ({ ctx, width, height, dtSec }: CanvasRenderInfo) => {
      const s = simRef.current;
      const rCount = s.rows;
      const curP = pRef.current;

      if (s.pegGlow.length !== rCount) {
        s.pegGlow = initPegGlow(rCount);
      }

      // Smooth fade for normal envelope and mean guide
      const fadeStep = 1 - Math.exp(-7 * dtSec);
      s.normalAlpha = lerp(s.normalAlpha, showNormalRef.current ? 1 : 0, fadeStep);
      s.meanAlpha = lerp(s.meanAlpha, showMeanStdRef.current ? 1 : 0, fadeStep);

      // Spawn continuous stream if running
      if (runningRef.current) {
        s.spawnAccumulator += dropRateRef.current * dtSec;
        const maxActive = highlightPathRef.current ? 3 : 220;
        while (s.spawnAccumulator >= 1) {
          s.spawnAccumulator -= 1;
          if (s.balls.length < maxActive) {
            spawnBall(false);
          }
        }
      }

      // Drain burst queue cleanly into animated cascade
      if (s.pendingBurst > 0) {
        const toSpawn = Math.min(s.pendingBurst, Math.max(2, Math.ceil(165 * dtSec)));
        for (let i = 0; i < toSpawn; i++) {
          if (s.balls.length < 280) {
            spawnBall(true);
          } else {
            // If already saturated visually, fast-tally into bins to maintain 60fps
            let k = 0;
            for (let step = 0; step < rCount; step++) {
              if (Math.random() < curP) k++;
            }
            s.bins[k] += 1;
            s.binFlash[k] = 0.8;
            s.totalLanded += 1;
            s.sumK += k;
            s.sumK2 += k * k;
          }
          s.pendingBurst -= 1;
        }
      }

      // Decay peg glows and bin flashes
      const decay = Math.exp(-5.5 * dtSec);
      for (let r = 0; r < rCount; r++) {
        const rowArr = s.pegGlow[r];
        for (let c = 0; c <= r; c++) {
          if (rowArr[c] > 0.005) rowArr[c] *= decay;
          else rowArr[c] = 0;
        }
      }
      for (let b = 0; b <= rCount; b++) {
        if (s.binFlash[b] > 0.005) s.binFlash[b] *= decay;
        else s.binFlash[b] = 0;
      }

      // Step active balls
      const nowMs = performance.now();
      const remaining: ActiveBall[] = [];
      for (let i = 0; i < s.balls.length; i++) {
        const ball = s.balls[i];
        ball.t += ball.speed * dtSec;

        while (ball.t >= 1) {
          ball.t -= 1;
          if (ball.row === -1) {
            // Reached top peg (0, 0)
            ball.row = 0;
            ball.col = 0;
            const goRight = Math.random() < curP ? 1 : 0;
            ball.nextCol = goRight;
            ball.path.push({ row: 0, col: 0 });
            if (s.pegGlow[0]) s.pegGlow[0][0] = 1;
            if (nowMs - s.lastSoundMs > 62) {
              soundEngine.playPegBounce(0.5);
              s.lastSoundMs = nowMs;
            }
          } else if (ball.row < rCount - 1) {
            ball.row += 1;
            ball.col = ball.nextCol;
            const goRight = Math.random() < curP ? 1 : 0;
            ball.nextCol = ball.col + goRight;
            ball.path.push({ row: ball.row, col: ball.col });
            if (s.pegGlow[ball.row]) s.pegGlow[ball.row][ball.col] = 1;
          } else if (ball.row === rCount - 1) {
            // Drop into final bin
            ball.row = rCount;
            ball.col = ball.nextCol;
            ball.path.push({ row: rCount, col: ball.col });
            ball.speed *= 1.45;
          } else {
            // Landed in bin!
            const k = clamp(ball.col, 0, rCount);
            s.bins[k] += 1;
            s.binFlash[k] = 1;
            s.totalLanded += 1;
            s.sumK += k;
            s.sumK2 += k * k;
            s.lastCompletedPath = ball.path;
            s.lastCompletedBin = k;
            if (nowMs - s.lastSoundMs > 55) {
              soundEngine.playPegBounce(k / Math.max(1, rCount));
              s.lastSoundMs = nowMs;
            }
            ball.row = rCount + 1; // mark finished
            break;
          }
        }

        if (ball.row <= rCount) {
          remaining.push(ball);
        }
      }
      s.balls = remaining;

      // Throttled stats emission (~10Hz)
      if (nowMs - s.lastStatsEmitMs > 100) {
        s.lastStatsEmitMs = nowMs;
        const n = s.totalLanded;
        const mean = n > 0 ? s.sumK / n : 0;
        const variance = n > 1 ? Math.max(0, s.sumK2 / n - mean * mean) : 0;
        onStatsRef.current?.({
          total: n,
          sampleMean: mean,
          sampleStd: Math.sqrt(variance),
          activeBalls: s.balls.length,
        });
      }

      // ==========================================
      // Rendering (Manim 3Blue1Brown Dark Cinema)
      // ==========================================
      clearCinemaCanvas(ctx, width, height);

      // Layout geometry with safe margins for top overlay and bottom subtitle
      const topPad = 68;
      const bottomPad = 76;
      const usableH = Math.max(220, height - topPad - bottomPad);
      const pegRegionTop = topPad + 16;
      const pegRegionH = usableH * 0.56;
      const histTop = pegRegionTop + pegRegionH + 14;
      const histBottom = height - bottomPad;
      const histH = Math.max(70, histBottom - histTop);

      const maxBoardW = Math.min(width - 64, 720);
      const spacingX = Math.min(maxBoardW / (rCount + 1.5), 42);
      const spacingY = pegRegionH / Math.max(1, rCount);
      const centerX = width * 0.5;

      const pegPos = (r: number, c: number): [number, number] => [
        centerX + (c - r * 0.5) * spacingX,
        pegRegionTop + r * spacingY,
      ];
      const binCenterX = (k: number): number => centerX + (k - rCount * 0.5) * spacingX;

      // Subtle funnel / emitter above peg (0,0)
      const [topPegX, topPegY] = pegPos(0, 0);
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(topPegX - 18, topPegY - 34);
      ctx.lineTo(topPegX - 7, topPegY - 14);
      ctx.moveTo(topPegX + 18, topPegY - 34);
      ctx.lineTo(topPegX + 7, topPegY - 14);
      ctx.stroke();

      // Subtle bias direction indicator at funnel when p != 0.5
      if (Math.abs(curP - 0.5) > 0.015) {
        const dir = curP > 0.5 ? 1 : -1;
        const mag = Math.abs(curP - 0.5) * 46;
        ctx.strokeStyle = MANIM_COLORS.yellow;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(topPegX, topPegY - 24);
        ctx.lineTo(topPegX + dir * mag, topPegY - 24);
        ctx.stroke();
        ctx.fillStyle = MANIM_COLORS.yellow;
        ctx.beginPath();
        ctx.moveTo(topPegX + dir * (mag + 6), topPegY - 24);
        ctx.lineTo(topPegX + dir * (mag - 2), topPegY - 28);
        ctx.lineTo(topPegX + dir * (mag - 2), topPegY - 20);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Draw Highlighted Single Path trail (Beat 1 showcase)
      if (highlightPathRef.current) {
        const activeTracked = s.balls[s.balls.length - 1];
        const trail = activeTracked && activeTracked.path.length > 1
          ? activeTracked.path
          : s.lastCompletedPath;
        if (trail.length > 1) {
          ctx.save();
          ctx.strokeStyle = 'rgba(247, 208, 96, 0.55)';
          ctx.lineWidth = 2.6;
          ctx.shadowColor = MANIM_COLORS.yellow;
          ctx.shadowBlur = 12;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.beginPath();
          trail.forEach((pt, idx) => {
            const [px, py] =
              pt.row === -1
                ? [topPegX, topPegY - 28]
                : pt.row === rCount
                  ? [binCenterX(pt.col), histTop + 6]
                  : pegPos(pt.row, pt.col);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
          ctx.restore();
        }
      }

      // Draw Peg Lattice
      const pegRadius = clamp(spacingX * 0.115, 2.5, 4.4);
      for (let r = 0; r < rCount; r++) {
        for (let c = 0; c <= r; c++) {
          const [px, py] = pegPos(r, c);
          const glow = s.pegGlow[r]?.[c] ?? 0;

          if (glow > 0.04) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(px, py, pegRadius + 5.5 * glow, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(247, 208, 96, ${0.38 * glow})`;
            ctx.fill();
            ctx.restore();
          }

          ctx.beginPath();
          ctx.arc(px, py, pegRadius, 0, Math.PI * 2);
          ctx.fillStyle =
            glow > 0.15
              ? `rgba(247, 208, 96, ${0.65 + 0.35 * glow})`
              : 'rgba(186, 204, 226, 0.72)';
          ctx.fill();
        }
      }

      // Draw Histogram Bin Dividers & Baseline
      const boardLeft = binCenterX(0) - spacingX * 0.55;
      const boardRight = binCenterX(rCount) + spacingX * 0.55;

      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(boardLeft, histBottom);
      ctx.lineTo(boardRight, histBottom);
      ctx.stroke();

      // Thin bin wall dividers
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      for (let k = 0; k <= rCount + 1; k++) {
        const wallX = centerX + (k - (rCount + 1) * 0.5) * spacingX;
        ctx.beginPath();
        ctx.moveTo(wallX, histTop + 6);
        ctx.lineTo(wallX, histBottom);
        ctx.stroke();
      }
      ctx.restore();

      // Compute shared vertical scale for Histogram + Theoretical Gaussian Envelope
      const mu = rCount * curP;
      const sigma = Math.sqrt(Math.max(1e-4, rCount * curP * (1 - curP)));
      const peakPdf = normalPdf(mu, mu, sigma);
      const maxBinCount = Math.max(...s.bins, 0);
      const total = s.totalLanded;
      const expectedPeakCount = total > 0 ? total * peakPdf : 1;
      const scaleDenom =
        total > 0 ? Math.max(maxBinCount, expectedPeakCount * 1.06, 6) : 1;
      const barMaxH = histH - 12;

      // Draw Mean ± Std band & dashed vertical line
      if (s.meanAlpha > 0.02) {
        const muX = centerX + (mu - rCount * 0.5) * spacingX;
        const leftStdX = centerX + (mu - sigma - rCount * 0.5) * spacingX;
        const rightStdX = centerX + (mu + sigma - rCount * 0.5) * spacingX;

        ctx.save();
        ctx.globalAlpha = s.meanAlpha;
        // ±1 sigma shaded region
        ctx.fillStyle = 'rgba(247, 208, 96, 0.07)';
        ctx.fillRect(
          Math.max(boardLeft, leftStdX),
          histTop,
          Math.min(boardRight, rightStdX) - Math.max(boardLeft, leftStdX),
          histH,
        );
        // Mean vertical dashed line
        ctx.strokeStyle = 'rgba(247, 208, 96, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(muX, histTop - 4);
        ctx.lineTo(muX, histBottom);
        ctx.stroke();
        ctx.setLineDash([]);

        drawMathBadge(ctx, `μ = ${mu.toFixed(1)}`, muX, histTop - 13, MANIM_COLORS.yellow);
        ctx.restore();
      }

      // Draw Histogram Bars
      const barW = Math.max(6, spacingX * 0.76);
      for (let k = 0; k <= rCount; k++) {
        const count = s.bins[k];
        const bx = binCenterX(k);
        const flash = s.binFlash[k] ?? 0;

        if (count > 0) {
          const bh = Math.max(3, (count / scaleDenom) * barMaxH);
          const by = histBottom - bh;

          const grad = ctx.createLinearGradient(bx, by, bx, histBottom);
          grad.addColorStop(0, flash > 0.2 ? '#8BE9FD' : '#58C4DD');
          grad.addColorStop(1, 'rgba(35, 107, 142, 0.75)');

          ctx.save();
          if (flash > 0.15) {
            ctx.shadowColor = MANIM_COLORS.blue;
            ctx.shadowBlur = 14 * flash;
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(bx - barW / 2, by, barW, bh, [4, 4, 0, 0]);
          ctx.fill();

          // Glowing top cap
          ctx.fillStyle = flash > 0.2 ? '#F7D060' : 'rgba(186, 230, 253, 0.85)';
          ctx.fillRect(bx - barW / 2 + 1, by, barW - 2, 2);
          ctx.restore();

          // Tiny count label above bar if wide enough
          if (spacingX >= 24 && count > 0) {
            ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
            ctx.font = '10px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(String(count), bx, by - 3);
          }
        }

        // Bin index label below baseline
        if (spacingX >= 18 || k % 2 === 0) {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(String(k), bx, histBottom + 5);
        }
      }

      // Draw Gold Theoretical Normal Curve Envelope
      if (s.normalAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = s.normalAlpha;
        ctx.strokeStyle = MANIM_COLORS.yellow;
        ctx.lineWidth = 2.6;
        ctx.shadowColor = MANIM_COLORS.yellow;
        ctx.shadowBlur = 12;
        if (total === 0) {
          ctx.setLineDash([6, 5]);
        }

        ctx.beginPath();
        const curveSamples = 140;
        for (let i = 0; i <= curveSamples; i++) {
          const xVal = -0.6 + ((rCount + 1.2) * i) / curveSamples;
          const pdf = normalPdf(xVal, mu, sigma);
          const heightRatio =
            total > 0 ? (total * pdf) / scaleDenom : (pdf / peakPdf) * 0.82;
          const sx = centerX + (xVal - rCount * 0.5) * spacingX;
          const sy = histBottom - heightRatio * barMaxH;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Draw Active Falling Balls with Parabolic Bounce Arcs
      const ballRadius = clamp(spacingX * 0.16, 3.2, 5.4);
      const bounceLift = spacingY * 0.34;
      for (let i = 0; i < s.balls.length; i++) {
        const ball = s.balls[i];
        let x: number;
        let y: number;

        if (ball.row === -1) {
          x = topPegX;
          y = lerp(topPegY - 34, topPegY - ballRadius, ball.t * ball.t);
        } else if (ball.row < rCount) {
          const [x0, y0] = pegPos(ball.row, ball.col);
          const [x1, y1] =
            ball.row === rCount - 1
              ? [binCenterX(ball.nextCol), histTop + 6]
              : pegPos(ball.row + 1, ball.nextCol);
          const u = ball.t;
          x = lerp(x0, x1, u);
          // Smooth parabolic bounce: pop up slightly off peg, then accelerate down
          y = lerp(y0, y1, u * u) - bounceLift * 4 * u * (1 - u) * 0.45;
        } else {
          // Falling down inside the bin column toward top of bar
          const k = clamp(ball.col, 0, rCount);
          const curBarH = total > 0 ? (s.bins[k] / scaleDenom) * barMaxH : 0;
          x = binCenterX(k);
          y = lerp(histTop + 6, histBottom - curBarH - ballRadius, ball.t);
        }

        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, ballRadius, 0, Math.PI * 2);
        ctx.fillStyle = ball.hueColor;
        ctx.shadowColor = ball.hueColor;
        ctx.shadowBlur = highlightPathRef.current ? 14 : 7;
        ctx.fill();
        ctx.restore();
      }

      // Top-right HUD Pill (Live Sample Count & Theoretical vs Empirical Stats)
      const hudW = 192;
      const hudH = 82;
      const hudX = width - hudW - 14;
      const hudY = 14;
      ctx.save();
      ctx.fillStyle = 'rgba(11, 14, 20, 0.82)';
      ctx.strokeStyle = 'rgba(88, 196, 221, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(hudX, hudY, hudW, hudH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 11px "JetBrains Mono", "Noto Sans SC", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = MANIM_COLORS.muted;
      ctx.fillText('已落入弹珠 N =', hudX + 12, hudY + 11);
      ctx.fillStyle = MANIM_COLORS.blue;
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(String(total), hudX + hudW - 12, hudY + 9);

      ctx.font = '11px "JetBrains Mono", "Noto Sans SC", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = MANIM_COLORS.yellow;
      ctx.fillText(`理论 μ=${mu.toFixed(2)}  σ=${sigma.toFixed(2)}`, hudX + 12, hudY + 36);

      const empMean = total > 0 ? s.sumK / total : 0;
      const empStd = total > 1 ? Math.sqrt(Math.max(0, s.sumK2 / total - empMean * empMean)) : 0;
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(
        total > 0 ? `实测 x̄=${empMean.toFixed(2)}  s=${empStd.toFixed(2)}` : '实测 x̄=—     s=—',
        hudX + 12,
        hudY + 56,
      );
      ctx.restore();
    },
    [spawnBall],
  );

  return <CanvasStage2D onRender={renderFrame} animate />;
};
