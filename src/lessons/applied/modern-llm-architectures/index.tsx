import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRightLeft,
  Cpu,
  GitBranch,
  Orbit,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { CinemaPlayer } from '@/components/CinemaPlayer';
import { useLearning } from '@/context/LearningContext';
import { useDirector, useSmoothNumbers } from '@/engine/director/useDirector';
import { MathTex, ScrubNumber } from '@/engine/formula/MathTex';
import { soundEngine } from '@/engine/audio/sound';
import type { CameraPreset } from '@/engine/stage3d/Stage3D';
import { LESSONS } from '@/lessons/registry';
import type { LessonBeat } from '@/types/lesson';
import { RopeScene3D } from './RopeScene3D';
import { NormActivation2D } from './NormActivation2D';
import {
  GqaMoeSsm2D,
  KV_ARCH_SPECS,
  MOE_TOKEN_SPECS,
  type KvArchType,
  type MoeTokenType,
} from './GqaMoeSsm2D';

type MainTab = 'rope' | 'norm' | 'gqa-moe' | 'ssm';
type GqaMoeSubTab = 'kv' | 'moe';

const META = LESSONS.find((l) => l.id === 'modern-llm-architectures')!;

const BEATS: LessonBeat[] = [
  {
    id: 'beat-1-rope-intro',
    title: '为什么需要 RoPE？绝对位置 vs 相对旋转',
    subtitle: '把 Token 位置 m 编码为旋转角度 mθ：高频通道像秒针飞转，低频通道像时针缓行。',
    narration:
      '早期 Transformer 把位置直接“加”进词向量，导致上下文一旦超出训练长度就容易失灵。\nLLaMA、Qwen 与 DeepSeek 全系列采用的 RoPE（旋转位置编码）给出了天才解法：把高维向量两两分组，在第 m 个位置将每组 2D 向量顺着圆周旋转角度 mθ！\n观察 3D 舞台上的双螺旋时钟：上方青色高频通道像秒针快速旋转，捕捉相邻字词的精细距离；下方金色低频通道像时针缓慢转动，丈量数万字跨度的宏大篇章！',
    formula:
      '{\\color{#58C4DD}R_{\\Theta, m}} \\begin{bmatrix} x_1 \\\\ x_2 \\end{bmatrix} = \\begin{bmatrix} \\cos(m\\theta) & -\\sin(m\\theta) \\\\ \\sin(m\\theta) & \\cos(m\\theta) \\end{bmatrix} \\begin{bmatrix} x_1 \\\\ x_2 \\end{bmatrix}',
    keyInsight:
      '就像用“秒针 + 分针 + 时针”组合能唯一标出精确时刻，多频率旋转矩阵把长文本中的每个位置映射成独一无二的相位指纹！',
    durationMs: 8800,
    sandboxHint: '左键旋转 3D 双螺旋，拖动右侧 m / n 或频率滑块观察指针转动',
    symbols: ['rope-matrix', 'theta-angle', 'sin-cos'],
  },
  {
    id: 'beat-2-rope-invariance',
    title: 'RoPE 的数学奇迹：内积只看相对距离 m − n',
    subtitle: '把 Query 和 Key 同时整体平移 +3，两支箭头一起旋转，但夹角与点积纹丝不动！',
    narration:
      'RoPE 真正的杀手锏藏在注意力点积里！因为旋转矩阵是正交矩阵，满足 R_mᵀ R_n = R_{n−m}：\n当位置 m 的查询向量 q 和位置 n 的键向量 k 做内积时，它们的绝对位置 m 和 n 竟然奇迹般相互抵消，结果只取决于相对距离 (m − n)！\n马上点击右侧的“整体平移 +3”按钮，亲眼见证两支箭头沿 3D 螺旋同步转过大幅角度，而右下角监测仪上的点积 ⟨R_m q, R_n k⟩ 精确到小数点后 4 位纹丝不动！',
    formula:
      '\\langle {\\color{#83C167}R_m q},\\; {\\color{#FC6255}R_n k} \\rangle = q^T R_m^T R_n k = q^T {\\color{#F7D060}R_{n-m}} k',
    keyInsight:
      '正因点积天然只依赖相对距离 m − n，大模型不管把一句话放在文章第 10 字还是第 100,000 字，都能保持完全一致的语义注意力！',
    durationMs: 9200,
    sandboxHint: '点击右侧“整体平移 +3”验证：两个箭头都在转，但夹角与点积绝对不变',
    symbols: ['rope-matrix', 'dot-product', 'theta-angle'],
  },
  {
    id: 'beat-3-rmsnorm-swiglu',
    title: 'RMSNorm 稳压器与 SwiGLU 门控网络',
    subtitle: '上半场：RMSNorm 将发散向量拉回恒定半径圆环；下半场：SwiGLU 用 SiLU 阀门精密放行特征。',
    narration:
      '现代百层大模型要稳定训练，离不开两大核心零件升级：\n① 上半画布的 RMSNorm：舍弃了 LayerNorm 计算均值的开销，直接用向量均方根长度把漫天发散的点云一键投影回半径 γ√d 的翠绿发光圆环上，稳如泰山且提速显著！\n② 下半画布的 SwiGLU：取代传统的 ReLU 死板截断，把输入拆成两路——上路经平滑的 SiLU(xW₁) 当作“智能开合阀门”，与下路信号 xW₃ 逐元素相乘（⊙），实现细腻的非线性特征筛选！',
    formula:
      '{\\color{#83C167}\\operatorname{RMSNorm}(x)} = \\frac{x}{\\sqrt{\\frac{1}{d}\\sum x_i^2 + \\varepsilon}} \\odot \\gamma, \\qquad {\\color{#F472B6}\\operatorname{SwiGLU}(x)} = \\operatorname{SiLU}(xW_1) {\\color{#F7D060}\\odot} (xW_3)',
    keyInsight:
      'RMSNorm 保住了深层网络数值不爆炸，SwiGLU 用平滑门控替代硬截断，成为 LLaMA、Qwen、DeepSeek 几乎统一的 FFN 黄金搭档。',
    durationMs: 9500,
    sandboxHint: '拖动下方曲线探测线 x，或拉大上方“发散倍率”测试 RMSNorm 稳压能力',
    symbols: ['rmsnorm', 'hadamard-odot', 'euler-e'],
  },
  {
    id: 'beat-4-gqa-mla',
    title: '显存瓶颈突围：MHA → GQA → MLA',
    subtitle: '从 8 组独立 KV 到 GQA 分组共享，再到 DeepSeek MLA 低秩压缩，KV 显存断崖暴降 >90%！',
    narration:
      '大模型长文本推理时，真正卡死显卡的往往不是算力，而是不断膨胀的 KV Cache 显存！\n• 传统 MHA 中，8 个 Query 头各自独占 1 组 KV，显存拉满 100%；\n• LLaMA-3 与 Qwen2.5 采用 GQA（分组查询注意力）：让每 4 个 Q 头共享 1 组 KV，显存瞬间砍掉 75%！\n• DeepSeek-V2/V3 祭出更激进的 MLA（多头潜在注意力）：利用低秩矩阵把 KV 压缩成极小的潜向量 c_KV 存入显存，计算时再现场升维还原，显存压缩超过 93% 且效果反超 MHA！',
    formula:
      '{\\color{#F472B6}c_{KV}} = W^{DKV} h_t \\;(\\operatorname{rank} d_c \\ll d), \\qquad K = W^{UK} c_{KV},\\; V = W^{UV} c_{KV}',
    keyInsight:
      '线性代数中的“低秩分解”在这里价值连城：把高维冗余的 K、V 压缩到低秩潜空间 c_KV，直接解锁了平价显卡跑 128K 超长上下文的时代！',
    durationMs: 9500,
    sandboxHint: '点击右侧柱状图或架构按钮，实时对比 MHA / GQA / MQA / MLA 连线与显存',
    symbols: ['qkv-matrices', 'matrix-A', 'rank-A'],
  },
  {
    id: 'beat-5-sparse-moe',
    title: '稀疏混合专家（Sparse MoE）：总参巨大，激活极轻',
    subtitle: '路由器实时识别每个 Token 的专长，只点亮 8 位专家中的 Top-2，其余 6 位安心休眠！',
    narration:
      '如何同时拥有“6710 亿参数的海量知识库”与“小模型般的极速推理成本”？答案是 Sparse MoE（稀疏混合专家）！\n看画布中奔涌的彩色 Token 粒子：代码脉冲会被路由器 G(x) = TopK(Softmax(W_g x)) 精准分诊给“代码算法 + 逻辑推理”两位专家，诗歌脉冲则唤醒“文学意象 + 韵律修辞”。\n每次前向计算只激活 Top-k 个专家并加权求和，其余专家严格零算力休眠——这就是 DeepSeek-V3 与 Mixtral 实现超高性价比的数学秘诀！',
    formula:
      'y = {\\color{#F7D060}\\sum_{i \\in \\operatorname{TopK}}} {\\color{#9A72AC}G(x)_i} \\cdot E_i(x), \\qquad G(x) = \\operatorname{Softmax}(\\operatorname{TopK}(W_g x))',
    keyInsight:
      'MoE 打破了“参数量 = 计算量”的铁律：大脑不需要为了写一行代码就动员全身所有神经元，专业的事交给 Top-k 专家！',
    durationMs: 9200,
    sandboxHint: '点击画布左侧 4 种 Token 类型，或调节 Top-k 滑块观察专家点亮与算力加速',
    symbols: ['moe-gate', 'softmax-fn', 'sigma-sum'],
  },
  {
    id: 'beat-6-ssm-complexity',
    title: '突破平方墙：Transformer O(L²) vs Mamba/SSM O(L)',
    subtitle: '当上下文拉长到 128K，全注意力网格平方级爆炸，而 SSM 始终把历史压缩进恒定大小的隐状态盒子！',
    narration:
      '即便有了 RoPE 和 GQA，标准自注意力仍有一个终极数学紧箍咒：每个词都要回头和前面所有词算点积，导致计算量随长度 L 按平方 O(L²) 暴涨——文本变长 100 倍，算力暴增 10,000 倍！\nMamba 等现代状态空间模型（SSM）另辟蹊径：用线性状态方程 h_t = Ā h_{t−1} + B̄ x_t 将源源不断的历史 Token 持续压缩进一块固定大小的隐状态盒子 h_t 中！无论文章长到 128K 还是百万字，每步只需常数显存 O(1) 与线性算力 O(L)！',
    formula:
      '{\\color{#83C167}h_t} = {\\color{#F7D060}\\bar{A}} h_{t-1} + {\\color{#58C4DD}\\bar{B}} x_t, \\qquad y_t = C h_t \\quad\\Longrightarrow\\quad {\\color{#83C167}O(L)} \\text{ vs } {\\color{#FC6255}O(L^2)}',
    keyInsight:
      'Transformer 像随身背着整座图书馆（随时精准翻找任意一页，但越背越重）；SSM 像把读过的书实时总结进大脑记忆（轻装奔跑，但极致回忆需与注意力混合搭配）。',
    durationMs: 9500,
    sandboxHint: '把上下文长度 L 从 1K 猛拉到 128K，直观感受平方爆炸与线性增长的天壤之别',
    symbols: ['big-o-L2', 'matrix-A', 'vec-v'],
  },
  {
    id: 'beat-7-panoramic-sandbox',
    title: '现代大模型全景沙盒：四大数学引擎自由联动',
    subtitle: '在 3D RoPE、RMSNorm/SwiGLU、GQA/MLA & MoE 与 SSM 复杂度间自由穿梭，亲手驾驭前沿 LLM 数学！',
    narration:
      '恭喜你完整走过了从经典 Transformer 到现代 LLaMA / Qwen / DeepSeek / Mamba 的数学演进长廊！\n现在四大实验室全部对你开放，随时点击舞台顶部的 4 个标签自由切换：\n• ① 3D RoPE：平移 (m, n) 验证旋转点积的绝对不变性；\n• ② RMSNorm & SwiGLU：调大发散倍率并滑动门控阀门；\n• ③ GQA/MLA & MoE：对比显存断崖压缩与 Top-k 专家粒子流；\n• ④ O(L²) vs SSM：拉满 128K 感受下一代线性架构的破壁之力！',
    formula:
      '\\underbrace{R_{\\Theta,m}}_{\\text{RoPE}} \\;+\\; \\underbrace{\\operatorname{RMSNorm} \\& \\operatorname{SwiGLU}}_{\\text{稳压与门控}} \\;+\\; \\underbrace{\\text{MLA} \\& \\text{MoE}}_{\\text{显存与稀疏}} \\;+\\; \\underbrace{\\text{SSM } O(L)}_{\\text{超长文本}}',
    keyInsight:
      '最前沿的 AI 突破从来不是玄学黑盒——它只是把旋转矩阵、向量归一化、低秩分解、稀疏路由与线性动力系统这几颗数学明珠优雅地串成了一条项链。',
    durationMs: 10000,
    sandboxHint: '自由切换顶部 4 个实验室标签，所有 2D/3D 交互参数全面解锁',
    symbols: ['rope-matrix', 'rmsnorm', 'moe-gate', 'big-o-L2'],
  },
];

const ROPE_CAMERA_PRESETS: Record<number, CameraPreset> = {
  0: { position: [0.5, 2.5, 10.8], target: [0, 0, 0] },
  1: { position: [2.8, 1.8, 9.8], target: [0.2, 0, 0] },
  6: { position: [0.8, 2.4, 10.5], target: [0, 0, 0] },
};

const ModernLlmArchitecturesLesson: React.FC = () => {
  const { markCompleted } = useLearning();

  // Active View Tab & Sub-Tab
  const [activeTab, setActiveTab] = useState<MainTab>('rope');
  const [gqaMoeSub, setGqaMoeSub] = useState<GqaMoeSubTab>('kv');

  // Lab 1: 3D RoPE state
  const [posM, setPosM] = useState<number>(5);
  const [posN, setPosN] = useState<number>(2);
  const [thetaFast, setThetaFast] = useState<number>(0.72);
  const [thetaSlow, setThetaSlow] = useState<number>(0.18);
  const [showRelativeBridge, setShowRelativeBridge] = useState<boolean>(false);
  const [shiftPulseKey, setShiftPulseKey] = useState<number>(0);
  const [cameraPresetKey, setCameraPresetKey] = useState<number>(0);

  // Lab 2: RMSNorm + SwiGLU state
  const [spreadScale, setSpreadScale] = useState<number>(1.35);
  const [gamma, setGamma] = useState<number>(1.0);
  const [normBlend, setNormBlend] = useState<number>(1.0);
  const [probeX, setProbeX] = useState<number>(1.45);
  const [gateW1, setGateW1] = useState<number>(1.15);
  const [signalW3, setSignalW3] = useState<number>(0.85);

  // Lab 3: GQA / MLA & Sparse MoE state
  const [kvArch, setKvArch] = useState<KvArchType>('gqa');
  const [moeTokenType, setMoeTokenType] = useState<MoeTokenType>('code');
  const [moeTopK, setMoeTopK] = useState<number>(2);

  // Lab 4: O(L^2) vs SSM state
  const [seqLenK, setSeqLenK] = useState<number>(32);
  const [ssmDecayA, setSsmDecayA] = useState<number>(0.86);

  // Smoothly interpolate continuous 2D parameters for Manim-like fluid transitions
  const smooth2D = useSmoothNumbers(
    {
      spreadScale,
      gamma,
      normBlend,
      probeX,
      gateW1,
      signalW3,
      seqLenK,
      ssmDecayA,
    },
    8,
  );

  // Choreography timers for automatic narrative demonstrations
  const timersRef = useRef<number[]>([]);
  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const handleShiftBoth = useCallback(
    (delta: number) => {
      const maxUp = 12 - Math.max(posM, posN);
      const maxDown = Math.min(posM, posN);
      const applied = delta > 0 ? Math.min(delta, maxUp) : -Math.min(-delta, maxDown);
      if (applied === 0) {
        // Wrap back toward 0 keeping relative distance (posM - posN) strictly identical
        const baseShift = Math.min(posM, posN);
        if (delta > 0 && baseShift > 0) {
          setPosM(posM - baseShift);
          setPosN(posN - baseShift);
          setShiftPulseKey((k) => k + 1);
          soundEngine.playTick(760);
        }
        return;
      }
      setPosM(posM + applied);
      setPosN(posN + applied);
      setShiftPulseKey((k) => k + 1);
      soundEngine.playTick(delta > 0 ? 840 : 640);
    },
    [posM, posN],
  );

  const handleBeatChange = useCallback(
    (idx: number) => {
      clearTimers();
      switch (idx) {
        case 0: // Beat 1: RoPE intro
          setActiveTab('rope');
          setPosM(6);
          setPosN(2);
          setThetaFast(0.72);
          setThetaSlow(0.18);
          setShowRelativeBridge(false);
          setCameraPresetKey(0);
          break;
        case 1: // Beat 2: RoPE shift invariance live demo!
          setActiveTab('rope');
          setPosM(5);
          setPosN(2);
          setThetaFast(0.72);
          setThetaSlow(0.18);
          setShowRelativeBridge(true);
          setCameraPresetKey(1);
          timersRef.current.push(
            window.setTimeout(() => {
              setPosM(8);
              setPosN(5);
              setShiftPulseKey((k) => k + 1);
              soundEngine.playTick(840);
            }, 2200),
            window.setTimeout(() => {
              setPosM(11);
              setPosN(8);
              setShiftPulseKey((k) => k + 1);
              soundEngine.playTick(920);
            }, 4800),
          );
          break;
        case 2: // Beat 3: RMSNorm + SwiGLU
          setActiveTab('norm');
          setSpreadScale(1.65);
          setGamma(1.0);
          setNormBlend(0.15);
          setProbeX(1.4);
          setGateW1(1.15);
          setSignalW3(0.85);
          timersRef.current.push(
            window.setTimeout(() => setNormBlend(1.0), 700),
          );
          break;
        case 3: // Beat 4: MHA -> GQA -> MLA
          setActiveTab('gqa-moe');
          setGqaMoeSub('kv');
          setKvArch('mha');
          timersRef.current.push(
            window.setTimeout(() => {
              setKvArch('gqa');
              soundEngine.playTick(760);
            }, 2400),
            window.setTimeout(() => {
              setKvArch('mla');
              soundEngine.playTick(880);
            }, 5200),
          );
          break;
        case 4: // Beat 5: Sparse MoE
          setActiveTab('gqa-moe');
          setGqaMoeSub('moe');
          setMoeTokenType('code');
          setMoeTopK(2);
          timersRef.current.push(
            window.setTimeout(() => {
              setMoeTokenType('poetry');
              soundEngine.playTick(780);
            }, 3400),
          );
          break;
        case 5: // Beat 6: O(L^2) vs SSM
          setActiveTab('ssm');
          setSeqLenK(4);
          setSsmDecayA(0.86);
          timersRef.current.push(
            window.setTimeout(() => {
              setSeqLenK(64);
              soundEngine.playTick(700);
            }, 1400),
            window.setTimeout(() => {
              setSeqLenK(128);
              soundEngine.playTick(820);
            }, 4200),
          );
          break;
        case 6: // Beat 7: Free panoramic sandbox
          setShowRelativeBridge(true);
          setCameraPresetKey(6);
          break;
      }
    },
    [clearTimers],
  );

  const director = useDirector(BEATS, {
    onBeatChange: handleBeatChange,
    onComplete: () => markCompleted(META.id),
  });

  const handleUserInteract = useCallback(() => {
    clearTimers();
    director.pause();
  }, [clearTimers, director]);

  const handleResetSandbox = useCallback(() => {
    clearTimers();
    director.pause();
    if (activeTab === 'rope') {
      setPosM(5);
      setPosN(2);
      setThetaFast(0.72);
      setThetaSlow(0.18);
      setShowRelativeBridge(true);
      setCameraPresetKey((k) => k + 1);
    } else if (activeTab === 'norm') {
      setSpreadScale(1.4);
      setGamma(1.0);
      setNormBlend(1.0);
      setProbeX(1.45);
      setGateW1(1.15);
      setSignalW3(0.85);
    } else if (activeTab === 'gqa-moe') {
      setKvArch('gqa');
      setMoeTokenType('code');
      setMoeTopK(2);
    } else {
      setSeqLenK(32);
      setSsmDecayA(0.86);
    }
    soundEngine.playTick(720);
  }, [activeTab, clearTimers, director]);

  const switchMainTab = (tab: MainTab) => {
    handleUserInteract();
    setActiveTab(tab);
    if (tab === 'rope') {
      setShowRelativeBridge(true);
    }
    soundEngine.playTick(820);
  };

  // Top-left 4-view lab switcher tabs
  const stageTopOverlay = (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="inline-flex flex-wrap items-center rounded-xl border border-slate-700/75 bg-[#0B0E14]/90 p-1 backdrop-blur-md shadow-xl gap-0.5">
        <button
          type="button"
          onClick={() => switchMainTab('rope')}
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
            activeTab === 'rope'
              ? 'bg-[#58C4DD] text-[#0B0E14] shadow-sm'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
          }`}
        >
          <Orbit className="w-3 h-3" />
          ① 3D RoPE
        </button>
        <button
          type="button"
          onClick={() => switchMainTab('norm')}
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
            activeTab === 'norm'
              ? 'bg-[#83C167] text-[#0B0E14] shadow-sm'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
          }`}
        >
          <Activity className="w-3 h-3" />
          ② RMSNorm/SwiGLU
        </button>
        <button
          type="button"
          onClick={() => switchMainTab('gqa-moe')}
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
            activeTab === 'gqa-moe'
              ? 'bg-[#F472B6] text-[#0B0E14] shadow-sm'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
          }`}
        >
          <GitBranch className="w-3 h-3" />
          ③ GQA/MLA &amp; MoE
        </button>
        <button
          type="button"
          onClick={() => switchMainTab('ssm')}
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
            activeTab === 'ssm'
              ? 'bg-[#FF862F] text-[#0B0E14] shadow-sm'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
          }`}
        >
          <TrendingUp className="w-3 h-3" />
          ④ O(L²) vs SSM
        </button>
      </div>

      {/* Inline quick sub-mode pill when viewing Tab ③ */}
      {activeTab === 'gqa-moe' && (
        <div className="inline-flex items-center rounded-xl border border-[#F472B6]/45 bg-[#0B0E14]/90 p-0.5 backdrop-blur-md shadow-lg">
          <button
            type="button"
            onClick={() => {
              handleUserInteract();
              setGqaMoeSub('kv');
              soundEngine.playTick(760);
            }}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              gqaMoeSub === 'kv'
                ? 'bg-[#F472B6]/25 text-[#F472B6]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            GQA / MLA 显存
          </button>
          <button
            type="button"
            onClick={() => {
              handleUserInteract();
              setGqaMoeSub('moe');
              soundEngine.playTick(820);
            }}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              gqaMoeSub === 'moe'
                ? 'bg-[#9A72AC]/30 text-[#E9D5FF]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Sparse MoE 路由
          </button>
        </div>
      )}
    </div>
  );

  // Visual Stage Slot
  const stage =
    activeTab === 'rope' ? (
      <RopeScene3D
        posM={posM}
        posN={posN}
        thetaFast={thetaFast}
        thetaSlow={thetaSlow}
        showRelativeBridge={showRelativeBridge}
        shiftPulseKey={shiftPulseKey}
        cameraPreset={ROPE_CAMERA_PRESETS[cameraPresetKey] ?? ROPE_CAMERA_PRESETS[0]}
        presetKey={cameraPresetKey}
      />
    ) : activeTab === 'norm' ? (
      <NormActivation2D
        spreadScale={smooth2D.spreadScale}
        gamma={smooth2D.gamma}
        normBlend={smooth2D.normBlend}
        probeX={smooth2D.probeX}
        gateW1={smooth2D.gateW1}
        signalW3={smooth2D.signalW3}
        onChangeProbeX={(nx) => setProbeX(nx)}
        onUserInteract={handleUserInteract}
      />
    ) : activeTab === 'gqa-moe' ? (
      <GqaMoeSsm2D
        mode={gqaMoeSub}
        kvArch={kvArch}
        onSelectKvArch={(arch) => {
          handleUserInteract();
          setKvArch(arch);
          soundEngine.playTick(760);
        }}
        moeTokenType={moeTokenType}
        moeTopK={moeTopK}
        onSelectTokenType={(t) => {
          handleUserInteract();
          setMoeTokenType(t);
          soundEngine.playTick(820);
        }}
        seqLenK={Math.round(smooth2D.seqLenK)}
        ssmDecayA={smooth2D.ssmDecayA}
      />
    ) : (
      <GqaMoeSsm2D
        mode="ssm"
        kvArch={kvArch}
        moeTokenType={moeTokenType}
        moeTopK={moeTopK}
        seqLenK={Math.max(1, Math.round(smooth2D.seqLenK))}
        ssmDecayA={smooth2D.ssmDecayA}
      />
    );

  // Dynamic Sandbox Controls tailored to the active Lab
  const controls =
    activeTab === 'rope' ? (
      <div className="space-y-3.5 text-xs">
        {/* Highlighted Shift Invariance Action Bar */}
        <div className="rounded-xl border border-[#F7D060]/40 bg-[#F7D060]/10 p-2.5 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#F7D060] flex items-center gap-1.5">
              <ArrowRightLeft className="w-3.5 h-3.5" />
              平移不变性奇迹测试
            </span>
            <span className="font-mono text-slate-300">
              m − n = <strong className="text-[#F7D060]">{posM - posN}</strong>
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => {
                handleUserInteract();
                setShowRelativeBridge(true);
                handleShiftBoth(-3);
              }}
              className="rounded-lg border border-slate-700 bg-slate-900/90 py-1.5 font-mono text-[11px] font-semibold text-slate-200 hover:border-[#F7D060]/60 hover:text-white transition-colors cursor-pointer"
            >
              整体 −3
            </button>
            <button
              type="button"
              onClick={() => {
                handleUserInteract();
                setShowRelativeBridge(true);
                handleShiftBoth(3);
              }}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#F7D060]/70 bg-[#F7D060]/22 py-1.5 text-[11px] font-bold text-[#F7D060] hover:bg-[#F7D060]/32 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              整体平移 +3（m+3, n+3）
            </button>
          </div>
        </div>

        {/* Position m & n sliders */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#83C167] font-semibold">Query 位置 m</span>
              <span className="font-mono font-bold text-[#83C167]">{posM}</span>
            </div>
            <input
              type="range"
              min={0}
              max={12}
              step={1}
              value={posM}
              onChange={(e) => {
                handleUserInteract();
                setPosM(parseInt(e.target.value, 10));
                soundEngine.playTick(680);
              }}
              className="w-full accent-[#83C167] cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#FC6255] font-semibold">Key 位置 n</span>
              <span className="font-mono font-bold text-[#FC6255]">{posN}</span>
            </div>
            <input
              type="range"
              min={0}
              max={12}
              step={1}
              value={posN}
              onChange={(e) => {
                handleUserInteract();
                setPosN(parseInt(e.target.value, 10));
                soundEngine.playTick(620);
              }}
              className="w-full accent-[#FC6255] cursor-pointer"
            />
          </div>
        </div>

        {/* Fast / Slow channel rotation frequencies */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#58C4DD] font-medium">高频 θ₁</span>
              <ScrubNumber
                value={thetaFast}
                onChange={(v) => {
                  handleUserInteract();
                  setThetaFast(v);
                }}
                min={0.3}
                max={1.4}
                step={0.04}
                precision={2}
                color="#58C4DD"
              />
            </div>
            <input
              type="range"
              min={0.3}
              max={1.4}
              step={0.04}
              value={thetaFast}
              onChange={(e) => {
                handleUserInteract();
                setThetaFast(parseFloat(e.target.value));
              }}
              className="w-full accent-[#58C4DD] cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#F7D060] font-medium">低频 θ₂</span>
              <ScrubNumber
                value={thetaSlow}
                onChange={(v) => {
                  handleUserInteract();
                  setThetaSlow(v);
                }}
                min={0.06}
                max={0.45}
                step={0.02}
                precision={2}
                color="#F7D060"
              />
            </div>
            <input
              type="range"
              min={0.06}
              max={0.45}
              step={0.02}
              value={thetaSlow}
              onChange={(e) => {
                handleUserInteract();
                setThetaSlow(parseFloat(e.target.value));
              }}
              className="w-full accent-[#F7D060] cursor-pointer"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            handleUserInteract();
            setShowRelativeBridge((v) => !v);
          }}
          className={`w-full rounded-lg border py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
            showRelativeBridge
              ? 'border-[#F7D060]/55 bg-[#F7D060]/15 text-[#F7D060]'
              : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:text-slate-200'
          }`}
        >
          {showRelativeBridge ? '✓ 显示相对夹角投影与距离桥' : '显示相对夹角投影与距离桥'}
        </button>
      </div>
    ) : activeTab === 'norm' ? (
      <div className="space-y-3.5 text-xs">
        {/* RMSNorm Spread & Gain */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-300 font-medium">原始向量发散倍率（模拟梯度爆炸/衰减）</span>
            <ScrubNumber
              value={spreadScale}
              onChange={(v) => {
                handleUserInteract();
                setSpreadScale(v);
              }}
              min={0.3}
              max={2.6}
              step={0.05}
              precision={2}
              suffix="×"
              color="#FC6255"
            />
          </div>
          <input
            type="range"
            min={0.3}
            max={2.6}
            step={0.05}
            value={spreadScale}
            onChange={(e) => {
              handleUserInteract();
              setSpreadScale(parseFloat(e.target.value));
            }}
            className="w-full accent-[#FC6255] cursor-pointer"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#83C167] font-medium">RMSNorm 增益 γ</span>
              <span className="font-mono font-bold text-[#83C167]">{gamma.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.05}
              value={gamma}
              onChange={(e) => {
                handleUserInteract();
                setGamma(parseFloat(e.target.value));
              }}
              className="w-full accent-[#83C167] cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#5CD0B3] font-medium">归一化投影进度</span>
              <span className="font-mono font-bold text-[#5CD0B3]">{Math.round(normBlend * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={normBlend}
              onChange={(e) => {
                handleUserInteract();
                setNormBlend(parseFloat(e.target.value));
              }}
              className="w-full accent-[#5CD0B3] cursor-pointer"
            />
          </div>
        </div>

        <div className="border-t border-slate-800 pt-2.5 space-y-2.5">
          {/* SwiGLU Probe x */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#F472B6] font-medium">SwiGLU 输入探测值 x</span>
              <ScrubNumber
                value={probeX}
                onChange={(v) => {
                  handleUserInteract();
                  setProbeX(v);
                }}
                min={-3.8}
                max={3.8}
                step={0.05}
                precision={2}
                color="#F472B6"
              />
            </div>
            <input
              type="range"
              min={-3.8}
              max={3.8}
              step={0.05}
              value={probeX}
              onChange={(e) => {
                handleUserInteract();
                setProbeX(parseFloat(e.target.value));
              }}
              className="w-full accent-[#F472B6] cursor-pointer"
            />
          </div>

          {/* Gate weight W1 & Linear signal weight W3 */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#F7D060]">门控权重 W₁</span>
                <span className="font-mono text-[#F7D060]">{gateW1.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.2}
                step={0.05}
                value={gateW1}
                onChange={(e) => {
                  handleUserInteract();
                  setGateW1(parseFloat(e.target.value));
                }}
                className="w-full accent-[#F7D060] cursor-pointer"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#58C4DD]">信号权重 W₃</span>
                <span className="font-mono text-[#58C4DD]">{signalW3.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={1.8}
                step={0.05}
                value={signalW3}
                onChange={(e) => {
                  handleUserInteract();
                  setSignalW3(parseFloat(e.target.value));
                }}
                className="w-full accent-[#58C4DD] cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>
    ) : activeTab === 'gqa-moe' ? (
      <div className="space-y-3.5 text-xs">
        {/* Sub-lab Switcher inside Controls */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-900/85 p-1 border border-slate-800">
          <button
            type="button"
            onClick={() => {
              handleUserInteract();
              setGqaMoeSub('kv');
            }}
            className={`rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              gqaMoeSub === 'kv'
                ? 'bg-[#F472B6]/20 text-[#F472B6] border border-[#F472B6]/50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            GQA / MLA 显存压缩
          </button>
          <button
            type="button"
            onClick={() => {
              handleUserInteract();
              setGqaMoeSub('moe');
            }}
            className={`rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              gqaMoeSub === 'moe'
                ? 'bg-[#9A72AC]/25 text-[#E9D5FF] border border-[#9A72AC]/55'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Sparse MoE 稀疏路由
          </button>
        </div>

        {gqaMoeSub === 'kv' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1.5">
              {(['mha', 'gqa', 'mqa', 'mla'] as KvArchType[]).map((id) => {
                const s = KV_ARCH_SPECS[id];
                const selected = kvArch === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      handleUserInteract();
                      setKvArch(id);
                      soundEngine.playTick(780);
                    }}
                    className="rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer"
                    style={{
                      borderColor: selected ? s.color : 'rgba(51, 65, 85, 0.75)',
                      backgroundColor: selected ? `${s.color}20` : 'rgba(15, 23, 42, 0.65)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-xs" style={{ color: s.color }}>
                        {s.label}
                      </span>
                      <span className="font-mono text-[10px] text-slate-300">
                        {Math.round(s.kvRatio * 100)}%
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{s.models}</div>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-slate-700/70 bg-[#0B0E14]/90 p-2.5 font-mono text-[11px] space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">KV 显存占用 (70B@32K)</span>
                <span className="font-bold" style={{ color: KV_ARCH_SPECS[kvArch].color }}>
                  {KV_ARCH_SPECS[kvArch].memGB.toFixed(1)} GB
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">较标准 MHA 节省显存</span>
                <span className="text-[#83C167] font-bold">
                  {Math.round((1 - KV_ARCH_SPECS[kvArch].kvRatio) * 100)}%
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className="text-slate-300 font-medium">选择输入 Token 语义领域</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(['code', 'math', 'poetry', 'translate'] as MoeTokenType[]).map((tid) => {
                  const ts = MOE_TOKEN_SPECS[tid];
                  const selected = moeTokenType === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => {
                        handleUserInteract();
                        setMoeTokenType(tid);
                        soundEngine.playTick(820);
                      }}
                      className="rounded-lg border px-2.5 py-1.5 text-left transition-all cursor-pointer flex items-center justify-between"
                      style={{
                        borderColor: selected ? ts.color : 'rgba(51, 65, 85, 0.75)',
                        backgroundColor: selected ? `${ts.color}20` : 'rgba(15, 23, 42, 0.65)',
                        color: selected ? '#FFFFFF' : '#94A3B8',
                      }}
                    >
                      <span className="font-semibold">{ts.label}</span>
                      <span className="font-mono text-[10px]" style={{ color: ts.color }}>
                        {ts.sample}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-medium">每 Token 唤醒专家数 Top-k</span>
                <span className="font-mono font-bold text-[#F7D060]">
                  Top-{moeTopK} / 8 ({Math.round((moeTopK / 8) * 100)}%)
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={4}
                step={1}
                value={moeTopK}
                onChange={(e) => {
                  handleUserInteract();
                  setMoeTopK(parseInt(e.target.value, 10));
                  soundEngine.playTick(680 + parseInt(e.target.value, 10) * 60);
                }}
                className="w-full accent-[#F7D060] cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-500">
                <span>Top-1 (8× 加速)</span>
                <span>Top-2 (经典配置)</span>
                <span>Top-4 (2× 加速)</span>
              </div>
            </div>
          </div>
        )}
      </div>
    ) : (
      <div className="space-y-3.5 text-xs">
        {/* Context length L slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-300 font-medium flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[#FF862F]" />
              上下文长度 L
            </span>
            <span className="font-mono font-bold text-[#FF862F]">{seqLenK}K Tokens</span>
          </div>
          <input
            type="range"
            min={1}
            max={128}
            step={1}
            value={seqLenK}
            onChange={(e) => {
              handleUserInteract();
              setSeqLenK(parseInt(e.target.value, 10));
            }}
            className="w-full accent-[#FF862F] cursor-pointer"
          />
          <div className="grid grid-cols-4 gap-1.5">
            {[1, 8, 32, 128].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => {
                  handleUserInteract();
                  setSeqLenK(v);
                  soundEngine.playTick(620 + v * 2);
                }}
                className={`rounded-lg py-1 font-mono text-[11px] font-semibold border transition-colors cursor-pointer ${
                  seqLenK === v
                    ? 'border-[#FF862F] bg-[#FF862F]/20 text-[#FF862F]'
                    : 'border-slate-700/70 bg-slate-900/70 text-slate-400 hover:text-white'
                }`}
              >
                {v}K
              </button>
            ))}
          </div>
        </div>

        {/* SSM State retention A_bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[#83C167] font-medium">SSM 状态衰减矩阵 Ā（记忆保留率）</span>
            <span className="font-mono font-bold text-[#83C167]">{ssmDecayA.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={0.98}
            step={0.02}
            value={ssmDecayA}
            onChange={(e) => {
              handleUserInteract();
              setSsmDecayA(parseFloat(e.target.value));
            }}
            className="w-full accent-[#83C167] cursor-pointer"
          />
        </div>

        {/* Live Complexity Ratio Box */}
        <div className="rounded-xl border border-slate-700/70 bg-[#0B0E14]/90 p-2.5 space-y-1.5 font-mono text-[11px]">
          <div className="flex justify-between">
            <span className="text-slate-400">Transformer 相对算力 L²</span>
            <span className="text-[#FC6255] font-bold">{(seqLenK * seqLenK).toLocaleString()}×</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Mamba / SSM 相对算力 L</span>
            <span className="text-[#83C167] font-bold">{seqLenK.toLocaleString()}×</span>
          </div>
          <div className="pt-1 border-t border-slate-800 text-center">
            <MathTex tex={`\\frac{O(L^2)}{O(L)} = L \\approx {\\color{#F7D060}${seqLenK}\\times}\\text{ 复杂度差距}`} />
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

export default ModernLlmArchitecturesLesson;
