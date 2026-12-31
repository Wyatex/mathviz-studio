import type { LessonMeta } from '@/types/lesson';

export const LESSONS: LessonMeta[] = [
  // ==========================================
  // Phase I: 初中数学 (Middle School)
  // ==========================================
  {
    id: 'quadratic-parabola',
    slug: 'quadratic-parabola',
    title: '二次函数与抛物线之美',
    englishTitle: 'Quadratics, Parabolas & Completing the Square',
    stage: 'middle',
    discipline: 'algebra-geometry',
    dimension: '2D',
    accentColor: '#83C167',
    estimatedMinutes: 10,
    summary:
      '告别死背公式：亲手拖拽抛物线顶点与开口系数，亲眼见证判别式 Δ 控制实根分合，并用几何面积拼图一眼看懂“配方法”的本质。',
    tags: ['抛物线形变', '顶点式', '判别式 Δ', '配方法面积'],
    prerequisites: [],
    graphPosition: { x: 11, y: 28 },
    featured: true,
    loader: () => import('@/lessons/middle-school/quadratic-parabola'),
  },
  {
    id: 'pythagoras-vectors-intro',
    slug: 'pythagoras-vectors-intro',
    title: '勾股定理剪切证明与坐标系',
    englishTitle: 'Pythagorean Shear Proof & Coordinates',
    stage: 'middle',
    discipline: 'algebra-geometry',
    dimension: '2D',
    accentColor: '#5CD0B3',
    estimatedMinutes: 8,
    summary: '通过连续等面积剪切变换证明勾股定理，建立距离、斜率与坐标系之间的第一座桥梁。',
    tags: ['动态几何', '面积不变性'],
    prerequisites: [],
    graphPosition: { x: 11, y: 74 },
    comingSoon: true,
  },

  // ==========================================
  // Phase II: 高中数学 (High School)
  // ==========================================
  {
    id: 'conic-sections-3d',
    slug: 'conic-sections-3d',
    title: '圆锥曲线的真身：3D 平面截圆锥',
    englishTitle: 'Conic Sections in 3D & Focal Optics',
    stage: 'high',
    discipline: 'analytic-geometry',
    dimension: '2D + 3D',
    accentColor: '#F7D060',
    estimatedMinutes: 14,
    summary:
      '在可旋转的 3D 空间中倾斜截平面，亲眼看圆、椭圆、抛物线与双曲线如何在同一双圆锥上无缝切换，并在 2D 光学沙盒中发射激光验证焦点反射定律。',
    tags: ['3D 立体截切', '离心率 e', '椭圆/双曲线', '光学焦点反射'],
    prerequisites: ['quadratic-parabola'],
    graphPosition: { x: 35, y: 28 },
    featured: true,
    loader: () => import('@/lessons/high-school/conic-sections-3d'),
  },
  {
    id: 'trig-complex-rotation',
    slug: 'trig-complex-rotation',
    title: '单位圆、三角波与复数旋转',
    englishTitle: 'Unit Circle, Waves & Complex Multiplication',
    stage: 'high',
    discipline: 'analytic-geometry',
    dimension: '2D',
    accentColor: '#FF862F',
    estimatedMinutes: 12,
    summary: '将圆周运动展开为正弦/余弦波，并揭示复数乘法为何就是平面上的“旋转 + 缩放”。',
    tags: ['单位圆', '复平面', '欧拉公式前奏'],
    prerequisites: ['pythagoras-vectors-intro'],
    graphPosition: { x: 35, y: 74 },
    comingSoon: true,
  },

  // ==========================================
  // Phase III: 大学数学三大核心 (University)
  // ==========================================
  {
    id: 'derivatives-taylor-3d',
    slug: 'derivatives-taylor-3d',
    title: '微积分直觉：导数放大镜、泰勒逼近与 3D 梯度',
    englishTitle: 'Local Linearity, Taylor Series & 3D Gradients',
    stage: 'university',
    discipline: 'calculus',
    dimension: '2D + 3D',
    accentColor: '#FC6255',
    estimatedMinutes: 18,
    summary:
      '从“无限放大曲线变直线”的导数显微镜出发，看泰勒多项式如何逐阶贴合 sin(x) 与 e^x，再跃入 3D 地形曲面观察偏导切平面与粒子沿梯度最速爬坡。',
    tags: ['局部线性化', '泰勒展开', '3D 切平面', '梯度爬坡'],
    prerequisites: ['quadratic-parabola', 'conic-sections-3d'],
    graphPosition: { x: 61, y: 19 },
    featured: true,
    loader: () => import('@/lessons/university/calculus/derivatives-taylor-3d'),
  },
  {
    id: 'matrix-transforms',
    slug: 'matrix-transforms',
    title: '矩阵的本质：线性变换、行列式与特征向量',
    englishTitle: 'Essence of Linear Transformations & Eigenvectors',
    stage: 'university',
    discipline: 'linear-algebra',
    dimension: '2D + 3D',
    accentColor: '#58C4DD',
    estimatedMinutes: 18,
    summary:
      '3Blue1Brown 最经典的线代直觉：亲手拖拽基向量 î、ĵ 或直接搓动公式里的矩阵数字，观察整个空间网格如何线性扭曲、单位面积按 det(A) 缩放翻转、特征向量脊柱浮现，并一键升维至 3D 空间变换！',
    tags: ['网格扭曲', '行列式面积', '特征向量', '3D 空间变换'],
    prerequisites: ['pythagoras-vectors-intro', 'trig-complex-rotation'],
    graphPosition: { x: 61, y: 50 },
    featured: true,
    loader: () => import('@/lessons/university/linear-algebra/matrix-transforms'),
  },
  {
    id: 'clt-bayes-galton',
    slug: 'clt-bayes-galton',
    title: '偶然中的必然：高尔顿板、中心极限定理与贝叶斯直觉',
    englishTitle: 'Galton Board, Central Limit Theorem & Bayes Geometry',
    stage: 'university',
    discipline: 'probability',
    dimension: '2D',
    accentColor: '#9A72AC',
    estimatedMinutes: 16,
    summary:
      '实时观看数百颗弹珠撞击高尔顿板自然堆积出高斯钟形曲线；从偏态、双峰甚至 U 形分布反复抽样见证中心极限定理的魔力；并用 3B1B 面积切片彻底悟透贝叶斯定理。',
    tags: ['高尔顿板物理', '中心极限定理', '正态分布', '贝叶斯面积'],
    prerequisites: ['trig-complex-rotation'],
    graphPosition: { x: 61, y: 81 },
    featured: true,
    loader: () => import('@/lessons/university/probability/clt-bayes-galton'),
  },

  // ==========================================
  // Phase IV: 前沿实战 · 现代 LLM & 计算机图形学
  // ==========================================
  {
    id: 'graphics-math-pipeline',
    slug: 'graphics-math-pipeline',
    title: '计算机图形学数学前置：MVP、光栅化、光照与四元数',
    englishTitle: 'Computer Graphics Math: MVP, Barycentric, Lighting & Quaternions',
    stage: 'llm',
    discipline: 'computer-graphics',
    dimension: '2D + 3D',
    accentColor: '#5CD0B3',
    estimatedMinutes: 18,
    summary:
      '零基础打通 3D 渲染与游戏引擎的数学任督二脉：3D 透视视锥体与 MVP 流水线、三角形叉积光栅化与重心坐标插值、Blinn-Phong 点积实时打光球体，以及欧拉角万向节死锁对比四元数平滑旋转！',
    tags: ['齐次坐标 4×4', 'MVP 透视视锥', '重心坐标插值', '点积光照', '四元数'],
    prerequisites: ['conic-sections-3d', 'matrix-transforms'],
    graphPosition: { x: 87, y: 19 },
    featured: true,
    loader: () => import('@/lessons/applied/graphics-math-pipeline'),
  },
  {
    id: 'transformer-attention',
    slug: 'transformer-attention',
    title: 'Transformer 与自注意力机制的数学本质',
    englishTitle: 'Embeddings, QKV Self-Attention & Next-Token Sampling',
    stage: 'llm',
    discipline: 'llm-architecture',
    dimension: '2D + 3D',
    accentColor: '#F472B6',
    estimatedMinutes: 20,
    summary:
      '像 3Blue1Brown 一样拆解大模型核心：在 3D 词向量星空中漫游语义加减法，逐步动画演示 Q·Kᵀ 相似度矩阵、因果掩码 −∞、Softmax 注意力连线聚合 V 向量、多头注意力分工，以及温度 T 控制文本生成！',
    tags: ['3D 语义嵌入', 'QKV 自注意力', '因果掩码', '多头注意力', '温度采样'],
    prerequisites: ['matrix-transforms', 'clt-bayes-galton'],
    graphPosition: { x: 87, y: 50 },
    featured: true,
    loader: () => import('@/lessons/applied/transformer-attention'),
  },
  {
    id: 'modern-llm-architectures',
    slug: 'modern-llm-architectures',
    title: '现代 LLM 架构数学演进：RoPE、GQA、MoE 与 SSM',
    englishTitle: 'RoPE 3D Rotary Math, RMSNorm/SwiGLU, GQA/MLA & Sparse MoE',
    stage: 'llm',
    discipline: 'llm-architecture',
    dimension: '2D + 3D',
    accentColor: '#FF862F',
    estimatedMinutes: 20,
    summary:
      '直击 LLaMA、Qwen、DeepSeek 与 Mamba 的现代数学密码：3D 螺旋旋转位置编码 RoPE 的相对距离不变性、RMSNorm 稳压与 SwiGLU 门控、MHA→GQA→MLA 显存压缩、Sparse MoE 稀疏专家路由粒子动画与 O(L²) vs O(L) 长文本对比！',
    tags: ['RoPE 3D 旋转', 'RMSNorm & SwiGLU', 'GQA / MLA', 'Sparse MoE', 'SSM O(L)'],
    prerequisites: ['derivatives-taylor-3d', 'matrix-transforms', 'transformer-attention'],
    graphPosition: { x: 87, y: 81 },
    featured: true,
    loader: () => import('@/lessons/applied/modern-llm-architectures'),
  },
];

export function getLessonBySlug(slug: string): LessonMeta | undefined {
  return LESSONS.find((l) => l.slug === slug);
}

export const ACTIVE_LESSONS = LESSONS.filter((l) => !l.comingSoon);
