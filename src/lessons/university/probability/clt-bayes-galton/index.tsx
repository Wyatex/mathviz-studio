import React, { useCallback, useMemo, useState } from 'react';
import {
  BarChart3,
  Eye,
  Grid2x2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Zap,
} from 'lucide-react';
import { CinemaPlayer } from '@/components/CinemaPlayer';
import { useDirector } from '@/engine/director/useDirector';
import { useLearning } from '@/context/LearningContext';
import { getLessonBySlug } from '@/lessons/registry';
import { bayesPosterior, distributionStats, type BaseDistributionType } from '@/engine/math/core';
import type { LessonBeat } from '@/types/lesson';
import { GaltonCanvas, type GaltonStats } from './GaltonCanvas';
import { CltCanvas, type CltStats } from './CltCanvas';
import { BayesCanvas } from './BayesCanvas';

type StageMode = 'galton' | 'clt' | 'bayes';

const BEATS: LessonBeat[] = [
  {
    id: 'single-marble',
    title: '单颗弹珠的完全随机',
    subtitle: '每一次撞击钉子，弹珠都以 50% 概率向左或向右弹落——个体命运完全不可预测。',
    narration:
      '观察眼前的高尔顿板（Galton Board）：每一颗发光弹珠从漏斗落下，连续撞击 12 层三角形钉阵。\n\n在每一颗钉子上，弹珠就像抛掷一枚均匀硬币：以概率 p = 0.5 向右弹，以 1 - p = 0.5 向左弹。你几乎不可能提前猜中单颗弹珠最终会掉进哪一个槽位。',
    formula:
      'X_i \\in \\{0, 1\\}, \\quad P(X_i = \\textcolor{#F7D060}{1}) = \\textcolor{#58C4DD}{p} = 0.5',
    keyInsight:
      '微观层面是纯粹的随机游走：一次次独立且不可预测的左右抉择，构成了概率世界最基本的原子。',
    durationMs: 7500,
    sandboxHint: '观察金色轨迹：每颗弹珠都在钉阵中走出独一无二的随机折线',
    symbols: ['prob-P', 'binomial-nk'],
  },
  {
    id: 'binomial-to-bell',
    title: '从二项分布到钟形曲线',
    subtitle: '当数百颗弹珠倾泻而下，偶然的混沌竟奇迹般锁定在金色高斯钟形曲线之下！',
    narration:
      '现在打开阀门，让大量弹珠连续落下！为什么中间槽位堆得最高，而两端寥寥无几？\n\n要落入最左侧或最右侧，弹珠必须连续 12 次做出完全相同的抉择（路径只有 1 条）；而落入正中央（6 左 6 右）却有整整 C(12, 6) = 924 条不同路径！路径组合数的悬殊差异，让无数偶然在宏观上涌现出必然的“钟形秩序”。',
    formula:
      'P(K = k) = \\textcolor{#F7D060}{\\binom{n}{k}} \\textcolor{#58C4DD}{p}^k (1-\\textcolor{#58C4DD}{p})^{n-k} \\;\\approx\\; \\mathcal{N}\\!\\left(\\textcolor{#F7D060}{np},\\; \\textcolor{#83C167}{np(1-p)}\\right)',
    keyInsight:
      '二项分布之所以在 n 增大时逼近正态分布，本质上是“中间态的微观实现方式（组合数）远多于极端态”。',
    durationMs: 8500,
    sandboxHint: '点击右侧“+100 颗快速倾倒”，亲眼见证柱状图紧紧贴合金色高斯曲线',
    symbols: ['binomial-nk', 'prob-P', 'normal-dist'],
  },
  {
    id: 'bias-shift',
    title: '调整偏置概率 p：期望与方差的几何意义',
    subtitle: '当钉子不再对称（p = 0.7），钟形峰平滑右移，峰值重心始终锁定在 μ = np。',
    narration:
      '如果把高尔顿板微微倾斜，让每颗钉子向右弹的概率变成 p = 0.7，会发生什么？\n\n钟形曲线并没有崩溃，而是优雅地整体向右漂移！峰值中心精确落在期望 μ = np = 8.4 处；同时，因为方向偏向一侧、不确定性略微减小，标准差 σ = √(np(1-p)) 也比对称时更收紧。',
    formula:
      '\\textcolor{#F7D060}{\\mu = n p}, \\qquad \\textcolor{#58C4DD}{\\sigma = \\sqrt{n p (1 - p)}}',
    keyInsight:
      '期望 μ 决定钟形分布的“平衡重心”，标准差 σ 决定钟形分布的“胖瘦展宽”；当 p = 0.5 时不确定性最大，σ 达到峰值。',
    durationMs: 8000,
    sandboxHint: '拖动下方“右偏概率 p”滑块，实时观察期望中线 μ 与钟形峰同步漂移',
    symbols: ['mu-mean', 'sigma-std', 'sqrt'],
  },
  {
    id: 'clt-magic',
    title: '中心极限定理（CLT）的震撼魔力',
    subtitle: '哪怕原始总体极度偏斜，只要反复抽取 n 个样本求均值，均值的分布立刻变成对称钟形！',
    narration:
      '高尔顿板只是冰山一角。现在切换到「中心极限定理实验室」：\n\n请看上方紫色曲线——这是一个极度右偏的非正态总体，根本不像钟形。但只要我们不断从中随机抽取 n 个样本，算出它们的平均值 x̄ₙ 并落入下方直方图，奇迹发生了：反复抽样几百次后，x̄ₙ 的分布竟然自动长成了对称的高斯钟形！',
    formula:
      '\\bar{X}_n = \\frac{1}{n}\\sum_{i=1}^{n} X_i \\;\\xrightarrow{\\;d\\;}\\; \\mathcal{N}\\!\\left(\\textcolor{#F7D060}{\\mu},\\; \\frac{\\textcolor{#58C4DD}{\\sigma^2}}{\\textcolor{#83C167}{n}}\\right)',
    keyInsight:
      '这就是自然界遍布正态分布的终极原因：只要一个宏观量由许多独立随机扰动叠加平均而成，无论底层分布多怪异，其均值都逃不开高斯钟形！',
    durationMs: 9000,
    sandboxHint: '可随时点击“+500 次抽样”或切换 4 种极端总体分布验证',
    symbols: ['x-bar', 'sigma-sum', 'normal-dist', 'mu-mean'],
  },
  {
    id: 'clt-shrink',
    title: '样本量 n 越大，收敛越紧致',
    subtitle: '即便把总体换成双峰或极端 U 形，增大样本量 n → 25 后，均值分布瞬间收拢为尖锐正态峰！',
    narration:
      '现在挑战最反直觉的“极端 U 形分布”——样本几乎全挤在 0 和 1 两端，正中间 0.5 附近几乎空无一物！\n\n然而只要把每组样本量提升到 n = 25，单次抽样的正负极端值彼此抵消，均值 x̄ₙ 不仅以极高精度聚拢在中心 0.5，而且分布宽度严格按 σ/√n 锐减！想把测量误差缩小一半，样本量必须增大到 4 倍。',
    formula:
      '\\text{SE}(\\bar{X}_n) = \\frac{\\textcolor{#58C4DD}{\\sigma}}{\\textcolor{#F7D060}{\\sqrt{n}}}',
    keyInsight:
      '√n 律（平方根收敛率）是统计学、民意调查与物理实验误差控制的核心基石。',
    durationMs: 8500,
    sandboxHint: '左右拖动“每组样本量 n”滑块（1→36），观察金色 ±σ/√n 括号如何收紧',
    symbols: ['x-bar', 'sigma-std', 'sqrt', 'normal-dist'],
  },
  {
    id: 'bayes-area',
    title: '3B1B 经典：贝叶斯定理的几何面积直觉',
    subtitle: '别再死背条件概率公式！观测到证据 E 后，后验概率就是“真阳性面积 ÷ 所有阳性面积”。',
    narration:
      '最后来到 3Blue1Brown 最经典的贝叶斯几何直觉：把全部人群想象成一个 1 × 1 正方形。\n\n设想一种罕见病，人群患病率（先验）仅 P(H) = 1%；某试剂灵敏度高达 99%（真病人几乎必呈阳性），但对健康人有 5% 的误报率。当某人检测呈阳性 E 时，整个宇宙瞬间坍缩到高亮的阳性区域（绿色细条 TP + 红色宽块 FP）。一眼就能看出：99% 的健康人乘上 5% 误报，产生的假阳性面积竟远大于真阳性！真实患病概率仅约 16.7%！',
    formula:
      'P(\\textcolor{#83C167}{H} \\mid \\textcolor{#F7D060}{E}) = \\frac{\\textcolor{#5CD0B3}{P(H)\\cdot P(E\\mid H)}}{\\textcolor{#5CD0B3}{P(H)\\cdot P(E\\mid H)} + \\textcolor{#FC6255}{P(\\neg H)\\cdot P(E\\mid \\neg H)}} = \\frac{\\textcolor{#5CD0B3}{\\text{TP}}}{\\textcolor{#5CD0B3}{\\text{TP}} + \\textcolor{#FC6255}{\\text{FP}}}',
    keyInsight:
      '贝叶斯更新不是神秘代数，而是“用新证据剪掉不可能的区域，重新计算剩余高亮面积的占比”——这就是令人警醒的假阳性悖论。',
    durationMs: 10000,
    sandboxHint: '直接拖拽正方形内的金色/青色/红色分割线，或切换下方经典预设',
    symbols: ['cond-prob', 'prob-P', 'not-H'],
  },
  {
    id: 'free-sandbox',
    title: '自由概率沙盒：三大实验台全开放',
    subtitle: '你已掌握从随机涌现到贝叶斯更新的核心直觉——在三大实验台之间自由探索吧！',
    narration:
      '恭喜完成概率论与数理统计最核心的三场直觉之旅：\n\n① 高尔顿板：在微观随机游走中见证二项分布向高斯钟形的必然涌现；\n② 中心极限定理：无论母体是偏态、双峰还是 U 形，样本均值都按 σ/√n 收敛至正态分布；\n③ 贝叶斯几何：把条件概率化作一目了然的矩形面积切片，彻底看穿假阳性悖论。\n\n现在可以点击舞台左上角标签，在三个实验台之间自由切换尽情实验！',
    formula:
      '\\text{Randomness} \\;\\xrightarrow{\\text{CLT}}\\; \\mathcal{N}\\!\\left(\\mu, \\tfrac{\\sigma^2}{n}\\right), \\qquad P(H\\mid E) \\propto P(E\\mid H)\\,P(H)',
    keyInsight:
      '尝试在贝叶斯实验台把误报率从 5% 降到 0.5%，看看后验概率会飙升多少；或在 CLT 中把 n 从 1 缓慢推到 36！',
    durationMs: 9000,
    sandboxHint: '点击左上角标签自由切换三大实验台，所有参数完全解锁',
    symbols: ['normal-dist', 'x-bar', 'cond-prob', 'mu-mean'],
  },
];

const DIST_OPTIONS: Array<{ id: BaseDistributionType; label: string; desc: string }> = [
  { id: 'uniform', label: '均匀', desc: '平顶方块' },
  { id: 'skewed', label: '强偏态', desc: '极度右偏' },
  { id: 'bimodal', label: '双峰', desc: '两极分化' },
  { id: 'u-shaped', label: 'U 形', desc: '两端极端' },
];

interface BayesPreset {
  id: string;
  label: string;
  prior: number;
  sensitivity: number;
  fpr: number;
}

const BAYES_PRESETS: BayesPreset[] = [
  {
    id: 'rare-disease',
    label: '罕见病筛查悖论 (1%先验, 99%灵敏, 5%误报)',
    prior: 0.01,
    sensitivity: 0.99,
    fpr: 0.05,
  },
  {
    id: 'high-prior',
    label: '高先验场景 (30%先验, 95%灵敏, 5%误报)',
    prior: 0.3,
    sensitivity: 0.95,
    fpr: 0.05,
  },
  {
    id: 'ultra-specific',
    label: '极低误报检测 (1%先验, 99%灵敏, 0.5%误报)',
    prior: 0.01,
    sensitivity: 0.99,
    fpr: 0.005,
  },
];

const CltBayesGaltonLesson: React.FC = () => {
  const meta = useMemo(() => getLessonBySlug('clt-bayes-galton')!, []);
  const { markCompleted } = useLearning();

  const [mode, setMode] = useState<StageMode>('galton');

  // Stage 1: Galton Board state
  const [galtonRows, setGaltonRows] = useState(12);
  const [galtonP, setGaltonP] = useState(0.5);
  const [galtonRunning, setGaltonRunning] = useState(true);
  const [galtonDropRate, setGaltonDropRate] = useState(1.6);
  const [galtonShowNormal, setGaltonShowNormal] = useState(false);
  const [galtonShowMean, setGaltonShowMean] = useState(false);
  const [galtonHighlightPath, setGaltonHighlightPath] = useState(true);
  const [galtonBurstSignal, setGaltonBurstSignal] = useState(0);
  const [galtonClearSignal, setGaltonClearSignal] = useState(0);
  const [galtonStats, setGaltonStats] = useState<GaltonStats>({
    total: 0,
    sampleMean: 0,
    sampleStd: 0,
    activeBalls: 0,
  });

  // Stage 2: CLT Lab state
  const [cltDist, setCltDist] = useState<BaseDistributionType>('skewed');
  const [cltSampleSize, setCltSampleSize] = useState(5);
  const [cltAuto, setCltAuto] = useState(true);
  const [cltShowFit, setCltShowFit] = useState(true);
  const [cltBurstSignal, setCltBurstSignal] = useState(0);
  const [cltResetSignal, setCltResetSignal] = useState(0);
  const [cltStats, setCltStats] = useState<CltStats>(() => {
    const base = distributionStats('skewed');
    return {
      sampleCount: 0,
      empMean: 0,
      empStd: 0,
      theoMean: base.mean,
      theoStd: base.std / Math.sqrt(5),
    };
  });

  // Stage 3: Bayes Area Square state
  const [prior, setPrior] = useState(0.01);
  const [sensitivity, setSensitivity] = useState(0.99);
  const [falsePositiveRate, setFalsePositiveRate] = useState(0.05);
  const [conditionFocus, setConditionFocus] = useState(1);

  const handleBeatChange = useCallback((idx: number) => {
    if (idx === 0) {
      setMode('galton');
      setGaltonRows(12);
      setGaltonP(0.5);
      setGaltonRunning(true);
      setGaltonDropRate(1.6);
      setGaltonShowNormal(false);
      setGaltonShowMean(false);
      setGaltonHighlightPath(true);
      setGaltonClearSignal((c) => c + 1);
    } else if (idx === 1) {
      setMode('galton');
      setGaltonRows(12);
      setGaltonP(0.5);
      setGaltonRunning(true);
      setGaltonDropRate(22);
      setGaltonShowNormal(true);
      setGaltonShowMean(true);
      setGaltonHighlightPath(false);
      setGaltonBurstSignal((b) => b + 1);
    } else if (idx === 2) {
      setMode('galton');
      setGaltonRows(12);
      setGaltonP(0.7);
      setGaltonRunning(true);
      setGaltonDropRate(22);
      setGaltonShowNormal(true);
      setGaltonShowMean(true);
      setGaltonHighlightPath(false);
      setGaltonClearSignal((c) => c + 1);
      setGaltonBurstSignal((b) => b + 1);
    } else if (idx === 3) {
      setMode('clt');
      setCltDist('skewed');
      setCltSampleSize(5);
      setCltAuto(true);
      setCltShowFit(true);
      setCltBurstSignal((b) => b + 1);
    } else if (idx === 4) {
      setMode('clt');
      setCltDist('u-shaped');
      setCltSampleSize(25);
      setCltAuto(true);
      setCltShowFit(true);
      setCltBurstSignal((b) => b + 1);
    } else if (idx === 5) {
      setMode('bayes');
      setPrior(0.01);
      setSensitivity(0.99);
      setFalsePositiveRate(0.05);
      setConditionFocus(1);
    } else if (idx === 6) {
      setGaltonShowNormal(true);
      setGaltonShowMean(true);
      setGaltonHighlightPath(false);
      setGaltonDropRate(20);
    }
  }, []);

  const director = useDirector(BEATS, {
    onBeatChange: handleBeatChange,
    onComplete: () => markCompleted(meta.id),
  });

  const handleResetSandbox = useCallback(() => {
    if (mode === 'galton') {
      setGaltonRows(12);
      setGaltonP(0.5);
      setGaltonRunning(true);
      setGaltonDropRate(18);
      setGaltonShowNormal(true);
      setGaltonShowMean(true);
      setGaltonHighlightPath(false);
      setGaltonClearSignal((c) => c + 1);
    } else if (mode === 'clt') {
      setCltDist('skewed');
      setCltSampleSize(10);
      setCltAuto(true);
      setCltShowFit(true);
      setCltResetSignal((r) => r + 1);
    } else {
      setPrior(0.01);
      setSensitivity(0.99);
      setFalsePositiveRate(0.05);
      setConditionFocus(1);
    }
  }, [mode]);

  const handleBayesDirectChange = useCallback(
    (next: Partial<{ prior: number; sensitivity: number; falsePositiveRate: number }>) => {
      if (next.prior !== undefined) setPrior(next.prior);
      if (next.sensitivity !== undefined) setSensitivity(next.sensitivity);
      if (next.falsePositiveRate !== undefined) setFalsePositiveRate(next.falsePositiveRate);
    },
    [],
  );

  const bayesCalc = useMemo(
    () => bayesPosterior(prior, sensitivity, falsePositiveRate),
    [prior, sensitivity, falsePositiveRate],
  );

  const stageTopOverlay = (
    <div className="inline-flex items-center gap-1 rounded-xl border border-slate-700/70 bg-[#0B0E14]/88 p-1 backdrop-blur-md shadow-xl">
      <button
        type="button"
        onClick={() => setMode('galton')}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
          mode === 'galton'
            ? 'bg-[#58C4DD] text-[#0B0E14] shadow-sm'
            : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
        }`}
      >
        <Sparkles className="w-3.5 h-3.5" />
        ① 高尔顿板物理模拟
      </button>
      <button
        type="button"
        onClick={() => setMode('clt')}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
          mode === 'clt'
            ? 'bg-[#9A72AC] text-white shadow-sm'
            : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
        }`}
      >
        <BarChart3 className="w-3.5 h-3.5" />
        ② 中心极限定理实验室
      </button>
      <button
        type="button"
        onClick={() => setMode('bayes')}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
          mode === 'bayes'
            ? 'bg-[#5CD0B3] text-[#0B0E14] shadow-sm'
            : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
        }`}
      >
        <Grid2x2 className="w-3.5 h-3.5" />
        ③ 贝叶斯面积几何
      </button>
    </div>
  );

  const stage =
    mode === 'galton' ? (
      <GaltonCanvas
        rows={galtonRows}
        p={galtonP}
        running={galtonRunning}
        dropRate={galtonDropRate}
        showNormalCurve={galtonShowNormal}
        showMeanStd={galtonShowMean}
        highlightSinglePath={galtonHighlightPath}
        burstSignal={galtonBurstSignal}
        clearSignal={galtonClearSignal}
        onStatsChange={setGaltonStats}
      />
    ) : mode === 'clt' ? (
      <CltCanvas
        distribution={cltDist}
        sampleSize={cltSampleSize}
        autoSample={cltAuto}
        showNormalFit={cltShowFit}
        burstSignal={cltBurstSignal}
        resetSignal={cltResetSignal}
        onStatsChange={setCltStats}
      />
    ) : (
      <BayesCanvas
        prior={prior}
        sensitivity={sensitivity}
        falsePositiveRate={falsePositiveRate}
        conditionFocus={conditionFocus}
        onDirectChange={handleBayesDirectChange}
      />
    );

  const controls =
    mode === 'galton' ? (
      <div className="space-y-3.5">
        {/* Action Buttons */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setGaltonRunning((r) => !r)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold border transition-colors ${
              galtonRunning
                ? 'border-[#58C4DD]/50 bg-[#58C4DD]/15 text-[#58C4DD]'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            {galtonRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {galtonRunning ? '暂停下落' : '继续下落'}
          </button>

          <button
            type="button"
            onClick={() => {
              setGaltonShowNormal(true);
              setGaltonShowMean(true);
              setGaltonHighlightPath(false);
              setGaltonBurstSignal((b) => b + 1);
            }}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#F7D060] px-2.5 py-2 text-xs font-bold text-[#0B0E14] hover:brightness-105 active:scale-95 transition-all"
          >
            <Zap className="w-3.5 h-3.5 fill-current" />
            +100 颗倾倒
          </button>

          <button
            type="button"
            onClick={() => setGaltonClearSignal((c) => c + 1)}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-white transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            清空重置
          </button>
        </div>

        {/* Bias p slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">右偏概率 p</span>
            <span className="font-mono font-bold text-[#F7D060]">
              p = {galtonP.toFixed(2)}（期望 μ = {(galtonRows * galtonP).toFixed(1)}）
            </span>
          </div>
          <input
            type="range"
            min={0.15}
            max={0.85}
            step={0.01}
            value={galtonP}
            onChange={(e) => {
              setGaltonP(parseFloat(e.target.value));
              setGaltonShowNormal(true);
              setGaltonShowMean(true);
            }}
            className="w-full accent-[#F7D060] cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-500">
            <span>0.15 (左偏)</span>
            <span>0.50 (对称)</span>
            <span>0.85 (右偏)</span>
          </div>
        </div>

        {/* Rows slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">钉子层数 n</span>
            <span className="font-mono font-bold text-[#58C4DD]">{galtonRows} 层</span>
          </div>
          <input
            type="range"
            min={8}
            max={14}
            step={1}
            value={galtonRows}
            onChange={(e) => setGaltonRows(parseInt(e.target.value, 10))}
            className="w-full accent-[#58C4DD] cursor-pointer"
          />
        </div>

        {/* Visual toggles & live stats */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setGaltonShowNormal((v) => !v)}
            className={`flex-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
              galtonShowNormal
                ? 'border-[#F7D060]/50 bg-[#F7D060]/12 text-[#F7D060]'
                : 'border-slate-800 bg-slate-900/70 text-slate-400'
            }`}
          >
            {galtonShowNormal ? '✓ 理论高斯曲线' : '显示高斯曲线'}
          </button>
          <button
            type="button"
            onClick={() => {
              setGaltonHighlightPath((v) => {
                const next = !v;
                setGaltonDropRate(next ? 1.8 : 20);
                return next;
              });
            }}
            className={`flex-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
              galtonHighlightPath
                ? 'border-[#58C4DD]/50 bg-[#58C4DD]/12 text-[#58C4DD]'
                : 'border-slate-800 bg-slate-900/70 text-slate-400'
            }`}
          >
            {galtonHighlightPath ? '✓ 单球慢放轨迹' : '单球轨迹模式'}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#090C12] p-2.5 text-center border border-slate-800/80">
          <div>
            <div className="text-[10px] text-slate-500">已统计弹珠</div>
            <div className="font-mono text-sm font-bold text-[#58C4DD]">{galtonStats.total}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">样本均值 x̄</div>
            <div className="font-mono text-sm font-bold text-[#F7D060]">
              {galtonStats.total > 0 ? galtonStats.sampleMean.toFixed(2) : '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">样本标准差 s</div>
            <div className="font-mono text-sm font-bold text-[#83C167]">
              {galtonStats.total > 1 ? galtonStats.sampleStd.toFixed(2) : '—'}
            </div>
          </div>
        </div>
      </div>
    ) : mode === 'clt' ? (
      <div className="space-y-3.5">
        {/* Population Shape Selector */}
        <div className="space-y-1.5">
          <div className="text-xs text-slate-300">选择原始总体分布（非正态母体）</div>
          <div className="grid grid-cols-4 gap-1.5">
            {DIST_OPTIONS.map((opt) => {
              const active = cltDist === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCltDist(opt.id)}
                  className={`rounded-lg border px-2 py-1.5 text-center transition-colors ${
                    active
                      ? 'border-[#9A72AC] bg-[#9A72AC]/20 text-white font-semibold'
                      : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                  }`}
                >
                  <div className="text-xs">{opt.label}</div>
                  <div className="text-[10px] opacity-70">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sample size n slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">每组样本量 n</span>
            <span className="font-mono font-bold text-[#F7D060]">
              n = {cltSampleSize}（σ/√n = {cltStats.theoStd.toFixed(3)}）
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={36}
            step={1}
            value={cltSampleSize}
            onChange={(e) => setCltSampleSize(parseInt(e.target.value, 10))}
            className="w-full accent-[#F7D060] cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-500">
            <span>n=1 (原始形态)</span>
            <span>n=5</span>
            <span>n=16</span>
            <span>n=36 (极窄正态)</span>
          </div>
        </div>

        {/* Sampling actions */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setCltAuto((a) => !a)}
            className={`inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold border transition-colors ${
              cltAuto
                ? 'border-[#9A72AC]/60 bg-[#9A72AC]/20 text-purple-200'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
          >
            {cltAuto ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {cltAuto ? '自动抽样中' : '自动抽样'}
          </button>

          <button
            type="button"
            onClick={() => setCltBurstSignal((b) => b + 1)}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#F7D060] px-2.5 py-2 text-xs font-bold text-[#0B0E14] hover:brightness-105 active:scale-95 transition-all"
          >
            <Zap className="w-3.5 h-3.5 fill-current" />
            +500 次抽样
          </button>

          <button
            type="button"
            onClick={() => setCltResetSignal((r) => r + 1)}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-white transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            清空重置
          </button>
        </div>

        {/* Live CLT stats */}
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#090C12] p-2.5 text-center border border-slate-800/80">
          <div>
            <div className="text-[10px] text-slate-500">累计抽样组数</div>
            <div className="font-mono text-sm font-bold text-[#58C4DD]">{cltStats.sampleCount}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">理论 SE (σ/√n)</div>
            <div className="font-mono text-sm font-bold text-[#F7D060]">
              {cltStats.theoStd.toFixed(3)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">实测标准误</div>
            <div className="font-mono text-sm font-bold text-[#83C167]">
              {cltStats.sampleCount > 2 ? cltStats.empStd.toFixed(3) : '—'}
            </div>
          </div>
        </div>
      </div>
    ) : (
      <div className="space-y-3.5">
        {/* Condition on E Spotlight Slider / Toggle */}
        <div className="rounded-xl border border-[#F7D060]/35 bg-[#F7D060]/8 p-2.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#F7D060]">
              <Eye className="w-3.5 h-3.5" />
              聚焦阳性证据 E (Condition on E)
            </span>
            <button
              type="button"
              onClick={() => setConditionFocus((v) => (v > 0.5 ? 0 : 1))}
              className="rounded-md bg-[#F7D060]/20 px-2 py-0.5 text-[11px] font-semibold text-[#F7D060] hover:bg-[#F7D060]/30 transition-colors"
            >
              {conditionFocus > 0.5 ? '显示全人群' : '一键聚焦 E'}
            </button>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={conditionFocus}
            onChange={(e) => setConditionFocus(parseFloat(e.target.value))}
            className="w-full accent-[#F7D060] cursor-pointer"
          />
        </div>

        {/* Prior P(H) */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">先验概率 P(H)（患病率）</span>
            <span className="font-mono font-bold text-[#83C167]">{(prior * 100).toFixed(1)}%</span>
          </div>
          <input
            type="range"
            min={0.005}
            max={0.85}
            step={0.005}
            value={prior}
            onChange={(e) => setPrior(parseFloat(e.target.value))}
            className="w-full accent-[#83C167] cursor-pointer"
          />
        </div>

        {/* Sensitivity P(E|H) */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">灵敏度 P(E | H)（真阳性率）</span>
            <span className="font-mono font-bold text-[#5CD0B3]">
              {(sensitivity * 100).toFixed(1)}%
            </span>
          </div>
          <input
            type="range"
            min={0.1}
            max={0.995}
            step={0.005}
            value={sensitivity}
            onChange={(e) => setSensitivity(parseFloat(e.target.value))}
            className="w-full accent-[#5CD0B3] cursor-pointer"
          />
        </div>

        {/* False Positive Rate P(E|~H) */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">误报率 P(E | ¬H)（假阳性率）</span>
            <span className="font-mono font-bold text-[#FC6255]">
              {(falsePositiveRate * 100).toFixed(1)}%
            </span>
          </div>
          <input
            type="range"
            min={0.002}
            max={0.5}
            step={0.002}
            value={falsePositiveRate}
            onChange={(e) => setFalsePositiveRate(parseFloat(e.target.value))}
            className="w-full accent-[#FC6255] cursor-pointer"
          />
        </div>

        {/* Posterior summary readout */}
        <div className="flex items-center justify-between rounded-xl bg-[#090C12] px-3 py-2 border border-slate-800/80">
          <span className="text-xs text-slate-400">后验概率 P(H | E) = TP / (TP + FP)</span>
          <span className="font-mono text-base font-bold text-[#5CD0B3]">
            {(bayesCalc.posteriorGivenPositive * 100).toFixed(1)}%
          </span>
        </div>

        {/* Presets */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-400">经典贝叶斯场景预设</div>
          <div className="space-y-1.5">
            {BAYES_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setPrior(preset.prior);
                  setSensitivity(preset.sensitivity);
                  setFalsePositiveRate(preset.fpr);
                  setConditionFocus(1);
                }}
                className="w-full text-left rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-[#5CD0B3]/60 hover:text-white transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );

  return (
    <CinemaPlayer
      meta={meta}
      beats={BEATS}
      director={director}
      stage={stage}
      controls={controls}
      stageTopOverlay={stageTopOverlay}
      onResetSandbox={handleResetSandbox}
    />
  );
};

export default CltBayesGaltonLesson;
