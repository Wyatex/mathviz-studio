import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Focus, Grid2x2, Play, RotateCcw, Sparkles } from 'lucide-react';
import { CinemaPlayer } from '@/components/CinemaPlayer';
import { useLearning } from '@/context/LearningContext';
import { soundEngine } from '@/engine/audio/sound';
import { useDirector } from '@/engine/director/useDirector';
import { MathTex, ScrubNumber } from '@/engine/formula/MathTex';
import { clamp } from '@/engine/math/core';
import { CanvasStage2D } from '@/engine/stage2d/CanvasStage2D';
import type { CanvasRenderInfo } from '@/engine/stage2d/CanvasStage2D';
import {
  createViewport,
  screenToWorld,
  worldToScreen,
} from '@/engine/stage2d/drawPrimitives';
import type { Viewport2D } from '@/engine/stage2d/drawPrimitives';
import { getLessonBySlug, LESSONS } from '@/lessons/registry';
import {
  BEAT_PRESETS,
  buildDiscriminantTex,
  buildGeneralFormTex,
  computeQuadraticDerived,
  fmtNum,
  QUADRATIC_BEATS,
  QUICK_PRESETS,
} from './beats';
import type { QuadraticParams } from './beats';
import { drawCompletingSquareOverlay } from './completingSquareCanvas';
import { drawParabolaStage } from './parabolaStage';
import type { ActiveHandle } from './parabolaStage';

const WORLD_SPAN_X = 12;

const QuadraticParabolaLesson: React.FC = () => {
  const meta = useMemo(
    () => getLessonBySlug('quadratic-parabola') ?? LESSONS[0],
    [],
  );
  const { markCompleted } = useLearning();

  // Target parabola parameters (vertex form: y = a(x - h)^2 + k)
  const [params, setParams] = useState<QuadraticParams>(BEAT_PRESETS[0]);
  const [showSquareProof, setShowSquareProof] = useState(false);
  const [showFocusDirectrix, setShowFocusDirectrix] = useState(false);
  const [squareB, setSquareB] = useState(4);
  const [squareProgressUI, setSquareProgressUI] = useState(0);
  const [activeHandle, setActiveHandle] = useState<ActiveHandle>(null);
  const [hoveredHandle, setHoveredHandle] = useState<ActiveHandle>(null);

  // Refs for zero-overhead 60fps canvas animation & smooth interpolation
  const targetParamsRef = useRef<QuadraticParams>(params);
  targetParamsRef.current = params;

  const smoothParamsRef = useRef<QuadraticParams>({ ...params });
  const beatIndexRef = useRef(0);
  const beatEnterTimeRef = useRef<number | null>(null);
  const lastViewportRef = useRef<Viewport2D | null>(null);

  const showSquareProofRef = useRef(showSquareProof);
  showSquareProofRef.current = showSquareProof;
  const squareAlphaRef = useRef(0);
  const squareBRef = useRef(squareB);
  squareBRef.current = squareB;
  const squareProgressRef = useRef(0);
  const squareAutoPlayRef = useRef(false);
  const lastUiSyncRef = useRef(0);

  const activeHandleRef = useRef<ActiveHandle>(activeHandle);
  activeHandleRef.current = activeHandle;
  const hoveredHandleRef = useRef<ActiveHandle>(hoveredHandle);
  hoveredHandleRef.current = hoveredHandle;
  const showFocusRef = useRef(showFocusDirectrix);
  showFocusRef.current = showFocusDirectrix;
  const lastDragTickRef = useRef('');

  const triggerSquareAnimation = useCallback(() => {
    squareProgressRef.current = 0;
    squareAutoPlayRef.current = true;
    setSquareProgressUI(0);
  }, []);

  const handleBeatChange = useCallback(
    (idx: number) => {
      beatIndexRef.current = idx;
      beatEnterTimeRef.current = null;
      const preset = BEAT_PRESETS[idx] ?? BEAT_PRESETS[0];
      setParams(preset);

      if (idx === 4) {
        setShowSquareProof(true);
        setSquareB(4);
        triggerSquareAnimation();
      } else {
        setShowSquareProof(false);
      }
    },
    [triggerSquareAnimation],
  );

  const handleComplete = useCallback(() => {
    markCompleted(meta.id);
  }, [markCompleted, meta.id]);

  const director = useDirector(QUADRATIC_BEATS, {
    onBeatChange: handleBeatChange,
    onComplete: handleComplete,
  });
  const { pause: pauseDirector, beatIndex: currentBeatIndex } = director;

  const derived = useMemo(() => computeQuadraticDerived(params), [params]);
  const generalFormTex = useMemo(() => buildGeneralFormTex(derived), [derived]);
  const discriminantTex = useMemo(() => buildDiscriminantTex(derived), [derived]);

  const updateParam = useCallback(
    <K extends keyof QuadraticParams>(key: K, val: number) => {
      pauseDirector();
      setParams((prev) => ({ ...prev, [key]: val }));
    },
    [pauseDirector],
  );

  const toggleSquareProof = useCallback(() => {
    pauseDirector();
    setShowSquareProof((prev) => {
      const next = !prev;
      if (next) {
        triggerSquareAnimation();
      }
      return next;
    });
  }, [pauseDirector, triggerSquareAnimation]);

  const handleResetSandbox = useCallback(() => {
    const preset = BEAT_PRESETS[currentBeatIndex] ?? BEAT_PRESETS[0];
    setParams(preset);
    setShowFocusDirectrix(false);
    if (currentBeatIndex === 4) {
      setShowSquareProof(true);
      setSquareB(4);
      triggerSquareAnimation();
    } else {
      setShowSquareProof(false);
    }
    soundEngine.playBeatChime();
  }, [currentBeatIndex, triggerSquareAnimation]);

  // 60fps Canvas Render Loop
  const handleRender = useCallback(({ ctx, width, height, timeSec, dtSec }: CanvasRenderInfo) => {
    if (beatEnterTimeRef.current === null) {
      beatEnterTimeRef.current = timeSec;
    }
    const beatAgeSec = Math.max(0, timeSec - beatEnterTimeRef.current);

    // Smooth 60fps parameter interpolation (instant feel during direct drag, silky glide on presets/beats)
    const speed = activeHandleRef.current ? 28 : 8;
    const alphaLerp = 1 - Math.exp(-speed * dtSec);
    const cur = smoothParamsRef.current;
    const tgt = targetParamsRef.current;
    cur.a += (tgt.a - cur.a) * alphaLerp;
    cur.h += (tgt.h - cur.h) * alphaLerp;
    cur.k += (tgt.k - cur.k) * alphaLerp;

    const vp = createViewport(width, height, WORLD_SPAN_X, [0, 0]);
    lastViewportRef.current = vp;

    drawParabolaStage({
      ctx,
      vp,
      params: cur,
      beatIndex: beatIndexRef.current,
      timeSec,
      beatAgeSec,
      activeHandle: activeHandleRef.current,
      hoveredHandle: hoveredHandleRef.current,
      showFocusDirectrix: showFocusRef.current,
    });

    // Smooth fade + animation for Completing-the-Square geometric area proof
    const targetOverlayAlpha = showSquareProofRef.current ? 1 : 0;
    squareAlphaRef.current +=
      (targetOverlayAlpha - squareAlphaRef.current) * (1 - Math.exp(-10 * dtSec));

    if (squareAlphaRef.current > 0.01) {
      if (squareAutoPlayRef.current) {
        squareProgressRef.current = Math.min(1, squareProgressRef.current + dtSec / 5.4);
        if (squareProgressRef.current >= 1) {
          squareAutoPlayRef.current = false;
        }
        if (timeSec - lastUiSyncRef.current > 0.08 || !squareAutoPlayRef.current) {
          lastUiSyncRef.current = timeSec;
          setSquareProgressUI(Number(squareProgressRef.current.toFixed(2)));
        }
      }

      drawCompletingSquareOverlay({
        ctx,
        width,
        height,
        b: squareBRef.current,
        progress: squareProgressRef.current,
        alpha: squareAlphaRef.current,
        timeSec,
      });
    }
  }, []);

  // Hit-testing helper for direct canvas manipulation
  const hitTestHandle = useCallback((x: number, y: number): ActiveHandle => {
    if (showSquareProofRef.current) return null;
    const vp = lastViewportRef.current;
    if (!vp) return null;

    const cur = smoothParamsRef.current;
    const [vx, vy] = worldToScreen(vp, cur.h, cur.k);
    const [wx, wy] = worldToScreen(vp, cur.h + 1, cur.k + cur.a);

    const distVertex = Math.hypot(x - vx, y - vy);
    const distWidth = Math.hypot(x - wx, y - wy);
    const hitRadius = 24;

    if (distVertex <= hitRadius && distVertex <= distWidth) return 'vertex';
    if (distWidth <= hitRadius) return 'width';
    return null;
  }, []);

  const handlePointerDown = useCallback(
    (pos: {
      x: number;
      y: number;
      width: number;
      height: number;
      event: React.PointerEvent<HTMLCanvasElement>;
    }) => {
      const hit = hitTestHandle(pos.x, pos.y);
      if (!hit) return;
      pos.event.currentTarget.setPointerCapture(pos.event.pointerId);
      pauseDirector();
      setActiveHandle(hit);
      soundEngine.playTick(hit === 'vertex' ? 740 : 920);
    },
    [pauseDirector, hitTestHandle],
  );

  const handlePointerMove = useCallback(
    (pos: {
      x: number;
      y: number;
      width: number;
      height: number;
      event: React.PointerEvent<HTMLCanvasElement>;
    }) => {
      const active = activeHandleRef.current;
      if (!active) {
        const hover = hitTestHandle(pos.x, pos.y);
        if (hover !== hoveredHandleRef.current) {
          setHoveredHandle(hover);
        }
        return;
      }

      const vp = lastViewportRef.current;
      if (!vp) return;
      const [worldX, worldY] = screenToWorld(vp, pos.x, pos.y);

      if (active === 'vertex') {
        const nextH = clamp(Math.round(worldX * 10) / 10, -4, 4);
        const nextK = clamp(Math.round(worldY * 10) / 10, -4, 4);
        const key = `v:${nextH}:${nextK}`;
        if (key !== lastDragTickRef.current) {
          lastDragTickRef.current = key;
          soundEngine.playTick(680 + (nextK + 4) * 35);
        }
        setParams((prev) => ({ ...prev, h: nextH, k: nextK }));
      } else if (active === 'width') {
        const rawA = worldY - targetParamsRef.current.k;
        const nextA = clamp(Math.round(rawA * 10) / 10, -3, 3);
        const key = `a:${nextA}`;
        if (key !== lastDragTickRef.current) {
          lastDragTickRef.current = key;
          soundEngine.playTick(760 + nextA * 60);
        }
        setParams((prev) => ({ ...prev, a: nextA }));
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
      if (activeHandleRef.current) {
        if (pos.event.currentTarget.hasPointerCapture(pos.event.pointerId)) {
          pos.event.currentTarget.releasePointerCapture(pos.event.pointerId);
        }
        setActiveHandle(null);
      }
    },
    [],
  );

  const canvasCursor = activeHandle ? 'grabbing' : hoveredHandle ? 'grab' : 'default';

  const stageTopOverlay = (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={toggleSquareProof}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold backdrop-blur-md shadow-lg transition-all cursor-pointer ${
          showSquareProof
            ? 'border-[#F7D060] bg-[#F7D060]/20 text-[#F7D060]'
            : 'border-slate-700/80 bg-[#0B0E14]/82 text-slate-200 hover:border-[#F7D060]/60 hover:text-[#F7D060]'
        }`}
      >
        <Grid2x2 className="w-3.5 h-3.5" />
        {showSquareProof ? '返回抛物线视图' : '配方法面积视图'}
      </button>

      {!showSquareProof && (
        <button
          type="button"
          onClick={() => setShowFocusDirectrix((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium backdrop-blur-md shadow-lg transition-all cursor-pointer ${
            showFocusDirectrix || director.beatIndex === 5
              ? 'border-[#F472B6]/80 bg-[#F472B6]/18 text-[#F472B6]'
              : 'border-slate-700/80 bg-[#0B0E14]/82 text-slate-300 hover:border-[#F472B6]/60 hover:text-[#F472B6]'
          }`}
        >
          <Focus className="w-3.5 h-3.5" />
          焦点与准线
        </button>
      )}
    </div>
  );

  const controls = (
    <div className="space-y-4">
      {/* 1. Interactive Inline Formula Bar with ScrubNumbers */}
      <div className="rounded-xl border border-slate-700/70 bg-[#0B0E14]/90 p-3 space-y-2.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>顶点式（左右拖拽彩色数字直接调参）</span>
          <span className="font-mono text-[#83C167]">实时同步</span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1 text-sm font-mono text-slate-200 py-1">
          <span className="italic text-slate-300 mr-0.5">y =</span>
          <ScrubNumber
            value={params.a}
            onChange={(v) => updateParam('a', v)}
            min={-3}
            max={3}
            step={0.1}
            precision={1}
            color="#83C167"
            title="拖拽调节开口系数 a"
          />
          <span className="text-slate-300">(x −</span>
          <ScrubNumber
            value={params.h}
            onChange={(v) => updateParam('h', v)}
            min={-4}
            max={4}
            step={0.1}
            precision={1}
            color="#58C4DD"
            title="拖拽调节对称轴与水平平移 h"
          />
          <span className="text-slate-300">)² +</span>
          <ScrubNumber
            value={params.k}
            onChange={(v) => updateParam('k', v)}
            min={-4}
            max={4}
            step={0.1}
            precision={1}
            color="#F7D060"
            title="拖拽调节顶点纵坐标 k"
          />
        </div>

        {/* Live General Form & Discriminant Readout */}
        <div className="border-t border-slate-800/90 pt-2.5 space-y-1.5 text-center">
          <div className="text-[11px] text-slate-400">展开为一般式 & 判别式</div>
          <div className="text-sm">
            <MathTex tex={generalFormTex} />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
            <span className="rounded-md bg-slate-900/90 border border-slate-800 px-2 py-0.5 text-xs">
              <MathTex tex={discriminantTex} />
            </span>
            <span className="rounded-md bg-slate-900/90 border border-slate-800 px-2 py-0.5 text-[11px] font-mono text-slate-300">
              {derived.isDegenerate
                ? '退化为常函数'
                : derived.roots.length === 2
                  ? `x₁=${fmtNum(derived.roots[0], 2)}, x₂=${fmtNum(derived.roots[1], 2)}`
                  : derived.roots.length === 1
                    ? `重根 x=${fmtNum(derived.roots[0], 2)}`
                    : derived.complexRoot
                      ? `复根 ${fmtNum(derived.complexRoot.real, 1)}±${fmtNum(derived.complexRoot.imag, 2)}i`
                      : '无实根'}
            </span>
          </div>
        </div>
      </div>

      {/* 2. Completing-the-Square Interactive Controls (when active) */}
      {showSquareProof && (
        <div className="rounded-xl border border-[#F7D060]/45 bg-[#F7D060]/8 p-3 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F7D060]">
              <Sparkles className="w-3.5 h-3.5" />
              配方法几何拼图控制台
            </div>
            <button
              type="button"
              onClick={triggerSquareAnimation}
              className="inline-flex items-center gap-1 rounded-md border border-[#F7D060]/50 bg-[#F7D060]/15 px-2 py-0.5 text-[11px] font-medium text-[#F7D060] hover:bg-[#F7D060]/25 transition-colors cursor-pointer"
            >
              <Play className="w-3 h-3 fill-current" />
              重播飞入动画
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">一次项系数 b（矩形宽度）</span>
              <span className="font-mono font-semibold text-[#5CD0B3]">
                b = {fmtNum(squareB, 1)} → 补块 (b/2)² = {fmtNum((squareB / 2) ** 2, 2)}
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={6}
              step={0.5}
              value={squareB}
              onChange={(e) => setSquareB(Number(e.target.value))}
              className="w-full accent-[#5CD0B3] cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">手动搓动拼图步骤</span>
              <span className="font-mono text-[#F7D060]">{Math.round(squareProgressUI * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={squareProgressUI}
              onChange={(e) => {
                const v = Number(e.target.value);
                squareAutoPlayRef.current = false;
                squareProgressRef.current = v;
                setSquareProgressUI(v);
              }}
              className="w-full accent-[#F7D060] cursor-pointer"
            />
          </div>
        </div>
      )}

      {/* 3. Core Parameter Sliders: a, h, k */}
      <div className="space-y-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">
              开口系数 <strong className="font-mono text-[#83C167]">a</strong>
            </span>
            <span className="font-mono text-[#83C167]">
              {fmtNum(params.a, 1)}{' '}
              <span className="text-[11px] text-slate-400">
                ({derived.isDegenerate ? '退化直线' : params.a > 0 ? '开口向上' : '开口向下'})
              </span>
            </span>
          </div>
          <input
            type="range"
            min={-3}
            max={3}
            step={0.1}
            value={params.a}
            onChange={(e) => updateParam('a', Number(e.target.value))}
            className="w-full accent-[#83C167] cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">
              水平平移 / 对称轴 <strong className="font-mono text-[#58C4DD]">h</strong>
            </span>
            <span className="font-mono text-[#58C4DD]">x = {fmtNum(params.h, 1)}</span>
          </div>
          <input
            type="range"
            min={-4}
            max={4}
            step={0.1}
            value={params.h}
            onChange={(e) => updateParam('h', Number(e.target.value))}
            className="w-full accent-[#58C4DD] cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">
              竖直平移 / 最值 <strong className="font-mono text-[#F7D060]">k</strong>
            </span>
            <span className="font-mono text-[#F7D060]">
              {derived.isDegenerate
                ? `y = ${fmtNum(params.k, 1)}`
                : params.a > 0
                  ? `最小值 ${fmtNum(params.k, 1)}`
                  : `最大值 ${fmtNum(params.k, 1)}`}
            </span>
          </div>
          <input
            type="range"
            min={-4}
            max={4}
            step={0.1}
            value={params.k}
            onChange={(e) => updateParam('k', Number(e.target.value))}
            className="w-full accent-[#F7D060] cursor-pointer"
          />
        </div>
      </div>

      {/* 4. View Switcher + Quick Presets */}
      <div className="space-y-2 pt-1 border-t border-slate-800/80">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            经典场景一键预设
          </span>
          <button
            type="button"
            onClick={toggleSquareProof}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
              showSquareProof
                ? 'border-[#F7D060] bg-[#F7D060]/20 text-[#F7D060]'
                : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-[#F7D060]/60 hover:text-[#F7D060]'
            }`}
          >
            <Grid2x2 className="w-3 h-3" />
            {showSquareProof ? '关闭拼图视图' : '配方法几何拼图视图'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {QUICK_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                director.pause();
                setShowSquareProof(false);
                setParams(preset.params);
                soundEngine.playTick(820);
              }}
              className="group text-left rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 hover:border-slate-600 hover:bg-slate-800/80 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200 group-hover:text-white">
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: preset.accent }}
                />
                <span className="truncate">{preset.label}</span>
              </div>
              <div className="text-[10px] font-mono text-slate-400 pl-3 truncate">
                {preset.sublabel}
              </div>
            </button>
          ))}
          <button
            type="button"
            onClick={handleResetSandbox}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/40 px-2.5 py-1.5 text-xs text-slate-400 hover:border-slate-600 hover:text-slate-200 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            还原当前镜
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <CinemaPlayer
      meta={meta}
      beats={QUADRATIC_BEATS}
      director={director}
      stageTopOverlay={stageTopOverlay}
      onResetSandbox={handleResetSandbox}
      controls={controls}
      stage={
        <CanvasStage2D
          animate
          cursor={canvasCursor}
          onRender={handleRender}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        />
      }
    />
  );
};

export default QuadraticParabolaLesson;
