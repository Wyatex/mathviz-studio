import type { Mat2, Mat3 } from '@/engine/math/core';
import { det2, det3, lerp } from '@/engine/math/core';
import type { LessonBeat } from '@/types/lesson';

export const IDENTITY_2: Mat2 = [
  [1, 0],
  [0, 1],
];

export const IDENTITY_3: Mat3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

export function lerpMat3(a: Mat3, b: Mat3, t: number): Mat3 {
  return [
    [lerp(a[0][0], b[0][0], t), lerp(a[0][1], b[0][1], t), lerp(a[0][2], b[0][2], t)],
    [lerp(a[1][0], b[1][0], t), lerp(a[1][1], b[1][1], t), lerp(a[1][2], b[1][2], t)],
    [lerp(a[2][0], b[2][0], t), lerp(a[2][1], b[2][1], t), lerp(a[2][2], b[2][2], t)],
  ];
}

export function rankMat2(m: Mat2): 0 | 1 | 2 {
  const norm =
    Math.abs(m[0][0]) + Math.abs(m[0][1]) + Math.abs(m[1][0]) + Math.abs(m[1][1]);
  if (norm < 1e-4) return 0;
  if (Math.abs(det2(m)) < 1e-3) return 1;
  return 2;
}

export function rankMat3(m: Mat3): 0 | 1 | 2 | 3 {
  let norm = 0;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      norm += Math.abs(m[r][c]);
    }
  }
  if (norm < 1e-4) return 0;
  if (Math.abs(det3(m)) > 1e-3) return 3;

  // Check all 2x2 minors
  const rows: Array<[number, number]> = [
    [0, 1],
    [0, 2],
    [1, 2],
  ];
  const cols: Array<[number, number]> = [
    [0, 1],
    [0, 2],
    [1, 2],
  ];
  for (const [r1, r2] of rows) {
    for (const [c1, c2] of cols) {
      const minor = m[r1][c1] * m[r2][c2] - m[r1][c2] * m[r2][c1];
      if (Math.abs(minor) > 1e-3) return 2;
    }
  }
  return 1;
}

export interface Preset2D {
  id: string;
  label: string;
  tag: string;
  matrix: Mat2;
}

export const PRESETS_2D: Preset2D[] = [
  {
    id: 'identity',
    label: '单位矩阵 I',
    tag: 'det = 1',
    matrix: [
      [1, 0],
      [0, 1],
    ],
  },
  {
    id: 'shear',
    label: '水平剪切',
    tag: '面积不变',
    matrix: [
      [1, 1],
      [0, 1],
    ],
  },
  {
    id: 'rotate90',
    label: '90° 旋转',
    tag: '复特征值',
    matrix: [
      [0, -1],
      [1, 0],
    ],
  },
  {
    id: 'reflect',
    label: '镜像翻转 (det<0)',
    tag: '定向翻转',
    matrix: [
      [-1.0, 0.3],
      [0.2, 1.1],
    ],
  },
  {
    id: 'collapse',
    label: '降维坍塌 (det=0)',
    tag: 'Rank = 1',
    matrix: [
      [1.6, 0.8],
      [0.8, 0.4],
    ],
  },
  {
    id: 'eigen',
    label: '特征演示矩阵',
    tag: 'λ = 2, 0.5',
    matrix: [
      [1.5, 1.0],
      [0.5, 1.0],
    ],
  },
];

export interface Preset3D {
  id: string;
  label: string;
  tag: string;
  matrix: Mat3;
}

// Pure 3D rotation (Rx(25°) * Ry(40°)), exact det = 1
const cosA = Math.cos((40 * Math.PI) / 180);
const sinA = Math.sin((40 * Math.PI) / 180);
const cosB = Math.cos((25 * Math.PI) / 180);
const sinB = Math.sin((25 * Math.PI) / 180);

export const PRESETS_3D: Preset3D[] = [
  {
    id: 'shear3d',
    label: '3D 剪切',
    tag: '体积不变',
    matrix: [
      [1.0, 0.75, 0.35],
      [0.0, 1.0, 0.35],
      [0.0, 0.0, 1.0],
    ],
  },
  {
    id: 'rotate3d',
    label: '绕轴旋转',
    tag: 'det = +1',
    matrix: [
      [cosA, 0, sinA],
      [sinB * sinA, cosB, -sinB * cosA],
      [-cosB * sinA, sinB, cosB * cosA],
    ],
  },
  {
    id: 'aniso3d',
    label: '各向异性拉伸',
    tag: '体积缩放',
    matrix: [
      [1.75, 0.15, 0.0],
      [0.0, 0.75, 0.15],
      [0.0, 0.0, 1.35],
    ],
  },
  {
    id: 'flatten3d',
    label: '降维压扁为平面 (Rank=2)',
    tag: 'det = 0',
    matrix: [
      [1.2, 0.4, -0.2],
      [0.4, 0.6, 0.55],
      [0.2, 1.0, 1.2],
    ],
  },
  {
    id: 'reflect3d',
    label: '镜像翻转 (det<0)',
    tag: '左右手翻转',
    matrix: [
      [-1.1, 0.25, 0.0],
      [0.1, 1.1, 0.2],
      [0.0, 0.0, 1.1],
    ],
  },
];

export const BEAT2_MATRIX: Mat2 = [
  [1.5, 0.8],
  [0.3, 1.2],
];

export const LESSON_BEATS: LessonBeat[] = [
  {
    id: 'basis-space',
    title: '忘记枯燥的数字阵列',
    subtitle: '先忘记“行乘列”的死规则：整个二维平面，其实由绿色 î 与珊瑚红 ĵ 共同编织而成。',
    narration:
      '教科书常常一上来就把矩阵丢给你，让你背诵繁琐的行列乘法。但矩阵真正的美，藏在几何运动之中。\n\n在标准坐标系里，有两个最基本的单位基向量：指向右方的 î = (1, 0) 和指向上方的 ĵ = (0, 1)。平面上任意向量 v（例如黄色的 v = 1.5î + 1ĵ），本质上都只是“沿着 î 走 1.5 步，再沿着 ĵ 走 1 步”。',
    formula:
      '\\color{#F7D060}{\\vec{v}} = 1.5\\,\\color{#83C167}{\\hat{\\imath}} + 1.0\\,\\color{#FC6255}{\\hat{\\jmath}} = \\begin{bmatrix} 1.5 \\\\ 1.0 \\end{bmatrix}',
    keyInsight:
      '坐标 (x, y) 并不是两个孤立的数字，而是用来缩放基向量 î 和 ĵ 的“配方权重”。',
    durationMs: 8500,
    sandboxHint: '试试拖动画布上黄色的 v 尖端，感受它如何由 î 与 ĵ 合成',
    symbols: ['vec-v', 'basis-ij'],
  },
  {
    id: 'linear-transform',
    title: '矩阵就是空间的线性变换',
    subtitle: '空间网格平滑扭曲：只要盯紧 î 和 ĵ 落到哪里，全平面所有向量的去向便唯一锁定！',
    narration:
      '所谓“线性变换”，就是一种让网格线保持平行且等距、并固定原点的空间形变。看画布上的蓝色网格如何平滑地剪切并拉伸到矩阵 A 指定的姿态。\n\n惊人的事实出现了：矩阵 A 的第一列正是变换后的 î，第二列正是变换后的 ĵ！而黄色向量 v 始终保持着“1.5 倍的新 î + 1.0 倍的新 ĵ”的配方，绝不会背叛它的线性组合。',
    formula:
      '\\color{#58C4DD}{A} = \\begin{bmatrix} \\color{#83C167}{1.5} & \\color{#FC6255}{0.8} \\\\ \\color{#83C167}{0.3} & \\color{#FC6255}{1.2} \\end{bmatrix}, \\quad \\color{#58C4DD}{A}\\color{#F7D060}{\\vec{v}} = x\\,\\color{#83C167}{\\hat{\\imath}\'} + y\\,\\color{#FC6255}{\\hat{\\jmath}\'}',
    keyInsight:
      '矩阵乘以向量 Av，几何上就是用 v 的原始坐标 (x, y) 去重新拼装变换后的新基向量！',
    durationMs: 9500,
    sandboxHint: '点击“重播从 I→A 形变动画”，或直接拖拽绿色 î 与红色 ĵ 的尖端',
    symbols: ['matrix-A', 'basis-ij', 'vec-v'],
  },
  {
    id: 'determinant-area',
    title: '行列式 det(A) = 面积缩放因子',
    subtitle: '原本 1×1 的单位正方形被拉扯成发光金色平行四边形，它的面积正是行列式 det(A)！',
    narration:
      '在空间被拉伸或剪切的过程中，面积是如何变化的？只需盯住原本由 î 和 ĵ 围成的 1×1 单位正方形。\n\n变换后它变成了一个金色平行四边形，面积变为 1.5×1.2 − 0.8×0.3 = 1.56。由于线性变换让网格处处均匀缩放，平面上任意图形的面积都会乘以同一个因子——这就是行列式 det(A) 的真身！试试右侧的“90° 旋转”或“水平剪切”，你会看到 det(A) 恒等于 1。',
    formula:
      '\\det(\\color{#58C4DD}{A}) = \\color{#83C167}{a}\\color{#FC6255}{d} - \\color{#FC6255}{b}\\color{#83C167}{c} = \\frac{\\text{变换后平行四边形面积}}{1 \\times 1}',
    keyInsight:
      '纯旋转与纯剪切不改变面积（det = 1）；均匀放大 k 倍时二维面积缩放 k² 倍。',
    durationMs: 9500,
    sandboxHint: '拖拽 î、ĵ 改变平行四边形形状，实时观察金色区域面积与 det(A) 同步跳动',
    symbols: ['det-A', 'matrix-A', 'basis-ij'],
  },
  {
    id: 'neg-zero-det',
    title: '负行列式（空间翻转）与零行列式（降维坍塌）',
    subtitle: 'det < 0 时空间像翻纸一样被翻面（珊瑚红）；det = 0 时整个二维平面被压扁成一条直线！',
    narration:
      '为什么面积缩放因子居然可以是负数？观察现在画布上珊瑚红色的平行四边形：原本位于 î 逆时针方向的 ĵ，如今被翻到了顺时针一侧——整个二维平面像翻动一页透明胶片一样被翻转了！\n\n更极端的情况是 det(A) = 0：此时 î 与 ĵ 落在同一条直线上，整个二维世界瞬间坍塌为一维直线（秩 Rank = 1），面积归零，信息永久丢失，矩阵也不再可逆！',
    formula:
      '\\det(\\color{#58C4DD}{A}) < 0 \\Rightarrow \\text{空间翻面}, \\quad \\det(\\color{#58C4DD}{A}) = 0 \\Rightarrow \\operatorname{rank}(\\color{#58C4DD}{A}) < 2',
    keyInsight:
      'det(A) = 0 意味着多个不同的输入向量被压扁到同一点，因此无法“倒带”求逆矩阵。',
    durationMs: 10000,
    sandboxHint: '点击下方“一键体验 det=0 降维坍塌”，亲眼看整个 2D 网格压扁成一维直线！',
    symbols: ['det-A', 'rank-A', 'matrix-A'],
  },
  {
    id: 'eigenvectors',
    title: '特征值与特征向量（Eigenvectors）',
    subtitle: '乱世中的定海神针：绝大多数向量都偏离了原方向，唯有特征轴上的向量只伸缩、不偏转！',
    narration:
      '当矩阵 A 扭曲空间时，绝大多数向量都会被甩离自己原本所在的张成直线。但仔细看画布上浮现的两条发光虚线“黄金脊柱轴”！\n\n凡是落在这两条轴上的向量，变换后依然稳稳留在原直线上，仅仅按比例伸缩了 λ 倍（本例中 λ₁ = 2.0 拉伸一倍，λ₂ = 0.5 缩为一半）。它们就是特征向量，而缩放倍数 λ 就是特征值。若你切换到“90° 旋转”，所有非零向量都偏转了，实特征轴消失——这正是复数特征值的几何意义！',
    formula:
      '\\color{#58C4DD}{A}\\color{#F7D060}{\\vec{v}} = \\color{#F7D060}{\\lambda}\\color{#F7D060}{\\vec{v}} \\iff \\det(\\color{#58C4DD}{A} - \\lambda I) = 0',
    keyInsight:
      '把黄色测试向量 v 拖到发光特征轴上对齐，你会看到原始 v 与变换后 Av 完美重合在同一直线上！',
    durationMs: 10500,
    sandboxHint: '把黄色 v 尖端拖到发光虚线轴上试试！或点“90° 旋转”观察复特征值提示',
    symbols: ['lambda-eigen', 'vec-v', 'matrix-A', 'det-A'],
  },
  {
    id: 'transform-3d',
    title: '升维至 3D 空间线性变换',
    subtitle: '同样的法则统治着三维空间：3×3 矩阵把单位正方体揉成平行六面体，体积缩放正是 |det(A)|！',
    narration:
      '欢迎来到三维线性宇宙！现在我们拥有三条基向量：绿色 î、珊瑚红 ĵ 与天蓝 k̂，它们恰好对应 3×3 矩阵的三列。\n\n无论空间经历 3D 剪切、绕轴旋转还是各向异性拉伸，原本 1×1×1 的单位正方体都会平滑形变为发光的平行六面体，其体积精确等于 |det(A)|。若点击“降维压扁为平面”，整个三维空间将被拍扁成一张毫无厚度的二维薄片（Rank = 2，det = 0）！',
    formula:
      '\\color{#58C4DD}{A}_{3\\times3} = \\begin{bmatrix} \\color{#83C167}{\\hat{\\imath}\'} & \\color{#FC6255}{\\hat{\\jmath}\'} & \\color{#58C4DD}{\\hat{k}\'} \\end{bmatrix}, \\quad V\' = \\left|\\det(\\color{#58C4DD}{A}_{3\\times3})\\right|',
    keyInsight:
      '右手定则决定 3D 行列式的正负：当 det < 0 时，三维空间发生镜面手性翻转（珊瑚红）。',
    durationMs: 10500,
    sandboxHint: '左键拖拽旋转 3D 视角，切换下方 3D 预设体验剪切、旋转、压扁与镜像翻转',
    symbols: ['basis-ij', 'matrix-A', 'det-A', 'rank-A'],
  },
  {
    id: 'sandbox',
    title: '自由探索沙盒：掌控线性宇宙',
    subtitle: '舞台完全交给你：拖拽画布向量、搓动右侧矩阵里的每一个数字，或随时升维 3D！',
    narration:
      '你已经完整走过 3Blue1Brown 线性代数的核心直觉之旅：基向量定乾坤、列向量即去向、行列式度量面积与体积、特征向量揭示变换的骨架。\n\n现在，自由玩转这座互动实验室吧！你可以直接在 2D 画布拖拽 î、ĵ 与 v 的尖端，或者左右搓动右侧矩阵里的每个数字，观察特征轴如何如剪刀般合拢与消失，也能随时切到 3D 视窗体验三维空间形变。',
    formula:
      '\\color{#58C4DD}{A}\\color{#F7D060}{\\vec{v}} = \\begin{bmatrix} \\color{#83C167}{a} & \\color{#FC6255}{b} \\\\ \\color{#83C167}{c} & \\color{#FC6255}{d} \\end{bmatrix}\\begin{bmatrix} \\color{#F7D060}{x} \\\\ \\color{#F7D060}{y} \\end{bmatrix} = \\color{#F7D060}{x}\\begin{bmatrix} \\color{#83C167}{a} \\\\ \\color{#83C167}{c} \\end{bmatrix} + \\color{#F7D060}{y}\\begin{bmatrix} \\color{#FC6255}{b} \\\\ \\color{#FC6255}{d} \\end{bmatrix}',
    keyInsight:
      '试着把 2D 矩阵慢慢拖成“对称矩阵”（右上角 = 左下角），你会惊奇地发现两条特征轴永远保持 90° 垂直！',
    durationMs: 12000,
    sandboxHint: '自由模式：画布直接拖 î / ĵ / v · 右侧搓动矩阵数字 · 顶部随时切 2D/3D',
    symbols: ['matrix-A', 'vec-v', 'det-A', 'lambda-eigen'],
  },
];
