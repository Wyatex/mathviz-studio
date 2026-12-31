import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Compass,
  Eye,
  Layers,
  Mountain,
  Play,
  Sparkles,
  ZoomIn,
} from 'lucide-react';
import { CinemaPlayer } from '@/components/CinemaPlayer';
import { useDirector } from '@/engine/director/useDirector';
import { MathTex, ScrubNumber } from '@/engine/formula/MathTex';
import { Stage3D, type CameraPreset } from '@/engine/stage3d/Stage3D';
import { useLearning } from '@/context/LearningContext';
import { soundEngine } from '@/engine/audio/sound';
import { LESSONS } from '@/lessons/registry';
import type { LessonBeat } from '@/types/lesson';
import { DerivativeMicroscope2D } from './DerivativeMicroscope2D';
import { GradientSurface3D, type GradientFlowMode } from './GradientSurface3D';
import {
  buildTaylorPolynomialTex,
  microscopeDerivative,
  microscopeFn,
  SURFACE_PRESETS,
  TAYLOR_TARGETS,
  type SurfacePresetId,
  type TaylorTargetId,
} from './mathModels';
import { TaylorStage2D } from './TaylorStage2D';

type ViewMode = 'microscope' | 'taylor' | 'gradient3d';

const META = LESSONS.find((l) => l.id === 'derivatives-taylor-3d')!;

const BEATS: LessonBeat[] = [
  {
    id: 'beat-1-secant-to-tangent',
    title: '导数的本质：从割线到切线',
    subtitle: '把两点之间的平均变化率不断压缩，红色割线便稳稳贴合为金色切线。',
    narration:
      '面对一条弯曲的曲线 f(x) = sin(x) + 0.35x²，我们想知道“在 x₀ 这一瞬间，曲线爬升得有多快”。\n先向右迈出一步 Δx，用红色割线的斜率 Δy / Δx 估算它；当 Δx 越来越小，割线就像指针一样旋转并锁定在唯一的金色切线上——它的斜率就是导数 f\'(x₀)。',
    formula:
      "\\textcolor{#F7D060}{f'(x_0)} = \\lim_{\\textcolor{#83C167}{\\Delta x} \\to 0} \\frac{f(x_0 + \\textcolor{#83C167}{\\Delta x}) - f(x_0)}{\\textcolor{#83C167}{\\Delta x}} = \\lim_{\\Delta x \\to 0} \\frac{\\textcolor{#FC6255}{\\Delta y}}{\\textcolor{#83C167}{\\Delta x}}",
    keyInsight:
      '导数不是“0 除以 0”，而是当步长 Δx 无限趋近于 0 时，变化率比值 Δy/Δx 锁定逼近的那个稳定极限。',
    durationMs: 8000,
    sandboxHint: '直接拖拽金色切点 P 或珊瑚红点 Q，观察割线如何逼近切线',
    symbols: ['derivative-prime', 'limit-arrow', 'delta-x', 'func-fx'],
  },
  {
    id: 'beat-2-microscope-zoom',
    title: '无限放大镜：弯曲如何变成笔直？',
    subtitle: '把镜头平滑放大 25 倍——弯曲的蓝色曲线在切点附近竟与金色直线严丝合缝！',
    narration:
      '这就是微积分最震撼的几何直觉——“局部线性化（Local Linearity）”。\n正如站在地球表面会觉得大地是平的，只要函数光滑可导，把显微镜持续放大到 10×、25×，原本弯曲的曲线就会在切点附近彻底拉直，与切线 L(x) = f(x₀) + f\'(x₀)(x - x₀) 完全重合！',
    formula:
      '\\textcolor{#58C4DD}{f(x)} \\approx \\textcolor{#F7D060}{f(x_0) + f\'(x_0)(x - x_0)} \\quad (x \\to x_0)',
    keyInsight:
      '微分的真正威力在于“以直代曲”：任何复杂的光滑非线性变化，在足够小的尺度下都只是一次简单的线性缩放。',
    durationMs: 8200,
    sandboxHint: '拖动右侧“显微镜倍率”从 1× 推到 30×，亲眼见证曲线变直',
    symbols: ['derivative-prime', 'func-fx', 'limit-arrow'],
  },
  {
    id: 'beat-3-taylor-intro',
    title: '直线不够用？请出高阶导数与泰勒展开',
    subtitle: '一阶切线只在 x = 0 附近精准，离开中心后红色误差带迅速膨胀。',
    narration:
      '切线完美匹配了函数在 x = 0 处的高度和斜率，所以 P₁(x) = x 在原点附近紧紧贴合 sin(x)。\n但只要稍微远离原点，蓝色正弦波开始拐弯，直线却只能一条道走到黑——两者之间迅速拉开了大片红色误差阴影。要让多项式也学会“转弯”，就必须引入二阶、三阶乃至更高阶导数！',
    formula:
      '\\textcolor{#58C4DD}{\\sin(x)} \\approx \\textcolor{#F7D060}{x} \\quad \\text{vs.} \\quad \\textcolor{#FC6255}{|E_1(x)| = |\\sin(x) - x|}',
    keyInsight:
      '一阶导数匹配斜率，二阶导数匹配弯曲度（曲率），三阶导数匹配曲率的变化……阶数越高，多项式掌握的“基因信息”越完整。',
    durationMs: 8000,
    sandboxHint: '左右拖拽画布上的红色探测线，实时测量 f(x) 与 P_N(x) 的误差',
    symbols: ['derivative-prime', 'sin-cos', 'func-fx'],
  },
  {
    id: 'beat-4-taylor-unfold',
    title: '泰勒多项式：逐阶“机械臂”拥抱曲线',
    subtitle: '随着阶数 N 从 1 → 3 → 5 → 7 → 11 攀升，金色多项式像有生命般向两侧舒展！',
    narration:
      '观看金色泰勒多项式 P_N(x) 如何随着阶数递增，像一条拥有越来越多关节的机械臂，一节一节向外舒展，将蓝色 sin(x) 牢牢抱在怀中！\n每一项 x^k / k! 都在更远处抵消上一阶翘起的尾巴，使绿色的“精确贴合区间”不断向外扩张。你也可以随时切换 cos(x) 或 eˣ 体验同样的魔力。',
    formula:
      '\\textcolor{#F7D060}{P_N(x)} = \\sum_{k=0}^{N} \\frac{f^{(k)}(0)}{k!} x^k = x - \\frac{x^3}{3!} + \\frac{x^5}{5!} - \\frac{x^7}{7!} + \\cdots',
    keyInsight:
      '计算机芯片并不直接认识 sin(x) 或 eˣ——它正是靠泰勒多项式的加减乘除，在几纳秒内算出十几位精确小数的。',
    durationMs: 9200,
    sandboxHint: '拖动阶数 N 滑块，或切换 cos(x) / eˣ 对比泰勒逼近速度',
    symbols: ['sigma-sum', 'factorial', 'euler-e', 'derivative-prime'],
  },
  {
    id: 'beat-5-3d-partials',
    title: '升维多元微积分：3D 地形与偏导数',
    subtitle: '进入三维曲面 z = f(x, y)：冻结一个方向，就能切出绿色 ∂f/∂x 与珊瑚红 ∂f/∂y 切线。',
    narration:
      '现在我们把微积分从一维曲线升维到三维山脉 z = f(x, y)！在山坡上的任意一点 (x₀, y₀)，走向不同，坡度也不同。\n如果我们先固定 y = y₀ 只沿 x 轴切开山体，切面曲线的斜率就是绿色偏导数 ∂f/∂x；固定 x = x₀ 只沿 y 轴切开，就得到珊瑚红偏导数 ∂f/∂y。',
    formula:
      '\\textcolor{#83C167}{\\frac{\\partial f}{\\partial x}} = \\lim_{\\Delta x \\to 0}\\frac{f(x_0+\\Delta x, y_0)-f(x_0, y_0)}{\\Delta x}, \\quad \\textcolor{#FC6255}{\\frac{\\partial f}{\\partial y}} = \\lim_{\\Delta y \\to 0}\\frac{f(x_0, y_0+\\Delta y)-f(x_0, y_0)}{\\Delta y}',
    keyInsight:
      '偏导数本质上就是把三维曲面“切片”成普通的一维曲线，再套用我们刚刚掌握的一元导数直觉。',
    durationMs: 8500,
    sandboxHint: '左键旋转 3D 地形，直接点击山坡任意位置移动探测点 (x₀, y₀)',
    symbols: ['partial-deriv', 'limit-arrow', 'delta-x'],
  },
  {
    id: 'beat-6-tangent-plane-gradient',
    title: '切平面与梯度 ∇f 的最速爬坡',
    subtitle: '两条偏导切线张成金色切平面，青色梯度向量 ∇f 精准指向最陡峭的上山方向！',
    narration:
      '绿色 ∂f/∂x 与珊瑚红 ∂f/∂y 两条切线共同撑起了一块半透明的金色“切平面”——它正是三维空间里的局部线性化！\n把两个偏导数组装成向量 ∇f = (∂f/∂x, ∂f/∂y)，奇迹发生了：它永远指向坡度最陡的上坡方向。看曲面上释放的发光粒子，正顺着 +∇f 自动爬向山峰；而翻转成 -∇f，便是驱动现代 AI 训练的“梯度下降”！',
    formula:
      '\\textcolor{#58C4DD}{\\nabla f(x_0, y_0)} = \\begin{bmatrix} \\textcolor{#83C167}{\\partial f / \\partial x} \\\\ \\textcolor{#FC6255}{\\partial f / \\partial y} \\end{bmatrix}, \\quad \\textcolor{#F7D060}{z \\approx f(x_0,y_0) + \\nabla f \\cdot (\\Delta x, \\Delta y)}',
    keyInsight:
      '梯度 ∇f 是多维微积分的指南针：沿着 +∇f 攀登最快，沿着 -∇f 下降最快，垂直于 ∇f 则是高度不变的等高线。',
    durationMs: 9200,
    sandboxHint: '切换“+∇f 爬向山峰”与“-∇f 梯度下降”，观察发光粒子流的轨迹',
    symbols: ['nabla-grad', 'partial-deriv', 'dot-product', 'delta-x'],
  },
  {
    id: 'beat-7-free-sandbox',
    title: '自由探索沙盒：打通微积分三大直觉',
    subtitle: '在导数显微镜、泰勒逼近与 3D 梯度地形间自由切换，亲手验证每一个微积分定律。',
    narration:
      '现在全部控制权交给你！随时点击舞台左上方的三个标签页自由切换维度：\n• 在【① 导数显微镜】拖动切点并拉满 30× 缩放体验局部变直；\n• 在【② 泰勒逼近】切换 sin(x)、cos(x)、eˣ 并播放逐阶贴合动画；\n• 在【③ 3D 偏导与梯度】切换双峰山谷、马鞍面与波纹曲面，点击山坡感受实时切平面与梯度下降粒子流！',
    formula:
      '\\text{一维切线 } f\'(x) \\;\\xrightarrow{\\text{高阶}}\\ \\text{泰勒展开 } P_N(x) \\;\\xrightarrow{\\text{升维}}\\ \\text{切平面与梯度 } \\nabla f(x,y)',
    keyInsight:
      '从 1D 局部线性化、高阶多项式逼近到 3D 梯度流，整个微积分大厦都建立在“局部简单，拼成全局”这一核心思想之上。',
    durationMs: 10000,
    sandboxHint: '点击左上角标签随时切换三大视图，所有参数均可自由操控',
    symbols: ['derivative-prime', 'sigma-sum', 'partial-deriv', 'nabla-grad'],
  },
];

const CAMERA_PRESETS: Record<number, CameraPreset> = {
  4: { position: [5.5, 4.3, 5.9], target: [0, -0.25, 0] },
  5: { position: [4.8, 5.2, 4.8], target: [0.15, 0.05, -0.1] },
  6: { position: [5.3, 4.6, 5.4], target: [0, -0.15, 0] },
};

const DerivativesTaylor3DLesson: React.FC = () => {
  const { markCompleted } = useLearning();

  // Active Visual Stage Mode (switchable anytime via stageTopOverlay tabs)
  const [viewMode, setViewMode] = useState<ViewMode>('microscope');

  // Mode 1: Derivative Microscope state
  const [microX0, setMicroX0] = useState(0.85);
  const [microDx, setMicroDx] = useState(1.35);
  const [microZoom, setMicroZoom] = useState(1);
  const [showSecant, setShowSecant] = useState(true);
  const [showTangent, setShowTangent] = useState(true);

  // Mode 2: Taylor Series state
  const [taylorTarget, setTaylorTarget] = useState<TaylorTargetId>('sin');
  const [taylorOrder, setTaylorOrder] = useState(1);
  const [showErrorBand, setShowErrorBand] = useState(true);
  const [probeX, setProbeX] = useState(2.2);
  const [isUnfurling, setIsUnfurling] = useState(false);

  // Mode 3: 3D Surface & Gradient state
  const [surfacePreset, setSurfacePreset] = useState<SurfacePresetId>('peaks');
  const [surfX0, setSurfX0] = useState(0.25);
  const [surfY0, setSurfY0] = useState(-0.2);
  const [showTangentPlane, setShowTangentPlane] = useState(false);
  const [showSliceCurves, setShowSliceCurves] = useState(true);
  const [showGradientArrow, setShowGradientArrow] = useState(false);
  const [showParticles, setShowParticles] = useState(false);
  const [flowMode, setFlowMode] = useState<GradientFlowMode>('ascent');
  const [cameraPresetKey, setCameraPresetKey] = useState<number>(0);

  // Cancelable timers for beat choreography animations
  const choreographyTimersRef = useRef<number[]>([]);

  const clearChoreography = useCallback(() => {
    for (const id of choreographyTimersRef.current) {
      window.clearTimeout(id);
    }
    choreographyTimersRef.current = [];
    setIsUnfurling(false);
  }, []);

  useEffect(() => {
    return () => clearChoreography();
  }, [clearChoreography]);

  const runTaylorUnfurl = useCallback(
    (target: TaylorTargetId) => {
      clearChoreography();
      setIsUnfurling(true);
      const sequence =
        target === 'sin'
          ? [1, 3, 5, 7, 9, 11]
          : target === 'cos'
            ? [0, 2, 4, 6, 8, 10]
            : [1, 2, 3, 4, 6, 8];

      setTaylorOrder(sequence[0]);
      sequence.slice(1).forEach((ord, idx) => {
        const timer = window.setTimeout(() => {
          setTaylorOrder(ord);
          soundEngine.playTick(540 + ord * 28);
          if (idx === sequence.length - 2) {
            setIsUnfurling(false);
          }
        }, (idx + 1) * 1050);
        choreographyTimersRef.current.push(timer);
      });
    },
    [clearChoreography],
  );

  const runSecantLimitDemo = useCallback(() => {
    clearChoreography();
    setShowSecant(true);
    setShowTangent(true);
    const steps = [1.45, 0.95, 0.55, 0.25, 0.08, 0.02];
    setMicroDx(steps[0]);
    steps.slice(1).forEach((val, idx) => {
      const timer = window.setTimeout(() => {
        setMicroDx(val);
        soundEngine.playTick(680 + idx * 55);
      }, (idx + 1) * 650);
      choreographyTimersRef.current.push(timer);
    });
  }, [clearChoreography]);

  const runMicroscopeZoomDemo = useCallback(() => {
    clearChoreography();
    setMicroZoom(1);
    setMicroDx(0.14);
    const timer = window.setTimeout(() => {
      setMicroZoom(25);
    }, 180);
    choreographyTimersRef.current.push(timer);
  }, [clearChoreography]);

  const handleBeatChange = useCallback(
    (idx: number) => {
      clearChoreography();
      switch (idx) {
        case 0: // Beat 1: Secant -> Tangent
          setViewMode('microscope');
          setMicroX0(0.85);
          setMicroZoom(1);
          setShowSecant(true);
          setShowTangent(true);
          setMicroDx(1.4);
          // Gentle choreography shrinking secant step once so user sees it converge
          choreographyTimersRef.current.push(
            window.setTimeout(() => setMicroDx(0.85), 1800),
            window.setTimeout(() => setMicroDx(0.42), 3800),
          );
          break;
        case 1: // Beat 2: Smooth Microscope Zoom 1x -> 25x
          setViewMode('microscope');
          setMicroX0(0.85);
          setMicroDx(0.12);
          setShowSecant(true);
          setShowTangent(true);
          setMicroZoom(25);
          break;
        case 2: // Beat 3: Taylor 1st order + error shading
          setViewMode('taylor');
          setTaylorTarget('sin');
          setTaylorOrder(1);
          setShowErrorBand(true);
          setProbeX(2.1);
          break;
        case 3: // Beat 4: Taylor unfolding 1 -> 3 -> 5 -> 7 -> 11
          setViewMode('taylor');
          setTaylorTarget('sin');
          setShowErrorBand(true);
          setProbeX(2.8);
          runTaylorUnfurl('sin');
          break;
        case 4: // Beat 5: 3D terrain & partial derivatives
          setViewMode('gradient3d');
          setSurfacePreset('peaks');
          setSurfX0(0.35);
          setSurfY0(-0.15);
          setShowSliceCurves(true);
          setShowTangentPlane(false);
          setShowGradientArrow(false);
          setShowParticles(false);
          setCameraPresetKey(4);
          break;
        case 5: // Beat 6: Tangent plane + Gradient arrow + Ascent particles
          setViewMode('gradient3d');
          setSurfacePreset('peaks');
          setSurfX0(0.22);
          setSurfY0(-0.22);
          setShowSliceCurves(true);
          setShowTangentPlane(true);
          setShowGradientArrow(true);
          setShowParticles(true);
          setFlowMode('ascent');
          setCameraPresetKey(5);
          break;
        case 6: // Beat 7: Free sandbox
          setShowTangentPlane(true);
          setShowGradientArrow(true);
          setShowParticles(true);
          setCameraPresetKey(6);
          break;
      }
    },
    [clearChoreography, runTaylorUnfurl],
  );

  const director = useDirector(BEATS, {
    onBeatChange: handleBeatChange,
    onComplete: () => markCompleted(META.id),
  });

  const handleUserInteract = useCallback(() => {
    clearChoreography();
    director.pause();
  }, [clearChoreography, director]);

  const handleResetSandbox = useCallback(() => {
    clearChoreography();
    director.pause();
    if (viewMode === 'microscope') {
      setMicroX0(0.85);
      setMicroDx(1.1);
      setMicroZoom(1);
      setShowSecant(true);
      setShowTangent(true);
    } else if (viewMode === 'taylor') {
      setTaylorTarget('sin');
      setTaylorOrder(5);
      setShowErrorBand(true);
      setProbeX(2.2);
    } else {
      setSurfacePreset('peaks');
      setSurfX0(0.25);
      setSurfY0(-0.2);
      setShowTangentPlane(true);
      setShowSliceCurves(true);
      setShowGradientArrow(true);
      setShowParticles(true);
      setFlowMode('ascent');
      setCameraPresetKey((k) => k + 1);
    }
    soundEngine.playTick(720);
  }, [clearChoreography, director, viewMode]);

  const handleSwitchMode = (nextMode: ViewMode) => {
    clearChoreography();
    director.pause();
    setViewMode(nextMode);
    if (nextMode === 'gradient3d') {
      setShowTangentPlane(true);
      setShowGradientArrow(true);
      setShowParticles(true);
    }
    soundEngine.playTick(840);
  };

  const handleSelectSurfacePreset = (presetId: SurfacePresetId) => {
    handleUserInteract();
    setSurfacePreset(presetId);
    const [dx0, dy0] = SURFACE_PRESETS[presetId].defaultPoint;
    setSurfX0(dx0);
    setSurfY0(dy0);
    soundEngine.playTick(760);
  };

  const handleSelectTaylorTarget = (targetId: TaylorTargetId) => {
    handleUserInteract();
    setTaylorTarget(targetId);
    const spec = TAYLOR_TARGETS[targetId];
    setTaylorOrder(Math.min(taylorOrder, spec.maxOrder));
    setProbeX(spec.probeDefaultX);
    soundEngine.playTick(760);
  };

  // Dynamic KaTeX formulas for sidebar live cards
  const taylorPolyTex = useMemo(
    () => buildTaylorPolynomialTex(taylorTarget, taylorOrder),
    [taylorTarget, taylorOrder],
  );

  const activeSurface = SURFACE_PRESETS[surfacePreset];
  const surfZ0 = activeSurface.fn(surfX0, surfY0);
  const [surfFx, surfFy] = activeSurface.grad(surfX0, surfY0);
  const surfGradMag = Math.hypot(surfFx, surfFy);
  const gradientTex = useMemo(
    () =>
      `\\textcolor{#58C4DD}{\\nabla f}(${surfX0.toFixed(2)}, ${surfY0.toFixed(2)}) = \\begin{bmatrix} \\textcolor{#83C167}{${surfFx.toFixed(2)}} \\\\ \\textcolor{#FC6255}{${surfFy.toFixed(2)}} \\end{bmatrix},\\quad \\|\\nabla f\\| = ${surfGradMag.toFixed(2)}`,
    [surfX0, surfY0, surfFx, surfFy, surfGradMag],
  );

  // Mode Switcher Tabs rendered in Stage Top Overlay
  const stageTopOverlay = (
    <div className="inline-flex items-center rounded-xl border border-slate-700/75 bg-[#0B0E14]/88 p-1 backdrop-blur-md shadow-xl">
      <button
        type="button"
        onClick={() => handleSwitchMode('microscope')}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
          viewMode === 'microscope'
            ? 'bg-[#F7D060] text-[#0B0E14] shadow-sm'
            : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
        }`}
      >
        <ZoomIn className="w-3.5 h-3.5" />
        ① 导数显微镜
      </button>
      <button
        type="button"
        onClick={() => handleSwitchMode('taylor')}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
          viewMode === 'taylor'
            ? 'bg-[#58C4DD] text-[#0B0E14] shadow-sm'
            : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
        }`}
      >
        <Layers className="w-3.5 h-3.5" />
        ② 泰勒逼近
      </button>
      <button
        type="button"
        onClick={() => handleSwitchMode('gradient3d')}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
          viewMode === 'gradient3d'
            ? 'bg-[#FC6255] text-white shadow-sm'
            : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
        }`}
      >
        <Mountain className="w-3.5 h-3.5" />
        ③ 3D 偏导与梯度
      </button>
    </div>
  );

  // Visual Stage Slot
  const stage =
    viewMode === 'microscope' ? (
      <DerivativeMicroscope2D
        x0={microX0}
        dx={microDx}
        zoom={microZoom}
        showSecant={showSecant}
        showTangent={showTangent}
        onChangeX0={setMicroX0}
        onChangeDx={setMicroDx}
        onUserInteract={handleUserInteract}
      />
    ) : viewMode === 'taylor' ? (
      <TaylorStage2D
        target={taylorTarget}
        order={taylorOrder}
        showErrorBand={showErrorBand}
        probeX={probeX}
        onChangeProbeX={setProbeX}
        onUserInteract={handleUserInteract}
      />
    ) : (
      <Stage3D
        cameraPreset={CAMERA_PRESETS[cameraPresetKey] ?? CAMERA_PRESETS[5]}
        presetKey={cameraPresetKey}
        showFloorGrid={false}
      >
        <GradientSurface3D
          preset={surfacePreset}
          x0={surfX0}
          y0={surfY0}
          showTangentPlane={showTangentPlane}
          showSliceCurves={showSliceCurves}
          showGradientArrow={showGradientArrow}
          showParticles={showParticles}
          flowMode={flowMode}
          onSelectPoint={(nx, ny) => {
            handleUserInteract();
            setSurfX0(nx);
            setSurfY0(ny);
            soundEngine.playTick(700);
          }}
        />
      </Stage3D>
    );

  // Live metrics for Microscope sidebar card
  const microY0 = microscopeFn(microX0);
  const microSlope = microscopeDerivative(microX0);
  const microSecSlope =
    (microscopeFn(microX0 + Math.max(0.001, microDx)) - microY0) / Math.max(0.001, microDx);

  // Dynamic Sandbox Controls Slot tailored to active view mode
  const controls =
    viewMode === 'microscope' ? (
      <div className="space-y-3.5 text-xs">
        {/* Point x0 slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-300 font-medium">切点位置 x₀</span>
            <ScrubNumber
              value={microX0}
              onChange={(v) => {
                handleUserInteract();
                setMicroX0(v);
              }}
              min={-3.0}
              max={3.0}
              step={0.05}
              precision={2}
              color="#F7D060"
            />
          </div>
          <input
            type="range"
            min={-3.0}
            max={3.0}
            step={0.02}
            value={microX0}
            onChange={(e) => {
              handleUserInteract();
              setMicroX0(parseFloat(e.target.value));
            }}
            className="w-full accent-[#F7D060] cursor-pointer"
          />
        </div>

        {/* Microscope Zoom slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-300 font-medium">显微镜放大倍率</span>
            <span className="font-mono font-bold text-[#58C4DD]">×{microZoom.toFixed(1)}</span>
          </div>
          <input
            type="range"
            min={1}
            max={30}
            step={0.5}
            value={microZoom}
            onChange={(e) => {
              handleUserInteract();
              setMicroZoom(parseFloat(e.target.value));
            }}
            className="w-full accent-[#58C4DD] cursor-pointer"
          />
          <div className="grid grid-cols-4 gap-1.5">
            {[1, 5, 15, 25].map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => {
                  handleUserInteract();
                  setMicroZoom(z);
                  soundEngine.playTick(560 + z * 12);
                }}
                className={`rounded-lg py-1 font-mono text-[11px] font-semibold border transition-colors ${
                  Math.abs(microZoom - z) < 0.6
                    ? 'border-[#58C4DD] bg-[#58C4DD]/20 text-[#58C4DD]'
                    : 'border-slate-700/70 bg-slate-900/70 text-slate-400 hover:text-white'
                }`}
              >
                {z}×
              </button>
            ))}
          </div>
        </div>

        {/* Secant step Δx slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-300 font-medium">割线步长 Δx</span>
            <ScrubNumber
              value={microDx}
              onChange={(v) => {
                handleUserInteract();
                setMicroDx(v);
              }}
              min={0.01}
              max={2.0}
              step={0.02}
              precision={2}
              color="#83C167"
            />
          </div>
          <input
            type="range"
            min={0.01}
            max={2.0}
            step={0.01}
            value={microDx}
            onChange={(e) => {
              handleUserInteract();
              setMicroDx(parseFloat(e.target.value));
            }}
            className="w-full accent-[#83C167] cursor-pointer"
          />
        </div>

        {/* Quick demo action buttons */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              director.pause();
              runSecantLimitDemo();
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#FC6255]/50 bg-[#FC6255]/14 px-2.5 py-1.5 text-[11px] font-semibold text-[#FC6255] hover:bg-[#FC6255]/25 transition-colors"
          >
            <Play className="w-3 h-3 fill-current" />
            演示 Δx → 0
          </button>
          <button
            type="button"
            onClick={() => {
              director.pause();
              runMicroscopeZoomDemo();
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#F7D060]/50 bg-[#F7D060]/14 px-2.5 py-1.5 text-[11px] font-semibold text-[#F7D060] hover:bg-[#F7D060]/25 transition-colors"
          >
            <ZoomIn className="w-3 h-3" />
            1× → 25× 变焦
          </button>
        </div>

        {/* Live slope comparison box */}
        <div className="rounded-xl border border-slate-700/70 bg-[#0B0E14]/90 p-2.5 font-mono text-[11px] space-y-1.5">
          <div className="flex justify-between">
            <span className="text-slate-400">切线真实导数 f&apos;({microX0.toFixed(2)})</span>
            <span className="text-[#F7D060] font-bold">{microSlope.toFixed(4)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">当前割线斜率 Δy/Δx</span>
            <span className="text-[#FC6255] font-bold">{microSecSlope.toFixed(4)}</span>
          </div>
        </div>
      </div>
    ) : viewMode === 'taylor' ? (
      <div className="space-y-3.5 text-xs">
        {/* Target Function selector */}
        <div className="space-y-1.5">
          <div className="text-slate-300 font-medium">选择逼近目标函数</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['sin', 'cos', 'exp'] as TaylorTargetId[]).map((id) => {
              const active = taylorTarget === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectTaylorTarget(id)}
                  className={`rounded-lg py-1.5 font-mono text-xs font-semibold border transition-all ${
                    active
                      ? 'border-[#58C4DD] bg-[#58C4DD]/20 text-[#58C4DD] shadow-sm'
                      : 'border-slate-700/70 bg-slate-900/70 text-slate-300 hover:text-white'
                  }`}
                >
                  {TAYLOR_TARGETS[id].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Taylor Order N slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-300 font-medium">泰勒多项式阶数 N</span>
            <span className="font-mono font-bold text-[#F7D060]">N = {taylorOrder}</span>
          </div>
          <input
            type="range"
            min={0}
            max={TAYLOR_TARGETS[taylorTarget].maxOrder}
            step={1}
            value={taylorOrder}
            onChange={(e) => {
              handleUserInteract();
              setTaylorOrder(parseInt(e.target.value, 10));
              soundEngine.playTick(540 + parseInt(e.target.value, 10) * 24);
            }}
            className="w-full accent-[#F7D060] cursor-pointer"
          />
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
            <span>0 阶 (常数)</span>
            <span>高阶精确贴合 ({TAYLOR_TARGETS[taylorTarget].maxOrder} 阶)</span>
          </div>
        </div>

        {/* Dynamic Live KaTeX Polynomial Formula */}
        <div className="rounded-xl border border-[#F7D060]/30 bg-[#0B0E14]/95 px-3 py-2.5 overflow-x-auto text-center">
          <div className="text-[10px] text-slate-400 mb-1 font-mono uppercase tracking-wider">
            当前精确泰勒展开式
          </div>
          <MathTex tex={taylorPolyTex} display />
        </div>

        {/* Controls row: Play Unfurl & Error Shading toggle */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              director.pause();
              runTaylorUnfurl(taylorTarget);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#F7D060]/50 bg-[#F7D060]/14 px-2.5 py-1.5 text-[11px] font-semibold text-[#F7D060] hover:bg-[#F7D060]/25 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {isUnfurling ? '正在逐阶展开…' : '播放逐阶贴合'}
          </button>

          <button
            type="button"
            onClick={() => setShowErrorBand((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
              showErrorBand
                ? 'border-[#FC6255]/55 bg-[#FC6255]/15 text-[#FC6255]'
                : 'border-slate-700/70 bg-slate-900/70 text-slate-400'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            {showErrorBand ? '误差阴影: 开' : '误差阴影: 关'}
          </button>
        </div>
      </div>
    ) : (
      <div className="space-y-3.5 text-xs">
        {/* Surface Preset Selector */}
        <div className="space-y-1.5">
          <div className="text-slate-300 font-medium">选择 3D 地形曲面</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['peaks', 'saddle', 'ripples'] as SurfacePresetId[]).map((id) => {
              const active = surfacePreset === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectSurfacePreset(id)}
                  className={`rounded-lg py-1.5 text-xs font-semibold border transition-all ${
                    active
                      ? 'border-[#FC6255] bg-[#FC6255]/20 text-white'
                      : 'border-slate-700/70 bg-slate-900/70 text-slate-400 hover:text-white'
                  }`}
                >
                  {SURFACE_PRESETS[id].shortName}
                </button>
              );
            })}
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0B0E14]/80 px-2.5 py-1.5 text-center overflow-x-auto">
            <MathTex tex={activeSurface.formulaTex} />
          </div>
        </div>

        {/* Interactive (x0, y0) sliders */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#83C167] font-mono font-semibold">x₀</span>
              <ScrubNumber
                value={surfX0}
                onChange={(v) => {
                  handleUserInteract();
                  setSurfX0(v);
                }}
                min={-activeSurface.domain * 0.82}
                max={activeSurface.domain * 0.82}
                step={0.05}
                precision={2}
                color="#83C167"
              />
            </div>
            <input
              type="range"
              min={-activeSurface.domain * 0.82}
              max={activeSurface.domain * 0.82}
              step={0.04}
              value={surfX0}
              onChange={(e) => {
                handleUserInteract();
                setSurfX0(parseFloat(e.target.value));
              }}
              className="w-full accent-[#83C167] cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#FC6255] font-mono font-semibold">y₀</span>
              <ScrubNumber
                value={surfY0}
                onChange={(v) => {
                  handleUserInteract();
                  setSurfY0(v);
                }}
                min={-activeSurface.domain * 0.82}
                max={activeSurface.domain * 0.82}
                step={0.05}
                precision={2}
                color="#FC6255"
              />
            </div>
            <input
              type="range"
              min={-activeSurface.domain * 0.82}
              max={activeSurface.domain * 0.82}
              step={0.04}
              value={surfY0}
              onChange={(e) => {
                handleUserInteract();
                setSurfY0(parseFloat(e.target.value));
              }}
              className="w-full accent-[#FC6255] cursor-pointer"
            />
          </div>
        </div>

        {/* Live Gradient Vector KaTeX readout */}
        <div className="rounded-xl border border-[#58C4DD]/30 bg-[#0B0E14]/92 px-3 py-2 text-center overflow-x-auto">
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1">
            <span>当前高度 z₀ = {surfZ0.toFixed(2)}</span>
            <span className="text-[#58C4DD]">实时梯度向量</span>
          </div>
          <MathTex tex={gradientTex} />
        </div>

        {/* Visual Layer Toggles */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => setShowTangentPlane((v) => !v)}
            className={`rounded-lg py-1.5 px-2 text-[11px] font-semibold border transition-colors ${
              showTangentPlane
                ? 'border-[#F7D060]/60 bg-[#F7D060]/18 text-[#F7D060]'
                : 'border-slate-700/70 bg-slate-900/70 text-slate-400'
            }`}
          >
            金色切平面
          </button>
          <button
            type="button"
            onClick={() => setShowGradientArrow((v) => !v)}
            className={`rounded-lg py-1.5 px-2 text-[11px] font-semibold border transition-colors ${
              showGradientArrow
                ? 'border-[#58C4DD]/60 bg-[#58C4DD]/18 text-[#58C4DD]'
                : 'border-slate-700/70 bg-slate-900/70 text-slate-400'
            }`}
          >
            梯度 ∇f 箭头
          </button>
          <button
            type="button"
            onClick={() => setShowSliceCurves((v) => !v)}
            className={`rounded-lg py-1.5 px-2 text-[11px] font-semibold border transition-colors ${
              showSliceCurves
                ? 'border-[#83C167]/60 bg-[#83C167]/18 text-[#83C167]'
                : 'border-slate-700/70 bg-slate-900/70 text-slate-400'
            }`}
          >
            偏导切片线
          </button>
        </div>

        {/* Gradient Ascent / Descent Particle Flow Controls */}
        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-slate-300 font-medium">
              <Compass className="w-3.5 h-3.5 text-[#58C4DD]" />
              梯度粒子流模拟
            </span>
            <button
              type="button"
              onClick={() => setShowParticles((v) => !v)}
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold border transition-colors ${
                showParticles
                  ? 'border-[#83C167]/60 bg-[#83C167]/18 text-[#83C167]'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              {showParticles ? '流动中' : '已暂停'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setFlowMode('ascent');
                setShowParticles(true);
                soundEngine.playTick(780);
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold border transition-colors ${
                flowMode === 'ascent' && showParticles
                  ? 'border-[#58C4DD] bg-[#58C4DD]/20 text-[#58C4DD]'
                  : 'border-slate-700/70 bg-slate-900/70 text-slate-400 hover:text-white'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              +∇f 最速爬峰
            </button>
            <button
              type="button"
              onClick={() => {
                setFlowMode('descent');
                setShowParticles(true);
                soundEngine.playTick(520);
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold border transition-colors ${
                flowMode === 'descent' && showParticles
                  ? 'border-[#FC6255] bg-[#FC6255]/20 text-[#FC6255]'
                  : 'border-slate-700/70 bg-slate-900/70 text-slate-400 hover:text-white'
              }`}
            >
              <ArrowDownRight className="w-3.5 h-3.5" />
              -∇f 梯度下降
            </button>
          </div>
        </div>
      </div>
    );

  return (
    <CinemaPlayer
      meta={META}
      beats={BEATS}
      director={director}
      stage={stage}
      controls={controls}
      stageTopOverlay={stageTopOverlay}
      onResetSandbox={handleResetSandbox}
    />
  );
};

export default DerivativesTaylor3DLesson;
