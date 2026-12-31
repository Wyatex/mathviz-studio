import type { LessonBeat } from '@/types/lesson';
import type { Vec3 } from '@/engine/math/core';

export type TransformerStageTab = 'embedding3d' | 'attention2d' | 'sampling2d';

export interface WordEmbedding3D {
  id: string;
  label: string;
  en: string;
  cluster: 'royalty' | 'animal' | 'fruit' | 'tech';
  color: string;
  vec: Vec3;
}

export interface ClusterMeta {
  id: 'royalty' | 'animal' | 'fruit' | 'tech';
  name: string;
  color: string;
  center: Vec3;
  radius: number;
}

export const EMBEDDING_CLUSTERS: ClusterMeta[] = [
  {
    id: 'royalty',
    name: '王室 · 人物',
    color: '#F7D060',
    center: [2.12, 1.35, -0.14],
    radius: 1.85,
  },
  {
    id: 'animal',
    name: '动物',
    color: '#83C167',
    center: [-2.0, 1.15, 1.95],
    radius: 0.95,
  },
  {
    id: 'fruit',
    name: '水果',
    color: '#FC6255',
    center: [-2.0, -1.35, -1.85],
    radius: 0.95,
  },
  {
    id: 'tech',
    name: '科技 · 数学',
    color: '#58C4DD',
    center: [0.75, -1.95, 1.8],
    radius: 0.95,
  },
];

/**
 * 10 classic Chinese word embeddings arranged in 3D semantic space.
 * Notice the exact semantic parallelogram:
 *   e(国王) - e(男人) + e(女人) = [2.2, 2.25, -1.3] ≈ e(王后) = [2.24, 2.30, -1.26]
 */
export const EMBEDDING_WORDS: WordEmbedding3D[] = [
  { id: 'king', label: '国王', en: 'King', cluster: 'royalty', color: '#F7D060', vec: [2.1, 2.3, 0.9] },
  { id: 'queen', label: '王后', en: 'Queen', cluster: 'royalty', color: '#F472B6', vec: [2.24, 2.3, -1.26] },
  { id: 'man', label: '男人', en: 'Man', cluster: 'royalty', color: '#FF862F', vec: [2.0, 0.4, 1.0] },
  { id: 'woman', label: '女人', en: 'Woman', cluster: 'royalty', color: '#E879F9', vec: [2.1, 0.35, -1.2] },
  { id: 'cat', label: '猫', en: 'Cat', cluster: 'animal', color: '#83C167', vec: [-2.2, 1.3, 1.7] },
  { id: 'dog', label: '狗', en: 'Dog', cluster: 'animal', color: '#5CD0B3', vec: [-1.8, 1.0, 2.2] },
  { id: 'apple', label: '苹果', en: 'Apple', cluster: 'fruit', color: '#FC6255', vec: [-2.3, -1.2, -1.6] },
  { id: 'banana', label: '香蕉', en: 'Banana', cluster: 'fruit', color: '#FB923C', vec: [-1.7, -1.5, -2.1] },
  { id: 'code', label: '代码', en: 'Code', cluster: 'tech', color: '#58C4DD', vec: [0.4, -2.1, 1.6] },
  { id: 'matrix', label: '矩阵', en: 'Matrix', cluster: 'tech', color: '#9A72AC', vec: [1.1, -1.8, 2.0] },
];

export const EMBEDDING_BY_ID: Record<string, WordEmbedding3D> = Object.fromEntries(
  EMBEDDING_WORDS.map((w) => [w.id, w]),
);

// ==========================================
// Stage 2: 6-Token QKV Self-Attention Data
// ==========================================

export interface SentenceToken {
  id: number;
  text: string;
  role: string;
  color: string;
  embedding: [number, number, number, number];
}

export const SENTENCE_TOKENS: SentenceToken[] = [
  { id: 0, text: '疲惫', role: '状态形容词', color: '#F7D060', embedding: [0.22, 0.94, 0.14, 0.12] },
  { id: 1, text: '的', role: '结构助词', color: '#94A3B8', embedding: [0.12, 0.30, 0.08, 0.88] },
  { id: 2, text: '小猫', role: '实体主语', color: '#83C167', embedding: [0.95, 0.25, 0.20, 0.10] },
  { id: 3, text: '追逐', role: '核心动词', color: '#58C4DD', embedding: [0.26, 0.16, 0.95, 0.18] },
  { id: 4, text: '着', role: '动态助词', color: '#9A72AC', embedding: [0.10, 0.12, 0.56, 0.86] },
  { id: 5, text: '它', role: '待消解代词', color: '#F472B6', embedding: [0.34, 0.18, 0.14, 0.72] },
];

export const VALUE_CHANNELS = ['动物主体', '疲惫状态', '追逐动作', '语法连接'] as const;

export type AttentionHeadId = 'coreference' | 'modifier' | 'local';

export interface AttentionHeadPreset {
  id: AttentionHeadId;
  shortName: string;
  name: string;
  accentColor: string;
  description: string;
  queries: number[][];
  keys: number[][];
  values: number[][];
}

function buildLocalPosVectors(offset: number, scale: number): number[][] {
  return SENTENCE_TOKENS.map((_, i) => {
    const p = i + offset;
    return [
      scale * Math.cos(p * 0.58),
      scale * Math.sin(p * 0.58),
      scale * 0.85 * Math.cos(p * 1.16),
      scale * 0.85 * Math.sin(p * 1.16),
    ];
  });
}

export const ATTENTION_HEADS: AttentionHeadPreset[] = [
  {
    id: 'coreference',
    shortName: 'Head 1 · 指代消解头',
    name: 'Head 1：指代消解头（找主语）',
    accentColor: '#F472B6',
    description: '专精于追踪代词指向：当处理“它”时，约 68% 的注意力直指“小猫”，22% 关注修饰语“疲惫”。',
    queries: [
      [0.6, 1.5, 0.2, 0.1],
      [0.4, 1.8, 0.1, 0.5],
      [1.4, 1.4, 0.2, 0.0],
      [2.1, 0.3, 1.2, 0.0],
      [0.4, 0.1, 2.2, 0.5],
      [2.4, 1.5, 0.2, 0.0], // "它" -> Q dot K / sqrt(4) yields ~68% 小猫 + ~22% 疲惫
    ],
    keys: [
      [0.5, 1.85, 0.0, 0.0],
      [-0.3, -0.05, 0.0, 1.2],
      [2.55, 0.08, 0.0, 0.0],
      [0.1, 0.05, 1.6, 0.0],
      [-0.6, -0.5, 0.4, 1.3],
      [0.0, 0.0, 0.0, 1.5],
    ],
    values: [
      [0.14, 0.96, 0.10, 0.08],
      [0.10, 0.22, 0.06, 0.86],
      [0.96, 0.28, 0.18, 0.06],
      [0.24, 0.12, 0.95, 0.14],
      [0.08, 0.06, 0.50, 0.88],
      [0.28, 0.15, 0.10, 0.66],
    ],
  },
  {
    id: 'modifier',
    shortName: 'Head 2 · 修饰语头',
    name: 'Head 2：修饰与动作绑定头',
    accentColor: '#F7D060',
    description: '专门捕捉定语修饰与动宾关系：“小猫”强烈吸收“疲惫”，“着”紧扣“追逐”，“它”同时关注动作“追逐”与状态“疲惫”。',
    queries: [
      [1.8, 0.2, 0.0, 0.2],
      [2.2, 0.3, 0.0, 0.4],
      [2.4, 0.6, 0.0, 0.1],
      [1.2, 1.9, 0.3, 0.0],
      [0.1, 0.2, 2.6, 0.3],
      [1.55, 0.35, 2.05, 0.0],
    ],
    keys: [
      [2.25, 0.2, 0.0, 0.0],
      [0.85, 0.35, 0.0, 1.2],
      [0.3, 2.15, 0.0, 0.0],
      [0.0, 0.3, 2.35, 0.0],
      [-0.3, 0.0, 0.8, 1.3],
      [0.0, 0.35, 0.2, 1.35],
    ],
    values: [
      [0.18, 0.98, 0.12, 0.10],
      [0.12, 0.34, 0.08, 0.80],
      [0.92, 0.32, 0.20, 0.08],
      [0.26, 0.14, 0.98, 0.12],
      [0.10, 0.08, 0.62, 0.84],
      [0.24, 0.16, 0.18, 0.62],
    ],
  },
  {
    id: 'local',
    shortName: 'Head 3 · 局部邻近头',
    name: 'Head 3：局部邻近与语法窗口头',
    accentColor: '#5CD0B3',
    description: '只聚焦当前词与紧邻前驱词，形成经典的下对角线带状热力图，负责维护局部词序与短语结构。',
    queries: buildLocalPosVectors(-0.45, 2.35),
    keys: buildLocalPosVectors(0, 2.35),
    values: [
      [0.15, 0.90, 0.12, 0.18],
      [0.14, 0.42, 0.10, 0.88],
      [0.94, 0.35, 0.16, 0.14],
      [0.34, 0.15, 0.92, 0.20],
      [0.12, 0.10, 0.68, 0.85],
      [0.32, 0.18, 0.22, 0.72],
    ],
  },
];

// ==========================================
// Stage 3: Next-Token Temperature Sampling Data
// ==========================================

export interface CandidateToken {
  id: string;
  text: string;
  logit: number;
  color: string;
  tier: string;
}

export const SAMPLING_PROMPT = '小猫 跳上了';

export const CANDIDATE_TOKENS: CandidateToken[] = [
  { id: 'sofa', text: '沙发', logit: 3.4, color: '#58C4DD', tier: '最常规' },
  { id: 'window', text: '窗台', logit: 2.9, color: '#83C167', tier: '高概率' },
  { id: 'desk', text: '书桌', logit: 2.2, color: '#5CD0B3', tier: '自然合理' },
  { id: 'roof', text: '屋顶', logit: 1.1, color: '#F7D060', tier: '略有想象' },
  { id: 'keyboard', text: '键盘', logit: 0.4, color: '#FF862F', tier: '幽默意外' },
  { id: 'moon', text: '月球', logit: -0.7, color: '#F472B6', tier: '天马行空' },
];

// ==========================================
// 7 Flagship 3Blue1Brown-Style Narrative Beats
// ==========================================

export const LESSON_BEATS: LessonBeat[] = [
  {
    id: 'embedding-3d',
    title: '词嵌入 Embedding：把文字变成 3D 几何向量',
    subtitle: '大模型并不认识汉字——它把每个词映射成高维语义星空中的一枚发光箭头',
    narration:
      'Transformer 处理语言的第一步，是把离散的词语（Token）翻译成连续的实数向量 eᵢ ∈ ℝᵈ。在大模型的高维空间里（这里投影为 3D 星空），语义相近的词会自动聚集成星团：\n「猫」与「狗」靠得很近，「苹果」与「香蕉」抱团在一起。\n\n更神奇的是，语义关系变成了纯粹的几何方向！观察画面中发光的平行四边形：从「男人」指向「国王」的箭头（+皇室），与从「女人」指向「王后」的箭头几乎完全平行！',
    formula:
      '\\color{#F7D060}{\\vec{e}_{\\text{国王}}} - \\color{#FF862F}{\\vec{e}_{\\text{男人}}} + \\color{#E879F9}{\\vec{e}_{\\text{女人}}} \\approx \\color{#F472B6}{\\vec{e}_{\\text{王后}}}',
    keyInsight:
      '余弦相似度衡量两个词向量的夹角：同方向接近 +1（语义相近），垂直接近 0（毫不相干）。语言逻辑就这样转化为可微分的线性代数！',
    durationMs: 9000,
    sandboxHint: '拖拽旋转 3D 语义星空 · 点击任意词向量对比余弦相似度',
    symbols: ['token-emb', 'vec-v', 'dot-product'],
  },
  {
    id: 'qkv-projection',
    title: 'Q、K、V 投影：每个词的“问题、标签与内容”',
    subtitle: '静态词向量无法区分语境，每个词必须分身出查询 Q、键 K 与值 V 三个角色',
    narration:
      '单独看「它」这个词，词典里的静态向量根本不知道它指代什么。为了让词语之间互相“对话”并融合上下文，自注意力机制用三个可学习的线性变换矩阵 W_Q、W_K、W_V，把每个词向量同时投射成三种角色：\n• 查询 Q（绿）：我在寻找什么线索？（如「它」在问：“谁是我指代的动物？”）\n• 键 K（红）：我身上贴着什么检索标签？（如「小猫」贴着“动物实体”）\n• 值 V（蓝）：一旦被选中，我能贡献什么真正的语义信息。',
    formula:
      '\\color{#83C167}{Q} = X W_Q, \\qquad \\color{#FC6255}{K} = X W_K, \\qquad \\color{#58C4DD}{V} = X W_V',
    keyInsight:
      '把自注意力想象成一座智能图书馆：Q 是你脑海里的检索问题，K 是书脊上的分类标签，V 则是翻开书后真正读到的内容。',
    durationMs: 9000,
    sandboxHint: '点击底部任意词卡，看它的向量如何经 W_Q / W_K / W_V 投射并发出查询脉冲',
    symbols: ['qkv-matrices', 'matrix-A', 'vec-v'],
  },
  {
    id: 'scaled-dot-product',
    title: '点积打分与缩放 QKᵀ / √d_k',
    subtitle: '一次矩阵乘法批量算出全句两两相关性，再除以 √d_k 防止梯度饱和',
    narration:
      '如何判断第 i 个词的查询 Qᵢ 与第 j 个词的标签 Kⱼ 匹不匹配？线性代数给出了最快、最自然的答案——点积 Qᵢ · Kⱼ！两个向量方向越一致，点积得分越高；写成矩阵形式 QKᵀ 就能在 GPU 上一次性并行算出 6×6 的全句相关性矩阵。\n\n为什么要除以 √d_k？因为当维度 d_k 很大（如 64 或 128）时，点积的方差会放大 d_k 倍，极大值会让后面的 Softmax 坍缩成非 0 即 1 的硬开关，导致梯度几乎消失。除以 √d_k 刚好把方差稳回 1！',
    formula:
      '\\text{Score}(Q, K) = \\frac{\\color{#83C167}{Q}\\color{#FC6255}{K^T}}{\\color{#5CD0B3}{\\sqrt{d_k}}}',
    keyInsight:
      '试着拖动右侧的“缩放温度/锐度”滑块！当去掉 √d_k 缩放时，高分项会瞬间吞噬 99.9% 的权重，模型失去平滑学习的能力。',
    durationMs: 9000,
    sandboxHint: '点击矩阵任意行查看该词的 Q·Kᵀ 逐维点积拆解',
    symbols: ['dot-product', 'transpose', 'sqrt-dk'],
  },
  {
    id: 'causal-mask-softmax',
    title: '因果掩码（Causal Mask）与 Softmax 归一化',
    subtitle: '给未来词语盖上 −∞ 红色眼罩，再经 Softmax 将打分变成总和 100% 的发光权重流',
    narration:
      '像 GPT、DeepSeek 这类自回归大模型是从左到右逐字生成的：处理第 3 个词「小猫」时，绝不能“偷看”后面的「追逐」和「它」！\n\n工程上的神来之笔极其优雅：在 Softmax 之前，直接把矩阵右上三角（未来位置 j > i）强行加上 −∞。因为自然指数满足 e^(−∞) = 0，经过 Softmax 归一化后，所有未来词的注意力权重就会严格归零，而历史词的权重之和恰好等于 100%！',
    formula:
      '\\alpha_{ij} = \\operatorname{softmax}\\!\\left(\\frac{Q_i K_j^T}{\\sqrt{d_k}} + \\color{#FC6255}{M_{ij}}\\right), \\quad M_{ij} = \\begin{cases} 0 & j \\le i \\\\ \\color{#FC6255}{-\\infty} & j > i \\end{cases}',
    keyInsight:
      '观察下方发光的贝塞尔弧线：线条越粗、流动光点越密集，说明当前词把越多的注意力分配给了那个历史词！',
    durationMs: 9500,
    sandboxHint: '切换因果掩码开关，观察上三角 −∞ 眼罩如何屏蔽未来信息流',
    symbols: ['neg-inf-mask', 'softmax-fn', 'euler-e'],
  },
  {
    id: 'value-aggregation-mha',
    title: '加权聚合 V 与多头注意力（Multi-Head Attention）',
    subtitle: '用注意力概率对所有 V 加权求和，再让多个“专家头”并行捕捉不同语法关系',
    narration:
      '拿到归一化概率 αᵢⱼ 后，终于迎来语义融合的魔法时刻：当前词的新向量，就是全句所有词的值向量 Vⱼ 的加权平均！\n\n看右上方「它」的实时聚合槽位：在 Head 1（指代消解头）下，它吸收了约 68% 的「小猫」和 22% 的「疲惫」，原本模糊的代词瞬间被注入了“疲惫的小猫”的完整语义！\n而真实 Transformer 会并行运行数十个注意力头（Multi-Head），有的专找指代、有的专看修饰语、有的紧盯局部相邻词，最后拼接融合。',
    formula:
      '\\operatorname{Attention}(Q,K,V) = \\color{#F472B6}{\\operatorname{softmax}\\!\\left(\\frac{QK^T}{\\sqrt{d_k}} + M\\right)}\\color{#58C4DD}{V}',
    keyInsight:
      '立刻点击右侧切换 3 个注意力头（指代消解头 / 修饰语头 / 局部邻近头），亲眼见证同一句话在不同头眼中的热力图截然不同！',
    durationMs: 9500,
    sandboxHint: '在右侧切换 3 个注意力头，观察热力图与「它」的语义聚合条实时变化',
    symbols: ['qkv-matrices', 'sigma-sum', 'softmax-fn'],
  },
  {
    id: 'temperature-sampling',
    title: '温度 T 与 Next-Token 自回归采样',
    subtitle: '所有矩阵运算的终极目标：输出下一个词的概率分布，并用温度 T 调节“严谨还是创意”',
    narration:
      '经过几十层 Transformer 模块的反复注意力融合后，最后一个词的向量被投影到整个词表，为每个候选词打出一个原始分数（Logit zᵢ）。最后再经过带温度系数 T 的 Softmax，变成下一个词的概率分布 P(wᵢ)。\n\n• 低温 T → 0.2：高分项被指数级放大，几乎锁定「沙发」，适合写代码与数学推导。\n• 高温 T → 2.0：分布被迅速拉平，「屋顶」「键盘」甚至「月球」都能被抽中，灵感迸发！\n配合 Top-p（核采样）截断掉极低概率的噪声长尾，大模型就能既流畅又富有创造力。',
    formula:
      'P(w_i) = \\frac{e^{\\,z_i / \\color{#FF862F}{T}}}{\\sum_j e^{\\,z_j / \\color{#FF862F}{T}}}',
    keyInsight:
      '调整温度 T 与 Top-p 截断线，再点击“掷骰子采样生成”！你会直观体会香农熵 H 与困惑度 PPL 如何精确刻画 AI 的随机性。',
    durationMs: 9500,
    sandboxHint: '拖动温度 T 与 Top-p 滑块，点击「掷骰子采样生成」体验真实抽词过程',
    symbols: ['temp-T', 'softmax-fn', 'prob-P'],
  },
  {
    id: 'free-sandbox',
    title: '自由探索沙盒：打通 Transformer 完整数学链路',
    subtitle: '3D 词向量星空 → 2D QKV 多头自注意力流水线 → 温度 T 与 Top-p 采样台，随时自由切换',
    narration:
      '恭喜你！你已经完整走通了现代大语言模型最核心的数学心脏：\n① Embedding 把文字安放进几何向量空间；\n② 线性投影 Q、K、V 与缩放点积 QKᵀ/√d_k 让词语彼此寻找关联；\n③ 因果掩码 −∞ 与 Softmax 构成单向信息流，加权聚合 V 不断刷新每个词的上下文语义；\n④ 最终通过温度 T 与 Top-p 从概率分布中逐词采样，生成连贯而富有智慧的语言。\n\n现在可以点击舞台左上角的三个标签，在任意模块中自由实验！',
    formula:
      '\\text{Text} \\xrightarrow{\\text{Emb}} \\mathbb{R}^d \\xrightarrow{\\text{MultiHead}(Q,K,V)} \\text{Logits} \\xrightarrow{\\text{Softmax}(z/T)} \\text{Next Token}',
    keyInsight:
      '大模型的“理解”与“推理”并没有神秘魔法——它是在高维几何空间里，将向量投影、点积相似度、指数归一化与概率采样叠加数十层的涌现奇迹。',
    durationMs: 10000,
    sandboxHint: '点击左上角三个标签，在 3D 星空、QKV 注意力矩阵与温度采样台之间自由穿梭',
    symbols: ['qkv-matrices', 'softmax-fn', 'temp-T', 'token-emb'],
  },
];
