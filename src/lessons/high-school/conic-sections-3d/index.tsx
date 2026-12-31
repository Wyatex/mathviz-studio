import React, { useCallback, useMemo, useState } from 'react';
import { Box, Sparkles, Zap } from 'lucide-react';
import { CinemaPlayer } from '@/components/CinemaPlayer';
import { useLearning } from '@/context/LearningContext';
import { useDirector, useSmoothNumbers } from '@/engine/director/useDirector';
import { MathTex, ScrubNumber } from '@/engine/formula/MathTex';
import type { CameraPreset } from '@/engine/stage3d/Stage3D';
import { soundEngine } from '@/engine/audio/sound';
import { LESSONS } from '@/lessons/registry';
import type { LessonBeat } from '@/types/lesson';
import {
  classifyFromEccentricity,
  classifyFromTheta,
  eccentricityFromTheta,
  thetaFromEccentricity,
} from './conicMath';
import { ConicScene3D } from './ConicScene3D';
import { OpticsCanvas2D } from './OpticsCanvas2D';

type ViewMode = '3d' | '2d';

interface BeatConfig {
  mode: ViewMode;
  thetaDeg: number;
  heightOffset: number;
  eccentricity2D: number;
  probeAngleDeg: number;
  highlightGeneratrix?: boolean;
  camera: CameraPreset;
}

const LESSON_META = LESSONS.find((l) => l.slug === 'conic-sections-3d')!;

const BEATS: LessonBeat[] = [
  {
    id: 'ancient-cone',
    title: '古希腊的统一视角：一刀切出四大家族',
    subtitle: '两千多年前，阿波罗尼奥斯发现：圆、椭圆、抛物线与双曲线，本就是同一对双圆锥的截面。',
    narration:
      '高中解析几何里，圆、椭圆、抛物线和双曲线各自有着不同的方程与性质，看起来像是四个毫不相干的家族。\n\n但如果把视野升到三维空间，一切豁然开朗：将两条相交直线绕对称轴旋转，得到一个半顶角 α = 45° 的对顶双圆锥。只需用一张透明平面以不同倾角 θ 切开它，四类圆锥曲线便会像魔法一样依次现身！',
    formula: '{\\color{#58C4DD}x^2 + z^2} = {\\color{#F7D060}y^2 \\tan^2\\alpha}, \\qquad \\alpha = 45^\\circ',
    keyInsight:
      '二维平面上看似孤立的代数方程，在三维几何中其实只相差一个“切平面倾角 θ”。高维视角常常能把碎片知识融为一体。',
    durationMs: 8500,
    sandboxHint: '可随时左键拖动旋转 3D 双圆锥，或点击左上角切换 2D 光学视图',
    symbols: ['alpha-angle', 'theta-angle', 'eccentricity-e'],
  },
  {
    id: 'circle-slice',
    title: '水平切面 → 完美的圆（θ = 0°, e = 0）',
    subtitle: '当截平面保持绝对水平（θ = 0°），交线到中心轴处处等距，刻画出最对称的圆。',
    narration:
      '让截平面完全水平地切过上圆锥（倾角 θ = 0°）。由于圆锥关于竖直轴旋转对称，同一高度上所有母线到轴的距离完全相等，截口自然是一个完美的圆。\n\n此时我们引入衡量曲线“扁平程度”的核心不变量——离心率 e = sin θ / cos α。水平切面对应 e = 0，表示圆没有任何拉伸畸变。',
    formula: '{\\color{#83C167}\\theta = 0^\\circ} \\;\\Longrightarrow\\; {\\color{#83C167}e = \\frac{\\sin\\theta}{\\cos\\alpha} = 0} \\quad (\\text{圆})',
    keyInsight:
      '圆就是离心率为 0 的特殊椭圆：两个焦点重合在圆心处，上下移动平面高度 h 只会等比例缩放圆的半径。',
    durationMs: 7800,
    sandboxHint: '试试在右侧拖动“平面高度 h”，观察圆半径随高度线性伸缩',
    symbols: ['theta-angle', 'alpha-angle', 'eccentricity-e', 'sin-cos'],
  },
  {
    id: 'ellipse-slice',
    title: '倾斜切面 → 椭圆（0° < θ < 45°, 0 < e < 1）',
    subtitle: '轻轻倾斜截平面：交线仍被完整封锁在上圆锥内，但沿着斜坡被拉长成了优雅的椭圆。',
    narration:
      '现在让截平面开始倾斜（0° < θ < 45°）。只要倾角还小于母线的坡度 45°，截平面就只能穿过圆锥的其中一支，交线仍然是一条封闭的环。\n\n但因为平面一侧切得更低、另一侧切得更高，原本对称的圆被拉长为椭圆。倾角 θ 越接近 45°，离心率 e 就越接近 1，椭圆也越修长！',
    formula: '0^\\circ < {\\color{#F7D060}\\theta} < 45^\\circ \\;\\Longrightarrow\\; 0 < {\\color{#F7D060}e = \\frac{\\sin\\theta}{\\cos 45^\\circ}} < 1 \\quad (\\text{椭圆})',
    keyInsight:
      '开普勒发现行星绕太阳运行的轨道正是椭圆——通过离心率 e 这一单个数字，就能精确刻画从近乎正圆的地球轨道到狭长的哈雷彗星轨道。',
    durationMs: 8200,
    sandboxHint: '拖动倾角滑块 θ 从 0° 缓慢滑向 44°，感受椭圆逐渐被拉长',
    symbols: ['theta-angle', 'eccentricity-e', 'sin-cos'],
  },
  {
    id: 'parabola-slice',
    title: '恰好平行于母线 → 抛物线（θ = 45°, e = 1）',
    subtitle: '临界瞬间！当截平面恰好平行于圆锥母线，封闭曲线的一端突然“逃逸到无穷远”。',
    narration:
      '注意绿色高亮的那条圆锥母线！当截平面倾角恰好等于 θ = 45° 时，截平面与这条母线严格平行，永远不再与它相交。\n\n就在这一临界点，原本封闭的椭圆瞬间在一端无限敞开，化身为初中就熟悉的抛物线！此时离心率恰好达到临界值 e = sin 45° / cos 45° = 1。',
    formula: '{\\color{#58C4DD}\\theta = 45^\\circ} \\;\\Longrightarrow\\; {\\color{#58C4DD}e = \\frac{\\sin 45^\\circ}{\\cos 45^\\circ} = 1} \\quad (\\text{抛物线})',
    keyInsight:
      '抛物线不是“另一种完全不同的曲线”，而是椭圆在 e → 1 时一端飞向无穷远的临界相变，恰好架起初中二次函数与高中解析几何的桥梁！',
    durationMs: 8500,
    sandboxHint: '旋转视角观察蓝色截平面如何与绿色母线保持严格平行',
    symbols: ['theta-angle', 'parallel', 'eccentricity-e', 'sin-cos'],
  },
  {
    id: 'hyperbola-slice',
    title: '突破母线倾角 → 双曲线（θ > 45°, e > 1）',
    subtitle: '一旦倾角突破 45°，截平面同时刺穿上下两支圆锥，绽放出上下对称的双曲线两支！',
    narration:
      '继续把截平面立得更陡（θ > 45°）。由于平面比圆锥母线更陡峭，它在向上切开上圆锥的同时，反方向必然会刺穿下方的倒置圆锥！\n\n因此交线分裂为彼此遥望的上下两支——这就是双曲线！此时离心率 e > 1，平面越竖直，双曲线开口越宽阔。',
    formula: '{\\color{#FC6255}\\theta > 45^\\circ} \\;\\Longrightarrow\\; {\\color{#FC6255}e = \\frac{\\sin\\theta}{\\cos\\alpha} > 1} \\quad (\\text{双曲线两支})',
    keyInsight:
      '为什么双曲线天生就有“两支”？因为在 3D 世界里，圆锥本身就是上下对称的双圆锥，陡峭的切面必然同时切过上下两个半锥！',
    durationMs: 8200,
    sandboxHint: '试着把平面高度 h 拖到 0，见证双曲线退化为两条相交直线（渐近线原型）',
    symbols: ['theta-angle', 'alpha-angle', 'eccentricity-e'],
  },
  {
    id: 'focal-optics-2d',
    title: '2D 光学反射奇迹：焦点、回音壁与平行光束',
    subtitle: '从椭圆焦点 F₁ 射出的每一束激光，经椭圆镜面反射后 100% 汇聚到 F₂，且同时抵达！',
    narration:
      '切入 2D 光学沙盒！圆锥曲线不仅美在几何，还藏着惊人的物理反射定律：\n\n• 椭圆（e < 1）：因为 |PF₁| + |PF₂| = 2a 恒定，从 F₁ 向四面八方同时发射的光子，经镜壁反射后不仅 100% 汇聚到 F₂，而且走过的总路程完全相同，会在同一瞬间汇合（天坛回音壁 & 体外碎石机原理）！\n• 抛物线（e = 1）：把 F₂ 推向无穷远，从焦点射出的光线反射后全部变成严格平行的光束（车灯、射电望远镜与卫星锅原理）！',
    formula: '\\text{椭圆: }{\\color{#F7D060}|PF_1|+|PF_2|=2a} \\qquad \\text{抛物线: }{\\color{#58C4DD}\\angle i = \\angle r \\Rightarrow \\text{平行光束}}',
    keyInsight:
      '试着在右侧点击“抛物线：平行光束”或“双曲线：虚焦点发散”，亲眼见证同一条反射定律如何在三种曲线上造就截然不同的光学奇迹！',
    durationMs: 10000,
    sandboxHint: '在画布上拖拽瞄准主激光线，或点击任意位置发射同步光子脉冲',
    symbols: ['foci-f1f2', 'eccentricity-e', 'parallel'],
  },
  {
    id: 'free-sandbox',
    title: '自由探索沙盒：在 3D 截面与 2D 光学间穿梭',
    subtitle: '现在舞台完全交给你：自由调节倾角 θ、高度 h 与离心率 e，探索所有临界与退化形态。',
    narration:
      '你已经打通了圆锥曲线从 3D 立体截切到 2D 焦点光学的完整直觉链路！\n\n接下来你可以随意切换 3D 与 2D 视图，尝试这些有趣实验：\n1. 在 3D 中把 h 拖到 0，看椭圆/抛物线/双曲线如何分别退化为点、直线与交叉线；\n2. 在 2D 中连续拖动离心率 e 从 0 滑到 1.8，看焦点如何分离、光束如何从汇聚变为平行再变为发散！',
    formula: '{\\color{#F7D060}e} = \\frac{\\sin{\\color{#58C4DD}\\theta}}{\\cos{\\color{#83C167}\\alpha}} = \\begin{cases} 0 & \\text{圆} \\\\ (0,1) & \\text{椭圆} \\\\ 1 & \\text{抛物线} \\\\ >1 & \\text{双曲线} \\end{cases}',
    keyInsight:
      '同一个公式 e = sin θ / cos α，统一了古希腊的圆锥几何、开普勒的天体轨道、射电望远镜的抛物面天线与卡塞格林双曲副镜。',
    durationMs: 10000,
    sandboxHint: '随时切换 3D/2D 视图，拖拽参数或点击画布发射光子脉冲',
    symbols: ['eccentricity-e', 'theta-angle', 'alpha-angle', 'foci-f1f2'],
  },
];

const BEAT_CONFIGS: BeatConfig[] = [
  // Beat 1: Ancient unified cone
  {
    mode: '3d',
    thetaDeg: 18,
    heightOffset: 1.4,
    eccentricity2D: 0.44,
    probeAngleDeg: 42,
    camera: { position: [7.2, 4.3, 7.6], target: [0, 0, 0] },
  },
  // Beat 2: Circle (theta = 0)
  {
    mode: '3d',
    thetaDeg: 0,
    heightOffset: 1.55,
    eccentricity2D: 0,
    probeAngleDeg: 35,
    camera: { position: [5.6, 4.9, 6.0], target: [0, 0.5, 0] },
  },
  // Beat 3: Ellipse (0 < theta < 45)
  {
    mode: '3d',
    thetaDeg: 26,
    heightOffset: 1.35,
    eccentricity2D: 0.62,
    probeAngleDeg: 48,
    camera: { position: [6.8, 3.6, 6.4], target: [0, 0.45, 0] },
  },
  // Beat 4: Parabola (theta = 45)
  {
    mode: '3d',
    thetaDeg: 45,
    heightOffset: 1.15,
    eccentricity2D: 1.0,
    probeAngleDeg: 132,
    highlightGeneratrix: true,
    camera: { position: [7.6, 2.5, 4.6], target: [0, 0.35, 0] },
  },
  // Beat 5: Hyperbola (theta > 45)
  {
    mode: '3d',
    thetaDeg: 68,
    heightOffset: 0.65,
    eccentricity2D: 1.35,
    probeAngleDeg: 145,
    camera: { position: [7.8, 1.9, 6.5], target: [0, 0, 0] },
  },
  // Beat 6: 2D Focal Optics
  {
    mode: '2d',
    thetaDeg: 31,
    heightOffset: 1.25,
    eccentricity2D: 0.72,
    probeAngleDeg: 46,
    camera: { position: [6.8, 3.5, 6.8], target: [0, 0, 0] },
  },
  // Beat 7: Free Sandbox
  {
    mode: '3d',
    thetaDeg: 32,
    heightOffset: 1.2,
    eccentricity2D: 0.75,
    probeAngleDeg: 52,
    camera: { position: [7.0, 3.8, 7.2], target: [0, 0, 0] },
  },
];

interface ConicPreset {
  id: string;
  label: string;
  thetaDeg: number;
  heightOffset: number;
  eccentricity2D: number;
  probeAngleDeg: number;
  color: string;
}

const QUICK_PRESETS: ConicPreset[] = [
  {
    id: 'circle',
    label: '圆 θ=0°',
    thetaDeg: 0,
    heightOffset: 1.55,
    eccentricity2D: 0,
    probeAngleDeg: 40,
    color: '#83C167',
  },
  {
    id: 'ellipse',
    label: '椭圆 θ=25°',
    thetaDeg: 25,
    heightOffset: 1.35,
    eccentricity2D: 0.68,
    probeAngleDeg: 46,
    color: '#F7D060',
  },
  {
    id: 'parabola',
    label: '抛物线 θ=45°',
    thetaDeg: 45,
    heightOffset: 1.15,
    eccentricity2D: 1.0,
    probeAngleDeg: 132,
    color: '#58C4DD',
  },
  {
    id: 'hyperbola',
    label: '双曲线 θ=68°',
    thetaDeg: 68,
    heightOffset: 0.65,
    eccentricity2D: 1.35,
    probeAngleDeg: 145,
    color: '#FC6255',
  },
];

const ConicSections3DLesson: React.FC = () => {
  const { markCompleted } = useLearning();

  const [viewMode, setViewMode] = useState<ViewMode>(BEAT_CONFIGS[0].mode);
  const [thetaDeg, setThetaDeg] = useState<number>(BEAT_CONFIGS[0].thetaDeg);
  const [heightOffset, setHeightOffset] = useState<number>(BEAT_CONFIGS[0].heightOffset);
  const [eccentricity2D, setEccentricity2D] = useState<number>(BEAT_CONFIGS[0].eccentricity2D);
  const [probeAngleDeg, setProbeAngleDeg] = useState<number>(BEAT_CONFIGS[0].probeAngleDeg);
  const [rayCount, setRayCount] = useState<number>(18);
  const [photonSpeed, setPhotonSpeed] = useState<number>(1.0);
  const [burstNonce, setBurstNonce] = useState<number>(0);
  const [cameraPresetKey, setCameraPresetKey] = useState<number>(0);

  const handleBeatChange = useCallback((idx: number) => {
    const cfg = BEAT_CONFIGS[idx] ?? BEAT_CONFIGS[0];
    setViewMode(cfg.mode);
    setThetaDeg(cfg.thetaDeg);
    setHeightOffset(cfg.heightOffset);
    setEccentricity2D(cfg.eccentricity2D);
    setProbeAngleDeg(cfg.probeAngleDeg);
    setCameraPresetKey((k) => k + 1);
  }, []);

  const director = useDirector(BEATS, {
    onBeatChange: handleBeatChange,
    onComplete: () => markCompleted(LESSON_META.id),
  });

  // Smooth 60fps parameter interpolation for 3Blue1Brown glide across beats & presets
  const smooth = useSmoothNumbers(
    {
      thetaDeg,
      heightOffset,
      eccentricity2D,
    },
    7.5,
  );

  const activeBeatCfg = BEAT_CONFIGS[director.beatIndex] ?? BEAT_CONFIGS[0];

  const liveClassification = useMemo(() => {
    return viewMode === '3d'
      ? classifyFromTheta(smooth.thetaDeg, smooth.heightOffset)
      : classifyFromEccentricity(smooth.eccentricity2D);
  }, [smooth.eccentricity2D, smooth.heightOffset, smooth.thetaDeg, viewMode]);

  const handleSwitchMode = useCallback(
    (nextMode: ViewMode) => {
      if (nextMode === viewMode) return;
      soundEngine.playTick(nextMode === '3d' ? 620 : 780);
      if (nextMode === '2d') {
        // Carry over the 3D conic's eccentricity smoothly into 2D optics
        const e = eccentricityFromTheta(thetaDeg);
        setEccentricity2D(Number(e.toFixed(2)));
        if (Math.abs(e - 1) <= 0.03) {
          setProbeAngleDeg(132);
        } else if (e > 1) {
          setProbeAngleDeg(145);
        } else {
          setProbeAngleDeg(46);
        }
      } else {
        // Carry over the 2D eccentricity back into 3D plane tilt
        setThetaDeg(Number(thetaFromEccentricity(eccentricity2D).toFixed(1)));
        setCameraPresetKey((k) => k + 1);
      }
      setViewMode(nextMode);
    },
    [eccentricity2D, thetaDeg, viewMode],
  );

  const handleApplyPreset = useCallback((preset: ConicPreset) => {
    director.pause();
    soundEngine.playTick(740);
    setThetaDeg(preset.thetaDeg);
    setHeightOffset(preset.heightOffset);
    setEccentricity2D(preset.eccentricity2D);
    setProbeAngleDeg(preset.probeAngleDeg);
    if (preset.id === 'ellipse' || preset.id === 'parabola' || preset.id === 'hyperbola') {
      setBurstNonce((n) => n + 1);
    }
  }, [director]);

  const handleResetSandbox = useCallback(() => {
    handleBeatChange(director.beatIndex);
    setRayCount(18);
    setPhotonSpeed(1.0);
  }, [director.beatIndex, handleBeatChange]);

  const handleThetaChange = useCallback(
    (val: number) => {
      director.pause();
      // Gentle magnetic snap to the critical 45 deg parabola angle
      const snapped = Math.abs(val - 45) < 0.75 ? 45 : val;
      setThetaDeg(snapped);
      setEccentricity2D(Number(eccentricityFromTheta(snapped).toFixed(2)));
    },
    [director],
  );

  const handleEccentricity2DChange = useCallback(
    (val: number) => {
      director.pause();
      const snapped = Math.abs(val - 1.0) < 0.025 ? 1.0 : val;
      setEccentricity2D(snapped);
      setThetaDeg(Number(thetaFromEccentricity(snapped).toFixed(1)));
    },
    [director],
  );

  const stageTopOverlay = (
    <div className="flex flex-wrap items-center gap-2">
      {/* 3D / 2D Instant Mode Switcher */}
      <div className="inline-flex items-center rounded-xl border border-slate-700/80 bg-[#0B0E14]/88 p-0.5 backdrop-blur-md shadow-xl">
        <button
          type="button"
          onClick={() => handleSwitchMode('3d')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
            viewMode === '3d'
              ? 'bg-[#F7D060] text-[#0B0E14] shadow-sm'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Box className="w-3.5 h-3.5" />
          3D 立体截圆锥
        </button>
        <button
          type="button"
          onClick={() => handleSwitchMode('2d')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
            viewMode === '2d'
              ? 'bg-[#58C4DD] text-[#0B0E14] shadow-sm'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          2D 光学焦点反射
        </button>
      </div>

      {/* Live Conic Type & Eccentricity Pill */}
      <div
        className="inline-flex items-center gap-2 rounded-full border bg-[#0B0E14]/86 px-3 py-1 text-xs font-semibold backdrop-blur-md shadow-lg"
        style={{
          borderColor: `${liveClassification.color}66`,
          color: liveClassification.color,
        }}
      >
        <span
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: liveClassification.color }}
        />
        <span>{liveClassification.zhName}</span>
        <span className="font-mono text-slate-300">
          e = {liveClassification.eccentricity.toFixed(2)}
        </span>
      </div>
    </div>
  );

  const stage =
    viewMode === '3d' ? (
      <ConicScene3D
        thetaDeg={smooth.thetaDeg}
        heightOffset={smooth.heightOffset}
        cameraPreset={activeBeatCfg.camera}
        presetKey={`${director.beatIndex}-${cameraPresetKey}`}
        highlightGeneratrix={activeBeatCfg.highlightGeneratrix}
        showSlicingPlane
      />
    ) : (
      <OpticsCanvas2D
        eccentricity={smooth.eccentricity2D}
        rayCount={rayCount}
        speed={photonSpeed}
        probeAngleDeg={probeAngleDeg}
        onProbeAngleChange={(deg) => {
          director.pause();
          setProbeAngleDeg(deg);
        }}
        burstNonce={burstNonce}
      />
    );

  const controls = (
    <div className="space-y-4">
      {/* Live Conic Classification + Eccentricity Readout Card */}
      <div
        className="rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2"
        style={{
          borderColor: `${liveClassification.color}44`,
          backgroundColor: `${liveClassification.color}10`,
        }}
      >
        <div>
          <div className="text-[11px] text-slate-400">当前截面类型</div>
          <div
            className="text-sm font-bold flex items-center gap-1.5"
            style={{ color: liveClassification.color }}
          >
            <span>{liveClassification.zhName}</span>
            <span className="text-[11px] font-mono opacity-75">
              ({liveClassification.enName})
            </span>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-slate-400">实时离心率</div>
          <div className="font-mono text-sm font-bold text-white">
            <MathTex
              tex={`e = \\frac{\\sin\\theta}{\\cos 45^\\circ} = ${liveClassification.eccentricity.toFixed(2)}`}
            />
          </div>
        </div>
      </div>

      {/* View Mode Switcher inside Controls */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-900/80 p-1 border border-slate-800">
        <button
          type="button"
          onClick={() => handleSwitchMode('3d')}
          className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
            viewMode === '3d'
              ? 'bg-[#F7D060]/20 text-[#F7D060] border border-[#F7D060]/50'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          3D 截圆锥视图
        </button>
        <button
          type="button"
          onClick={() => handleSwitchMode('2d')}
          className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
            viewMode === '2d'
              ? 'bg-[#58C4DD]/20 text-[#58C4DD] border border-[#58C4DD]/50'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          2D 光学焦点视图
        </button>
      </div>

      {/* Quick Presets */}
      <div>
        <div className="text-[11px] font-semibold text-slate-400 mb-1.5">一键经典截面预设</div>
        <div className="grid grid-cols-2 gap-1.5">
          {QUICK_PRESETS.map((p) => {
            const isSelected = liveClassification.kind === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleApplyPreset(p)}
                className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all text-left flex items-center justify-between"
                style={{
                  borderColor: isSelected ? `${p.color}AA` : 'rgba(51, 65, 85, 0.75)',
                  backgroundColor: isSelected ? `${p.color}1C` : 'rgba(15, 23, 42, 0.65)',
                  color: isSelected ? p.color : '#CBD5E1',
                }}
              >
                <span>{p.label}</span>
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: p.color }}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode-Specific Interactive Sliders */}
      {viewMode === '3d' ? (
        <div className="space-y-3.5 pt-1">
          {/* Plane Tilt Angle theta */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">截平面倾角 θ（45° 为抛物线临界）</span>
              <ScrubNumber
                value={thetaDeg}
                onChange={handleThetaChange}
                min={0}
                max={82}
                step={0.5}
                precision={1}
                suffix="°"
                color={liveClassification.color}
              />
            </div>
            <div className="relative">
              <input
                type="range"
                min={0}
                max={82}
                step={0.5}
                value={thetaDeg}
                onChange={(e) => handleThetaChange(Number(e.target.value))}
                className="w-full accent-[#F7D060] cursor-pointer"
              />
              {/* 45 deg tick indicator */}
              <div
                className="pointer-events-none absolute top-4 text-[10px] font-mono text-[#58C4DD] -translate-x-1/2"
                style={{ left: `${(45 / 82) * 100}%` }}
              >
                ▲ 45°
              </div>
            </div>
            <div className="flex justify-between text-[10px] font-mono text-slate-500 pt-2">
              <span>0° 圆</span>
              <span>82° 双曲线</span>
            </div>
          </div>

          {/* Plane Height Offset h */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">截平面高度偏移 z₀ / h</span>
              <ScrubNumber
                value={heightOffset}
                onChange={(v) => {
                  director.pause();
                  setHeightOffset(Math.abs(v) < 0.05 ? 0 : v);
                }}
                min={-2.2}
                max={2.2}
                step={0.05}
                precision={2}
                color="#58C4DD"
              />
            </div>
            <input
              type="range"
              min={-2.2}
              max={2.2}
              step={0.05}
              value={heightOffset}
              onChange={(e) => {
                director.pause();
                const val = Number(e.target.value);
                setHeightOffset(Math.abs(val) < 0.04 ? 0 : val);
              }}
              className="w-full accent-[#58C4DD] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-500">
              <span>−2.2（下圆锥）</span>
              <span>0（过顶点退化）</span>
              <span>+2.2（上圆锥）</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3.5 pt-1">
          {/* Eccentricity Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">离心率 e（1.00 = 抛物线）</span>
              <ScrubNumber
                value={eccentricity2D}
                onChange={handleEccentricity2DChange}
                min={0}
                max={1.85}
                step={0.01}
                precision={2}
                color={liveClassification.color}
              />
            </div>
            <input
              type="range"
              min={0}
              max={1.85}
              step={0.01}
              value={eccentricity2D}
              onChange={(e) => handleEccentricity2DChange(Number(e.target.value))}
              className="w-full accent-[#58C4DD] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-500">
              <span>0 圆</span>
              <span>0.7 椭圆</span>
              <span>1.0 抛物线</span>
              <span>1.8 双曲线</span>
            </div>
          </div>

          {/* Probe Laser Angle */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">主激光发射角 φ（也可在画布拖拽）</span>
              <ScrubNumber
                value={probeAngleDeg}
                onChange={(v) => {
                  director.pause();
                  setProbeAngleDeg(v);
                }}
                min={0}
                max={360}
                step={1}
                precision={0}
                suffix="°"
                color="#F7D060"
              />
            </div>
            <input
              type="range"
              min={0}
              max={360}
              step={1}
              value={probeAngleDeg}
              onChange={(e) => {
                director.pause();
                setProbeAngleDeg(Number(e.target.value));
              }}
              className="w-full accent-[#F7D060] cursor-pointer"
            />
          </div>

          {/* Ray Count & Photon Speed */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>光束数量</span>
                <span className="font-mono text-slate-200">{rayCount} 条</span>
              </div>
              <input
                type="range"
                min={6}
                max={32}
                step={2}
                value={rayCount}
                onChange={(e) => setRayCount(Number(e.target.value))}
                className="w-full accent-[#58C4DD] cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>光子速度</span>
                <span className="font-mono text-slate-200">{photonSpeed.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.0}
                step={0.1}
                value={photonSpeed}
                onChange={(e) => setPhotonSpeed(Number(e.target.value))}
                className="w-full accent-[#83C167] cursor-pointer"
              />
            </div>
          </div>

          {/* Fire Synchronized Photon Wavefront Burst */}
          <button
            type="button"
            onClick={() => setBurstNonce((n) => n + 1)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#F7D060]/50 bg-[#F7D060]/15 px-3 py-2 text-xs font-semibold text-[#F7D060] hover:bg-[#F7D060]/25 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" />
            发射同步光子脉冲（观察等时汇聚 / 平行波前）
          </button>
        </div>
      )}
    </div>
  );

  return (
    <CinemaPlayer
      meta={LESSON_META}
      beats={BEATS}
      director={director}
      stage={stage}
      controls={controls}
      stageTopOverlay={stageTopOverlay}
      onResetSandbox={handleResetSandbox}
    />
  );
};

export default ConicSections3DLesson;
