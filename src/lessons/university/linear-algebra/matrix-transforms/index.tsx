import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Compass,
  Layers,
  Play,
  Sparkles,
  Square,
  Zap,
} from 'lucide-react';
import { CinemaPlayer } from '@/components/CinemaPlayer';
import { useLearning } from '@/context/LearningContext';
import { soundEngine } from '@/engine/audio/sound';
import { useDirector } from '@/engine/director/useDirector';
import { InteractiveMatrix2x2 } from '@/engine/formula/MathTex';
import type { Mat2, Mat3, Vec2 } from '@/engine/math/core';
import {
  clamp,
  det2,
  det3,
  easeInOutCubic,
  eigen2x2,
  lerpMat2,
  mulMat2Vec2,
} from '@/engine/math/core';
import type { CanvasRenderInfo } from '@/engine/stage2d/CanvasStage2D';
import { CanvasStage2D } from '@/engine/stage2d/CanvasStage2D';
import type { Viewport2D } from '@/engine/stage2d/drawPrimitives';
import {
  clearCinemaCanvas,
  createViewport,
  drawCoordinateGrid,
  drawMathBadge,
  drawPointHandle,
  drawTransformedGrid,
  drawVector,
  screenToWorld,
  worldToScreen,
} from '@/engine/stage2d/drawPrimitives';
import { getLessonBySlug } from '@/lessons/registry';
import { MANIM_COLORS } from '@/types/lesson';
import {
  BEAT2_MATRIX,
  IDENTITY_2,
  LESSON_BEATS,
  PRESETS_2D,
  PRESETS_3D,
  rankMat2,
  rankMat3,
} from './presets';
import { TransformScene3D } from './TransformScene3D';

type ViewMode = '2D' | '3D';
type DragHandle = 'i' | 'j' | 'v' | null;

const DEFAULT_VEC: Vec2 = [1.5, 1.0];

function formatNum(n: number, digits = 2): string {
  const clean = Math.abs(n) < 1e-3 ? 0 : n;
  return clean.toFixed(digits);
}

const MatrixTransformsLesson: React.FC = () => {
  const meta = getLessonBySlug('matrix-transforms')!;
  const { markCompleted } = useLearning();

  // Interactive 2D & 3D Sandbox State
  const [viewMode, setViewMode] = useState<ViewMode>('2D');
  const [targetMat2, setTargetMat2] = useState<Mat2>(IDENTITY_2);
  const [vecV, setVecV] = useState<Vec2>(DEFAULT_VEC);
  const [showUnitSquare, setShowUnitSquare] = useState(false);
  const [showEigen, setShowEigen] = useState(false);

  // 3D preset state
  const [preset3DId, setPreset3DId] = useState<string>(PRESETS_3D[0].id);
  const activePreset3D = useMemo(
    () => PRESETS_3D.find((p) => p.id === preset3DId) ?? PRESETS_3D[0],
    [preset3DId],
  );
  const targetMat3: Mat3 = activePreset3D.matrix;

  // I -> A morph progress (0..1)
  const [morphT, setMorphT] = useState<number>(1);
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayTick, setReplayTick] = useState(0);
  const replayRafRef = useRef<number | null>(null);

  // Pointer dragging state for 2D canvas handles
  const [dragHandle, setDragHandle] = useState<DragHandle>(null);
  const [hoverHandle, setHoverHandle] = useState<DragHandle>(null);
  const dragHandleRef = useRef<DragHandle>(null);
  dragHandleRef.current = dragHandle;

  // Live interpolated 2D matrix stored in ref for 60fps silky Canvas rendering
  const liveMat2Ref = useRef<Mat2>([
    [1, 0],
    [0, 1],
  ]);
  const lastSnapSoundRef = useRef<string>('');

  const cancelReplay = useCallback(() => {
    if (replayRafRef.current !== null) {
      cancelAnimationFrame(replayRafRef.current);
      replayRafRef.current = null;
    }
    setIsReplaying(false);
  }, []);

  const playTransformReplay = useCallback(
    (durationMs = 1450) => {
      cancelReplay();
      liveMat2Ref.current = [
        [1, 0],
        [0, 1],
      ];
      setReplayTick((k) => k + 1);
      setMorphT(0);
      setIsReplaying(true);

      const start = performance.now();
      const step = (now: number) => {
        const raw = clamp((now - start) / durationMs, 0, 1);
        setMorphT(easeInOutCubic(raw));
        if (raw < 1) {
          replayRafRef.current = requestAnimationFrame(step);
        } else {
          replayRafRef.current = null;
          setIsReplaying(false);
        }
      };
      replayRafRef.current = requestAnimationFrame(step);
    },
    [cancelReplay],
  );

  useEffect(() => {
    return () => cancelReplay();
  }, [cancelReplay]);

  // Choreograph visual state transitions on beat changes
  const handleBeatChange = useCallback(
    (idx: number) => {
      cancelReplay();
      setMorphT(1);

      switch (idx) {
        case 0: // Beat 1: Standard basis & test vector
          setViewMode('2D');
          setTargetMat2(IDENTITY_2);
          setVecV([1.5, 1.0]);
          setShowUnitSquare(false);
          setShowEigen(false);
          break;
        case 1: // Beat 2: Linear transformation A = [[1.5, 0.8], [0.3, 1.2]]
          setViewMode('2D');
          setTargetMat2(BEAT2_MATRIX);
          setVecV([1.5, 1.0]);
          setShowUnitSquare(false);
          setShowEigen(false);
          break;
        case 2: // Beat 3: Determinant = area scaling factor
          setViewMode('2D');
          setTargetMat2(BEAT2_MATRIX);
          setShowUnitSquare(true);
          setShowEigen(false);
          break;
        case 3: // Beat 4: Negative det (flip) & zero det (collapse)
          setViewMode('2D');
          setTargetMat2(PRESETS_2D.find((p) => p.id === 'reflect')!.matrix);
          setShowUnitSquare(true);
          setShowEigen(false);
          break;
        case 4: // Beat 5: Eigenvalues & eigenvectors
          setViewMode('2D');
          setTargetMat2(PRESETS_2D.find((p) => p.id === 'eigen')!.matrix);
          setVecV([1.4, 0.9]);
          setShowUnitSquare(false);
          setShowEigen(true);
          break;
        case 5: // Beat 6: Ascend to 3D Linear Transform!
          setViewMode('3D');
          setPreset3DId('shear3d');
          playTransformReplay(1600);
          break;
        case 6: // Beat 7: Free exploration sandbox
          setViewMode('2D');
          setTargetMat2(BEAT2_MATRIX);
          setVecV([1.5, 1.0]);
          setShowUnitSquare(true);
          setShowEigen(true);
          break;
        default:
          break;
      }
    },
    [cancelReplay, playTransformReplay],
  );

  const director = useDirector(LESSON_BEATS, {
    onBeatChange: handleBeatChange,
    onComplete: () => markCompleted(meta.id),
  });

  // Reset sandbox to current beat's canonical state
  const handleResetSandbox = useCallback(() => {
    handleBeatChange(director.beatIndex);
  }, [director.beatIndex, handleBeatChange]);

  // Effective 2D matrix at current morphT (for UI readouts)
  const effectiveMat2 = useMemo(
    () => lerpMat2(IDENTITY_2, targetMat2, morphT),
    [targetMat2, morphT],
  );
  const det2Val = det2(effectiveMat2);
  const rank2Val = rankMat2(effectiveMat2);
  const eigenInfo = useMemo(() => eigen2x2(effectiveMat2), [effectiveMat2]);
  const transformedV = useMemo(
    () => mulMat2Vec2(effectiveMat2, vecV),
    [effectiveMat2, vecV],
  );

  // Refs read inside 60fps canvas render loop so the closure stays fresh without re-binding canvas
  const stateRef = useRef({
    targetMat2,
    morphT,
    vecV,
    showUnitSquare,
    showEigen,
    beatIndex: director.beatIndex,
    dragHandle,
    hoverHandle,
    isReplaying,
  });
  stateRef.current = {
    targetMat2,
    morphT,
    vecV,
    showUnitSquare,
    showEigen,
    beatIndex: director.beatIndex,
    dragHandle,
    hoverHandle,
    isReplaying,
  };

  const getViewport = (width: number, height: number): Viewport2D =>
    createViewport(width, height, 10.5, [0, 0]);

  // ==========================================
  // 2D Canvas 60fps Cinema Renderer
  // ==========================================
  const handleRender2D = useCallback((info: CanvasRenderInfo) => {
    const { ctx, width, height, dtSec, timeSec } = info;
    const st = stateRef.current;
    const vp = getViewport(width, height);

    // Smoothly approach goal matrix (instant when dragging a handle for zero-latency feel)
    const goal = lerpMat2(IDENTITY_2, st.targetMat2, st.morphT);
    const live = liveMat2Ref.current;
    const alpha = st.dragHandle !== null || st.isReplaying ? 1 : 1 - Math.exp(-9.5 * dtSec);
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        live[r][c] += (goal[r][c] - live[r][c]) * alpha;
      }
    }

    const M: Mat2 = [
      [live[0][0], live[0][1]],
      [live[1][0], live[1][1]],
    ];
    const det = det2(M);
    const iTip: Vec2 = [M[0][0], M[1][0]];
    const jTip: Vec2 = [M[0][1], M[1][1]];
    const vIn = st.vecV;
    const vOut = mulMat2Vec2(M, vIn);

    // 1. Background & faint static reference coordinate grid
    clearCinemaCanvas(ctx, width, height);
    drawCoordinateGrid(ctx, vp, {
      opacity: 0.36,
      showNumbers: true,
      xLabel: 'x',
      yLabel: 'y',
    });

    // 2. Original 1x1 unit square dashed outline when showing determinant parallelogram
    if (st.showUnitSquare) {
      const p0 = worldToScreen(vp, 0, 0);
      const p1 = worldToScreen(vp, 1, 0);
      const p2 = worldToScreen(vp, 1, 1);
      const p3 = worldToScreen(vp, 0, 1);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.32)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]);
      ctx.lineTo(p3[0], p3[1]);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // 3. Transformed warped grid + optional unit parallelogram
    drawTransformedGrid(ctx, vp, M, {
      range: 8,
      showUnitSquare: st.showUnitSquare,
      gridOpacity: 0.8,
    });

    // Floating determinant badge at center of transformed unit parallelogram
    if (st.showUnitSquare) {
      const cx = (iTip[0] + jTip[0]) * 0.5;
      const cy = (iTip[1] + jTip[1]) * 0.5;
      const [sx, sy] = worldToScreen(vp, cx, cy);
      const isZero = Math.abs(det) < 1e-2;
      const badgeColor = isZero || det < 0 ? MANIM_COLORS.red : MANIM_COLORS.yellow;
      const label = isZero
        ? 'det = 0.00 (降维坍塌)'
        : det < 0
          ? `det = ${formatNum(det)} (空间翻转)`
          : `面积 = ${formatNum(det)}`;
      drawMathBadge(ctx, label, sx, sy, badgeColor);
    }

    // 4. Optional Eigen-span Overlay
    let hitEigenLabel: string | null = null;
    if (st.showEigen) {
      const eig = eigen2x2(M);
      if (eig.hasRealEigenvalues && eig.pairs.length > 0) {
        const eigenColors = ['#F7D060', '#5CD0B3'];
        const vLen = Math.hypot(vIn[0], vIn[1]);

        eig.pairs.forEach((pair, idx) => {
          const color = eigenColors[idx % eigenColors.length];
          const [ux, uy] = pair.vector;
          const spanLen = 12;
          const sA = worldToScreen(vp, -ux * spanLen, -uy * spanLen);
          const sB = worldToScreen(vp, ux * spanLen, uy * spanLen);

          // Glowing infinite eigen-span dashed spine
          ctx.save();
          ctx.strokeStyle = `${color}AA`;
          ctx.lineWidth = 2.0;
          ctx.setLineDash([9, 6]);
          ctx.shadowColor = color;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.moveTo(sA[0], sA[1]);
          ctx.lineTo(sB[0], sB[1]);
          ctx.stroke();
          ctx.restore();

          // Unit eigenvector reference & stretched image λu
          drawVector(ctx, vp, [0, 0], [ux, uy], {
            color: `${color}88`,
            lineWidth: 2,
            headLength: 9,
            dashed: true,
          });
          const stretched: Vec2 = [ux * pair.lambda, uy * pair.lambda];
          if (Math.hypot(stretched[0], stretched[1]) > 0.06) {
            drawVector(ctx, vp, [0, 0], stretched, {
              color,
              lineWidth: 3.0,
              headLength: 12,
              glow: true,
            });
          }

          // Eigenvalue badge along the axis
          const badgeDist = Math.max(2.15, Math.min(3.5, Math.abs(pair.lambda) + 0.85));
          const signDir = pair.lambda < -0.05 ? -1 : 1;
          const [bx, by] = worldToScreen(vp, ux * badgeDist * signDir, uy * badgeDist * signDir);
          drawMathBadge(ctx, `λ${idx + 1} = ${formatNum(pair.lambda)}`, bx, by - 14, color);

          // Check if user aligned test vector v with this eigen-span!
          if (vLen > 0.25) {
            const cross = Math.abs((vIn[0] / vLen) * uy - (vIn[1] / vLen) * ux);
            if (cross < 0.055) {
              hitEigenLabel = `✨ 命中特征轴! Av = ${formatNum(pair.lambda)}·v`;
            }
          }
        });
      } else if (eig.complexPair) {
        // Complex eigenvalues: draw swirling rotational arc around origin
        const [ox, oy] = worldToScreen(vp, 0, 0);
        const radiusPx = vp.scale * 1.35;
        const rotAngle = (timeSec * 1.1) % (Math.PI * 2);
        ctx.save();
        ctx.strokeStyle = '#9A72AC';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([6, 5]);
        ctx.shadowColor = '#9A72AC';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(ox, oy, radiusPx, rotAngle, rotAngle + Math.PI * 1.45);
        ctx.stroke();
        ctx.restore();

        drawMathBadge(
          ctx,
          `复特征值 λ = ${formatNum(eig.complexPair.real)} ± ${formatNum(eig.complexPair.imag)}i（纯旋转无实特征轴）`,
          width * 0.5,
          height - 78,
          '#C084FC',
        );
      }
    }

    // 5. Linear combination decomposition lines: x(Aî) + y(Aĵ) = Av
    const scaledI: Vec2 = [vIn[0] * iTip[0], vIn[0] * iTip[1]];
    const scaledJ: Vec2 = [vIn[1] * jTip[0], vIn[1] * jTip[1]];
    const [sScaledI, sScaledJ, sVOut] = [
      worldToScreen(vp, scaledI[0], scaledI[1]),
      worldToScreen(vp, scaledJ[0], scaledJ[1]),
      worldToScreen(vp, vOut[0], vOut[1]),
    ];

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = 'rgba(247, 208, 96, 0.34)';
    ctx.beginPath();
    ctx.moveTo(sScaledI[0], sScaledI[1]);
    ctx.lineTo(sVOut[0], sVOut[1]);
    ctx.moveTo(sScaledJ[0], sScaledJ[1]);
    ctx.lineTo(sVOut[0], sVOut[1]);
    ctx.stroke();
    ctx.restore();

    // 6. Faint ghost original basis vectors (1,0) and (0,1)
    const isNearIdentity =
      Math.hypot(iTip[0] - 1, iTip[1]) < 0.05 && Math.hypot(jTip[0], jTip[1] - 1) < 0.05;
    if (!isNearIdentity) {
      drawVector(ctx, vp, [0, 0], [1, 0], {
        color: 'rgba(131, 193, 103, 0.28)',
        lineWidth: 1.8,
        headLength: 8,
        dashed: true,
      });
      drawVector(ctx, vp, [0, 0], [0, 1], {
        color: 'rgba(252, 98, 85, 0.28)',
        lineWidth: 1.8,
        headLength: 8,
        dashed: true,
      });
    }

    // 7. Original input vector v (faint dashed yellow) & transformed output Av (bright glowing yellow)
    const distVToAv = Math.hypot(vOut[0] - vIn[0], vOut[1] - vIn[1]);
    drawVector(ctx, vp, [0, 0], vIn, {
      color: 'rgba(247, 208, 96, 0.52)',
      lineWidth: 2.2,
      headLength: 10,
      dashed: true,
    });

    if (distVToAv > 0.08) {
      // Subtle connector trail from v to Av
      const [sVx, sVy] = worldToScreen(vp, vIn[0], vIn[1]);
      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = 'rgba(247, 208, 96, 0.36)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(sVx, sVy);
      ctx.lineTo(sVOut[0], sVOut[1]);
      ctx.stroke();
      ctx.restore();

      drawVector(ctx, vp, [0, 0], vOut, {
        color: MANIM_COLORS.yellow,
        lineWidth: 3.3,
        headLength: 13,
        glow: true,
        label: `Av (${formatNum(vOut[0], 1)}, ${formatNum(vOut[1], 1)})`,
        labelOffset: [16, -16],
      });
    }

    // Draggable handle on input vector v
    drawPointHandle(ctx, vp, vIn, {
      color: MANIM_COLORS.yellow,
      radius: 6.5,
      active: st.dragHandle === 'v' || st.hoverHandle === 'v',
      label: distVToAv <= 0.08 ? `v (${formatNum(vIn[0], 1)}, ${formatNum(vIn[1], 1)})` : 'v',
      labelOffset: [-18, -16],
    });

    if (hitEigenLabel) {
      drawMathBadge(ctx, hitEigenLabel, width * 0.5, height - 78, MANIM_COLORS.yellow);
    }

    // 8. Transformed Basis Vectors î (green) & ĵ (coral red) + Draggable Glowing Handles
    drawVector(ctx, vp, [0, 0], iTip, {
      color: MANIM_COLORS.green,
      lineWidth: 3.2,
      headLength: 13,
      glow: true,
    });
    drawPointHandle(ctx, vp, iTip, {
      color: MANIM_COLORS.green,
      radius: 7,
      active: st.dragHandle === 'i' || st.hoverHandle === 'i',
      label: `î (${formatNum(iTip[0], 1)}, ${formatNum(iTip[1], 1)})`,
      labelOffset: [18, 16],
    });

    drawVector(ctx, vp, [0, 0], jTip, {
      color: MANIM_COLORS.red,
      lineWidth: 3.2,
      headLength: 13,
      glow: true,
    });
    drawPointHandle(ctx, vp, jTip, {
      color: MANIM_COLORS.red,
      radius: 7,
      active: st.dragHandle === 'j' || st.hoverHandle === 'j',
      label: `ĵ (${formatNum(jTip[0], 1)}, ${formatNum(jTip[1], 1)})`,
      labelOffset: [-18, -16],
    });
  }, []);

  // ==========================================
  // 2D Pointer Hit-testing & Direct Dragging
  // ==========================================
  const hitTestHandle = useCallback(
    (x: number, y: number, width: number, height: number): DragHandle => {
      const vp = getViewport(width, height);
      const live = liveMat2Ref.current;
      const candidates: Array<{ id: Exclude<DragHandle, null>; pos: Vec2 }> = [
        { id: 'i', pos: [live[0][0], live[1][0]] },
        { id: 'j', pos: [live[0][1], live[1][1]] },
        { id: 'v', pos: stateRef.current.vecV },
      ];

      let best: DragHandle = null;
      let bestDist = 26;
      for (const c of candidates) {
        const [sx, sy] = worldToScreen(vp, c.pos[0], c.pos[1]);
        const d = Math.hypot(x - sx, y - sy);
        if (d < bestDist) {
          bestDist = d;
          best = c.id;
        }
      }
      return best;
    },
    [],
  );

  const handlePointerDown = useCallback(
    (pos: {
      x: number;
      y: number;
      width: number;
      height: number;
      event: React.PointerEvent<HTMLCanvasElement>;
    }) => {
      const hit = hitTestHandle(pos.x, pos.y, pos.width, pos.height);
      if (!hit) return;
      pos.event.currentTarget.setPointerCapture(pos.event.pointerId);
      setDragHandle(hit);
      if (hit === 'i' || hit === 'j') {
        cancelReplay();
        setMorphT(1);
      }
      soundEngine.playTick(680);
    },
    [cancelReplay, hitTestHandle],
  );

  const handlePointerMove = useCallback(
    (pos: {
      x: number;
      y: number;
      width: number;
      height: number;
      event: React.PointerEvent<HTMLCanvasElement>;
    }) => {
      const active = dragHandleRef.current;
      if (!active) {
        const hovered = hitTestHandle(pos.x, pos.y, pos.width, pos.height);
        setHoverHandle((prev) => (prev === hovered ? prev : hovered));
        return;
      }

      const vp = getViewport(pos.width, pos.height);
      const [rawX, rawY] = screenToWorld(vp, pos.x, pos.y);
      const step = pos.event.shiftKey ? 0.05 : 0.1;
      const wx = clamp(Math.round(rawX / step) * step, -3.2, 3.2);
      const wy = clamp(Math.round(rawY / step) * step, -3.0, 3.0);

      const snapKey = `${active}:${wx.toFixed(2)},${wy.toFixed(2)}`;
      if (snapKey !== lastSnapSoundRef.current) {
        lastSnapSoundRef.current = snapKey;
        soundEngine.playTick(active === 'i' ? 620 : active === 'j' ? 740 : 860);
      }

      if (active === 'i') {
        setTargetMat2((prev) => [
          [wx, prev[0][1]],
          [wy, prev[1][1]],
        ]);
      } else if (active === 'j') {
        setTargetMat2((prev) => [
          [prev[0][0], wx],
          [prev[1][0], wy],
        ]);
      } else if (active === 'v') {
        setVecV([wx, wy]);
      }
    },
    [hitTestHandle],
  );

  const handlePointerUp = useCallback(
    (pos: {
      x: number;
      y: number;
      width: number;
      height: number;
      event: React.PointerEvent<HTMLCanvasElement>;
    }) => {
      if (dragHandleRef.current) {
        try {
          pos.event.currentTarget.releasePointerCapture(pos.event.pointerId);
        } catch {
          // ignore if capture was already released
        }
        setDragHandle(null);
      }
    },
    [],
  );

  // ==========================================
  // Top Stage Overlay (2D/3D Switch + Replay)
  // ==========================================
  const stageTopOverlay = (
    <div className="flex items-center gap-1.5 rounded-full border border-slate-700/70 bg-[#0B0E14]/88 p-1 backdrop-blur-md shadow-xl">
      <button
        type="button"
        onClick={() => {
          soundEngine.playTick(700);
          setViewMode('2D');
        }}
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-all ${
          viewMode === '2D'
            ? 'bg-[#58C4DD] text-[#0B0E14] shadow-sm'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        <Square className="w-3 h-3" />
        2D 平面
      </button>
      <button
        type="button"
        onClick={() => {
          soundEngine.playTick(820);
          setViewMode('3D');
        }}
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-all ${
          viewMode === '3D'
            ? 'bg-[#58C4DD] text-[#0B0E14] shadow-sm'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        <Box className="w-3 h-3" />
        3D 空间
      </button>
      <button
        type="button"
        onClick={() => playTransformReplay(1450)}
        title="从单位矩阵 I 平滑播放到当前矩阵 A"
        className="inline-flex items-center gap-1 rounded-full border border-[#F7D060]/40 bg-[#F7D060]/12 px-2.5 py-1 text-xs font-medium text-[#F7D060] hover:bg-[#F7D060]/22 transition-colors"
      >
        <Play className="w-3 h-3 fill-current" />
        I→A
      </button>
    </div>
  );

  // ==========================================
  // Main Visual Stage (2D Canvas or 3D WebGL)
  // ==========================================
  const stageNode =
    viewMode === '2D' ? (
      <div className="relative w-full h-full">
        <CanvasStage2D
          animate
          onRender={handleRender2D}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          cursor={dragHandle ? 'grabbing' : hoverHandle ? 'grab' : 'default'}
        />

        {/* Compact Top-Right Live 2D Diagnostics Pill */}
        <div className="pointer-events-none absolute top-3 right-3 z-10 hidden sm:flex items-center gap-2 rounded-xl border border-slate-700/60 bg-[#0B0E14]/82 px-3 py-1.5 text-[11px] font-mono backdrop-blur-md shadow-lg">
          <span
            className={
              Math.abs(det2Val) < 1e-2
                ? 'text-[#FC6255] font-bold'
                : det2Val < 0
                  ? 'text-[#FC6255] font-semibold'
                  : 'text-[#F7D060] font-semibold'
            }
          >
            det = {formatNum(det2Val)}
          </span>
          <span className="text-slate-600">|</span>
          <span className="text-[#58C4DD]">Rank = {rank2Val}</span>
          <span className="text-slate-600">|</span>
          <span className="text-slate-300">t = {morphT.toFixed(2)}</span>
        </div>
      </div>
    ) : (
      <TransformScene3D
        targetMatrix={targetMat3}
        morphT={morphT}
        replayTick={replayTick}
        presetLabel={activePreset3D.label}
      />
    );

  // ==========================================
  // Interactive Sandbox Controls Panel
  // ==========================================
  const det3Val = det3(targetMat3);
  const rank3Val = rankMat3(targetMat3);

  const controlsNode = (
    <div className="space-y-4">
      {/* Dimension Switcher + Replay Button */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-slate-700/70 bg-[#0B0E14] p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('2D')}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              viewMode === '2D'
                ? 'bg-[#58C4DD] text-[#0B0E14]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            2D 矩阵沙盒
          </button>
          <button
            type="button"
            onClick={() => setViewMode('3D')}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              viewMode === '3D'
                ? 'bg-[#58C4DD] text-[#0B0E14]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            3D 空间变换
          </button>
        </div>

        <button
          type="button"
          onClick={() => playTransformReplay(1450)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#F7D060]/45 bg-[#F7D060]/12 px-2.5 py-1.5 text-xs font-semibold text-[#F7D060] hover:bg-[#F7D060]/22 active:scale-95 transition-all"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          重播从 I→A 形变动画
        </button>
      </div>

      {/* Smooth I -> A Morph Progress Slider */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-300 font-medium">变换进度 t（从单位阵 I → 目标矩阵 A）</span>
          <span className="font-mono text-[#58C4DD] font-semibold">{Math.round(morphT * 100)}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={morphT}
          onChange={(e) => {
            cancelReplay();
            setMorphT(Number(e.target.value));
          }}
          className="w-full accent-[#58C4DD] cursor-pointer"
        />
      </div>

      {viewMode === '2D' ? (
        <>
          {/* Interactive 2x2 Matrix Scrubber + Live Diagnostic Cards */}
          <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0B0E14]/70 p-3">
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-2 text-[11px] font-mono">
                <span className="text-[#83C167]">列1 = î</span>
                <span className="text-slate-600">·</span>
                <span className="text-[#FC6255]">列2 = ĵ</span>
              </div>
              <InteractiveMatrix2x2
                matrix={targetMat2}
                onChange={(next) => {
                  cancelReplay();
                  setMorphT(1);
                  setTargetMat2(next);
                }}
                min={-3}
                max={3}
              />
              <span className="text-[10px] text-slate-400">左右拖拽上方数字直接修改矩阵</span>
            </div>

            {/* Live det(A), Rank, Eigenvalues Diagnostics */}
            <div className="flex-1 w-full grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-slate-800 bg-[#111622] px-2.5 py-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">det(A)</div>
                <div
                  className={`font-mono text-sm font-bold mt-0.5 ${
                    Math.abs(det2Val) < 1e-2
                      ? 'text-[#FC6255]'
                      : det2Val < 0
                        ? 'text-[#FC6255]'
                        : 'text-[#F7D060]'
                  }`}
                >
                  {det2Val >= 0 ? '+' : ''}
                  {formatNum(det2Val)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {Math.abs(det2Val) < 1e-2
                    ? '降维不可逆'
                    : det2Val < 0
                      ? '定向翻转'
                      : `${Math.abs(det2Val).toFixed(2)}× 面积`}
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#111622] px-2.5 py-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">秩 Rank</div>
                <div className="font-mono text-sm font-bold text-[#58C4DD] mt-0.5">
                  {rank2Val} / 2
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {rank2Val === 2 ? '满秩 · 平面' : rank2Val === 1 ? '塌缩为直线' : '塌缩为原点'}
                </div>
              </div>

              <div className="col-span-2 rounded-lg border border-slate-800 bg-[#111622] px-2.5 py-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">
                    特征值 Eigenvalues
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    Av = ({formatNum(transformedV[0], 1)}, {formatNum(transformedV[1], 1)})
                  </span>
                </div>
                {eigenInfo.hasRealEigenvalues ? (
                  <div className="flex flex-wrap items-center gap-2 mt-1 font-mono text-xs font-semibold">
                    {eigenInfo.pairs.map((p, idx) => (
                      <span
                        key={idx}
                        className="rounded px-1.5 py-0.5"
                        style={{
                          backgroundColor: idx === 0 ? '#F7D0601F' : '#5CD0B31F',
                          color: idx === 0 ? '#F7D060' : '#5CD0B3',
                        }}
                      >
                        λ{idx + 1} = {formatNum(p.lambda)}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="mt-1 font-mono text-xs font-semibold text-[#C084FC]">
                    λ = {formatNum(eigenInfo.complexPair?.real ?? 0)} ±{' '}
                    {formatNum(eigenInfo.complexPair?.imag ?? 0)}i（复旋转）
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Toggle Switches */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playTick(720);
                setShowUnitSquare((v) => !v);
              }}
              className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                showUnitSquare
                  ? 'border-[#F7D060]/55 bg-[#F7D060]/12 text-[#F7D060]'
                  : 'border-slate-800 bg-[#0B0E14]/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-1.5 truncate">
                <Layers className="w-3.5 h-3.5 shrink-0" />
                单位面积平行四边形
              </span>
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  showUnitSquare ? 'bg-[#F7D060]' : 'bg-slate-600'
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playTick(800);
                setShowEigen((v) => !v);
              }}
              className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                showEigen
                  ? 'border-[#5CD0B3]/55 bg-[#5CD0B3]/12 text-[#5CD0B3]'
                  : 'border-slate-800 bg-[#0B0E14]/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-1.5 truncate">
                <Compass className="w-3.5 h-3.5 shrink-0" />
                显示特征向量轴
              </span>
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  showEigen ? 'bg-[#5CD0B3]' : 'bg-slate-600'
                }`}
              />
            </button>
          </div>

          {/* 2D Matrix Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <span>2D 经典矩阵预设</span>
              {director.beatIndex === 3 && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playBeatChime();
                    setTargetMat2(PRESETS_2D.find((p) => p.id === 'collapse')!.matrix);
                    setShowUnitSquare(true);
                    playTransformReplay(1300);
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-[#FC6255]/20 border border-[#FC6255]/50 px-2 py-0.5 text-[10px] font-semibold text-[#FC6255] hover:bg-[#FC6255]/30 transition-colors"
                >
                  <Zap className="w-3 h-3" />
                  一键体验 det=0 降维坍塌
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {PRESETS_2D.map((preset) => {
                const isSelected =
                  Math.abs(targetMat2[0][0] - preset.matrix[0][0]) < 1e-2 &&
                  Math.abs(targetMat2[0][1] - preset.matrix[0][1]) < 1e-2 &&
                  Math.abs(targetMat2[1][0] - preset.matrix[1][0]) < 1e-2 &&
                  Math.abs(targetMat2[1][1] - preset.matrix[1][1]) < 1e-2;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playTick(760);
                      cancelReplay();
                      setMorphT(1);
                      setTargetMat2(preset.matrix);
                      if (preset.id === 'eigen' || preset.id === 'rotate90') {
                        setShowEigen(true);
                      }
                      if (preset.id === 'reflect' || preset.id === 'collapse') {
                        setShowUnitSquare(true);
                      }
                    }}
                    className={`flex items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-all ${
                      isSelected
                        ? 'border-[#58C4DD] bg-[#58C4DD]/15 text-white font-semibold'
                        : 'border-slate-800 bg-[#0B0E14]/65 text-slate-300 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    <span className="truncate">{preset.label}</span>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {preset.tag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <>
          {/* 3D Matrix Readout & Diagnostics */}
          <div className="rounded-xl border border-slate-800 bg-[#0B0E14]/75 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#58C4DD]" />
                当前 3×3 变换矩阵
              </span>
              <span
                className={`font-mono font-bold ${
                  Math.abs(det3Val) < 1e-3 || det3Val < 0 ? 'text-[#FC6255]' : 'text-[#F7D060]'
                }`}
              >
                det = {formatNum(det3Val)} · Rank = {rank3Val}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-slate-800/80 bg-[#111622] p-2 font-mono text-xs text-center">
              <div className="text-[10px] text-[#83C167] pb-0.5 border-b border-slate-800">
                î&apos; (列1)
              </div>
              <div className="text-[10px] text-[#FC6255] pb-0.5 border-b border-slate-800">
                ĵ&apos; (列2)
              </div>
              <div className="text-[10px] text-[#58C4DD] pb-0.5 border-b border-slate-800">
                k̂&apos; (列3)
              </div>
              {targetMat3.map((row, rIdx) =>
                row.map((val, cIdx) => (
                  <div
                    key={`${rIdx}-${cIdx}`}
                    className="py-0.5 font-semibold"
                    style={{
                      color: cIdx === 0 ? '#83C167' : cIdx === 1 ? '#FC6255' : '#58C4DD',
                    }}
                  >
                    {formatNum(val)}
                  </div>
                )),
              )}
            </div>
          </div>

          {/* 3D Matrix Presets */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              3D 空间变换预设
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {PRESETS_3D.map((preset) => {
                const active = preset.id === activePreset3D.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playTick(780);
                      setPreset3DId(preset.id);
                      cancelReplay();
                      setMorphT(1);
                    }}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs transition-all ${
                      active
                        ? 'border-[#58C4DD] bg-[#58C4DD]/15 text-white font-semibold'
                        : 'border-slate-800 bg-[#0B0E14]/65 text-slate-300 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    <span>{preset.label}</span>
                    <span className="font-mono text-[10px] text-slate-400">{preset.tag}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );

  return (
    <CinemaPlayer
      meta={meta}
      beats={LESSON_BEATS}
      director={director}
      stage={stageNode}
      controls={controlsNode}
      stageTopOverlay={stageTopOverlay}
      onResetSandbox={handleResetSandbox}
    />
  );
};

export default MatrixTransformsLesson;
