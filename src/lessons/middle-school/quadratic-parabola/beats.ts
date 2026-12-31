import type { LessonBeat } from '@/types/lesson';

export interface QuadraticParams {
  a: number;
  h: number;
  k: number;
}

export interface QuadraticPreset {
  id: string;
  label: string;
  sublabel: string;
  params: QuadraticParams;
  accent: string;
}

export interface QuadraticDerived {
  a: number;
  b: number;
  c: number;
  h: number;
  k: number;
  discriminant: number;
  isDegenerate: boolean;
  roots: number[];
  complexRoot?: { real: number; imag: number };
  focusY: number | null;
  directrixY: number | null;
}

export const DEFAULT_PARAMS: QuadraticParams = { a: 1, h: 0, k: 0 };

export const BEAT_PRESETS: QuadraticParams[] = [
  { a: 1, h: 0, k: 0 }, // Beat 1: Pure y = x^2
  { a: 2, h: 0, k: 0 }, // Beat 2: Coefficient a stretch & flip
  { a: 1, h: 2, k: -1.5 }, // Beat 3: Vertex shift (h, k)
  { a: 0.6, h: 0.5, k: -2.4 }, // Beat 4: Discriminant & roots (roots at -1.5 and 2.5)
  { a: 1, h: -2, k: -2.5 }, // Beat 5: Completing the square
  { a: -0.4, h: 1.2, k: 3.2 }, // Beat 6: Axis of symmetry, extremum, focus & projectile
  { a: 0.5, h: 1, k: -2 }, // Beat 7: Free sandbox
];

export const QUICK_PRESETS: QuadraticPreset[] = [
  {
    id: 'standard',
    label: '标准抛物线',
    sublabel: 'y = x²',
    params: { a: 1, h: 0, k: 0 },
    accent: '#58C4DD',
  },
  {
    id: 'two-roots',
    label: '双实根 Δ>0',
    sublabel: 'x₁=-1, x₂=3',
    params: { a: 0.5, h: 1, k: -2 },
    accent: '#FC6255',
  },
  {
    id: 'double-root',
    label: '相切重根 Δ=0',
    sublabel: '顶点落在 x 轴',
    params: { a: 1, h: 1.5, k: 0 },
    accent: '#F7D060',
  },
  {
    id: 'no-real-roots',
    label: '无实根 Δ<0',
    sublabel: '悬空不相交',
    params: { a: 0.8, h: -0.5, k: 1.6 },
    accent: '#9A72AC',
  },
  {
    id: 'fountain',
    label: '倒扣喷泉 a<0',
    sublabel: '开口向下最值',
    params: { a: -0.5, h: 1, k: 3 },
    accent: '#83C167',
  },
];

export const QUADRATIC_BEATS: LessonBeat[] = [
  {
    id: 'pure-parabola',
    title: '从最纯粹的 y = x² 出发',
    subtitle: '把每一个数字平方，直线就优雅地弯曲成左右完全对称的抛物线。',
    narration:
      '一切二次函数的故事，都始于最简洁的法则：输入 x，输出它的平方 x²。\n\n因为 (-x)² = x²，图像天然沿着 y 轴左右镜像对称；而离原点越远，平方增长越快，曲线也随之越来越陡峭，最终勾勒出自然界最优雅的对称弧线。',
    formula:
      'y = \\color{#83C167}{1}\\cdot x^2 \\quad \\Longleftrightarrow \\quad f(-x) = f(x)',
    keyInsight:
      '抛物线不是死记硬背的图形，而是“平方运算”在平面上的几何投影：离对称轴越远，高度按距离的平方加速攀升。',
    durationMs: 8000,
    sandboxHint: '观察左右对称点如何同步滑动，也可随时拖动画布控制点',
    symbols: ['func-fx', 'quadratic-a'],
  },
  {
    id: 'coeff-a-magic',
    title: '系数 a 的魔力：开口、胖瘦与翻转',
    subtitle: '系数 a 像一只无形的手，控制抛物线的纵向拉伸、收紧，甚至上下翻转。',
    narration:
      '在 x² 前乘上系数 a，相当于把抛物线上每一点的高度统一缩放 a 倍。\n\n当 a > 0 时开口向上；|a| 越大，曲线被拉得越“瘦高”；0 < |a| < 1 时则舒展成宽阔的碗状。当 a 穿越 0 变成负数，整条抛物线瞬间上下翻转；而就在 a = 0 那一瞬间，二次项消失，抛物线退化成一条水平直线！',
    formula:
      'y = \\color{#83C167}{a}x^2 \\quad (\\color{#83C167}{a} > 0 \\text{ 向上},\\; \\color{#83C167}{a} < 0 \\text{ 向下})',
    keyInsight:
      '向右迈出 1 个单位（x = h + 1），抛物线恰好上升或下降 a 个单位——这就是画布上绿色控制点的几何含义！',
    durationMs: 8500,
    sandboxHint: '直接上下拖动右侧绿色控制点，亲手拉伸或翻转系数 a！',
    symbols: ['quadratic-a', 'func-fx'],
  },
  {
    id: 'vertex-translation',
    title: '顶点式平移：为什么是“左加右减、上加下减”？',
    subtitle: '顶点式把抛物线的重心直接写进坐标 (h, k)，平移从此一目了然。',
    narration:
      '很多人死背“左加右减、上加下减”，其实换个视角瞬间顿悟：想让 (x - h)² 取得最小值 0，x 必须恰好等于 h。\n\n所以把 x 换成 (x - h)，最低点就从 0 移到了 x = h（h > 0 即向右移）；再整体加上 k，高度就抬升到 y = k。顶点式 y = a(x - h)² + k 简直就是抛物线的“GPS 定位坐标”。',
    formula:
      'y = \\color{#83C167}{a}(x - \\color{#58C4DD}{h})^2 + \\color{#F7D060}{k}',
    keyInsight:
      '让括号里的 (x - h) 归零，就找到了顶点横坐标 x = h；此时函数值正好就是 k，所以顶点必为 (h, k)。',
    durationMs: 9000,
    sandboxHint: '直接拖动画布上的金色顶点手柄 (h, k)，感受整条曲线随手平移！',
    symbols: ['vertex-hk', 'quadratic-a', 'func-fx'],
  },
  {
    id: 'discriminant-roots',
    title: '判别式 Δ 与实根的分合',
    subtitle: '方程 ax² + bx + c = 0 的实根，就是抛物线刺穿 x 轴的珊瑚红交点。',
    narration:
      '把顶点式展开成一般式 y = ax² + bx + c，著名的判别式 Δ = b² - 4ac 其实藏着极其直观的几何意义：\n\n上下移动顶点，当抛物线穿过 x 轴时产生两个对称实根（Δ > 0）；顶点刚好轻吻 x 轴时，两根合二为一成为重根（Δ = 0）；继续抬高悬空离开 x 轴，实数交点彻底消失（Δ < 0），根跃迁至复平面！',
    formula:
      '\\color{#FC6255}{\\Delta} = b^2 - 4\\color{#83C167}{a}c = -4\\color{#83C167}{a}\\color{#F7D060}{k}, \\qquad x_{1,2} = \\color{#58C4DD}{h} \\pm \\frac{\\sqrt{\\color{#FC6255}{\\Delta}}}{2|\\color{#83C167}{a}|}',
    keyInsight:
      '由 Δ = -4ak 一眼看穿：只要 a 与 k 异号（顶点和开口方向相反），抛物线必穿过 x 轴，从而 Δ > 0 拥有两实根！',
    durationMs: 9500,
    sandboxHint: '上下拖动金色顶点穿越 x 轴，亲眼看两个珊瑚红交点合二为一再消失！',
    symbols: ['delta-discriminant', 'pm-sign', 'sqrt', 'quadratic-a'],
  },
  {
    id: 'completing-the-square',
    title: '几何面积揭秘“配方法”的真身',
    subtitle: '配方法从来不是枯燥的代数凑项，而是一场补齐大正方形缺角的几何拼图。',
    narration:
      '为什么课本总让我们在 x² + bx 后面神秘地加上 (b/2)²？把代数翻译成面积，答案美得令人屏息：\n\nx² 是一块边长为 x 的蓝色正方形；bx 是一块宽为 b、高为 x 的青色长方形。把它沿中线劈成两半，各自贴在蓝色正方形的右边和下边——右下角恰好空出一个边长为 b/2 的小缺口！填上金色小正方形 (b/2)²，整块图形瞬间拼成完整的大正方形 (x + b/2)²！',
    formula:
      'x^2 + \\color{#58C4DD}{b}x + \\color{#F7D060}{\\left(\\frac{b}{2}\\right)^2} = \\left(x + \\color{#58C4DD}{\\frac{b}{2}}\\right)^2',
    keyInsight:
      '“配方（Completing the Square）”按字面意思就是“补全正方形”！这也是求根公式推导的核心发动机。',
    durationMs: 10500,
    sandboxHint: '调节下方一次项 b 滑块或重播动画，见证缺角如何被金色正方形精准补齐',
    symbols: ['vertex-hk', 'quadratic-a', 'sqrt'],
  },
  {
    id: 'symmetry-focus-projectile',
    title: '对称轴、最值与自然界中的抛物线',
    subtitle: '从喷泉水柱到卫星锅反射焦点，抛物线统治着重力与光学的优雅法则。',
    narration:
      '对称轴 x = h = -b/(2a) 是抛物线的脊梁：无论开口向上还是向下，函数的唯一极值（最大值或最小值）必定稳稳落在对称轴上的顶点 (h, k)。\n\n现实世界中，忽略空气阻力时，喷泉水滴与投篮轨迹正是 a < 0 的抛物线；不仅如此，平行于对称轴射入的所有光线，经抛物线反射后都会精准汇聚到唯一的金色“焦点 F”——这正是望远镜与卫星天线采用抛物面的秘密。',
    formula:
      'x = \\color{#58C4DD}{-\\frac{b}{2a}}, \\qquad F\\left(\\color{#58C4DD}{h},\\; \\color{#F7D060}{k} + \\frac{1}{4\\color{#83C167}{a}}\\right)',
    keyInsight:
      '抛物线上的任意一点，到金色焦点 F 的距离与到下方水平准线的垂直距离永远严格相等！',
    durationMs: 9500,
    sandboxHint: '观察抛体粒子沿轨迹飞跃最高点，以及平行光线汇聚到焦点 F 的光学奇观',
    symbols: ['vertex-hk', 'quadratic-a', 'foci-f1f2'],
  },
  {
    id: 'free-sandbox',
    title: '自由探索沙盒：打通一般式与顶点式',
    subtitle: '现在舞台完全交给你——拖拽点、搓动公式、切换拼图，把直觉刻进脑海。',
    narration:
      '你已经掌握了二次函数的全部核心密码：系数 a 决定开口与胖瘦，顶点 (h, k) 掌控平移与最值，判别式 Δ 揭示实根分合，而几何配方法则架起了一般式与顶点式之间的黄金桥梁。\n\n试着直接拖动画布上的两个控制手柄，或在右侧交互公式中左右搓动数字，也可以随时点击左上角按钮开启“配方法面积视图”与“焦点准线”彩蛋！',
    formula:
      'y = \\color{#83C167}{a}(x - \\color{#58C4DD}{h})^2 + \\color{#F7D060}{k} = \\color{#83C167}{a}x^2 + bx + c',
    keyInsight:
      '顶点式看几何位置，一般式看截距与代数运算，因式分解看实根——三种形式只是同一条抛物线的三张侧写。',
    durationMs: 12000,
    sandboxHint: '自由拖拽金色顶点 (h, k) 与绿色形状点 (h+1, k+a)，或试试右侧快捷预设',
    symbols: ['quadratic-a', 'vertex-hk', 'delta-discriminant', 'func-fx'],
  },
];

export function computeQuadraticDerived(params: QuadraticParams): QuadraticDerived {
  const { a, h, k } = params;
  const isDegenerate = Math.abs(a) < 0.04;
  const safeA = isDegenerate ? 0 : a;
  const b = -2 * safeA * h;
  const c = safeA * h * h + k;
  const discriminant = isDegenerate ? 0 : b * b - 4 * safeA * c;

  let roots: number[] = [];
  let complexRoot: { real: number; imag: number } | undefined;

  if (!isDegenerate) {
    if (discriminant > 1e-4) {
      const sqrtD = Math.sqrt(discriminant);
      const r1 = (-b - sqrtD) / (2 * safeA);
      const r2 = (-b + sqrtD) / (2 * safeA);
      roots = r1 <= r2 ? [r1, r2] : [r2, r1];
    } else if (Math.abs(discriminant) <= 1e-4) {
      roots = [h];
    } else {
      complexRoot = {
        real: h,
        imag: Math.sqrt(-discriminant) / (2 * Math.abs(safeA)),
      };
    }
  }

  const focusY = !isDegenerate && Math.abs(safeA) >= 0.12 ? k + 1 / (4 * safeA) : null;
  const directrixY = !isDegenerate && Math.abs(safeA) >= 0.12 ? k - 1 / (4 * safeA) : null;

  return {
    a: safeA,
    b,
    c,
    h,
    k,
    discriminant,
    isDegenerate,
    roots,
    complexRoot,
    focusY,
    directrixY,
  };
}

export function fmtNum(v: number, digits = 2): string {
  const cleaned = Math.abs(v) < 1e-4 ? 0 : v;
  const fixed = cleaned.toFixed(digits);
  return fixed.replace(/\.0+$/, '').replace(/(\.\d*?[1-9])0+$/, '$1');
}

export function buildGeneralFormTex(d: QuadraticDerived): string {
  if (d.isDegenerate) {
    return `y = \\color{#F7D060}{${fmtNum(d.k, 2)}} \\;\\text{(退化直线)}`;
  }

  const aStr =
    Math.abs(d.a - 1) < 1e-3
      ? ''
      : Math.abs(d.a + 1) < 1e-3
        ? '-'
        : fmtNum(d.a, 2);

  let tex = `y = \\color{#83C167}{${aStr}}x^2`;

  if (Math.abs(d.b) >= 0.005) {
    const sign = d.b > 0 ? '+' : '-';
    const absB = Math.abs(d.b);
    const bStr = Math.abs(absB - 1) < 1e-3 ? '' : fmtNum(absB, 2);
    tex += ` ${sign} ${bStr}x`;
  }

  if (Math.abs(d.c) >= 0.005) {
    const sign = d.c > 0 ? '+' : '-';
    tex += ` ${sign} ${fmtNum(Math.abs(d.c), 2)}`;
  }

  return tex;
}

export function buildDiscriminantTex(d: QuadraticDerived): string {
  if (d.isDegenerate) {
    return '\\color{#94A3B8}{a = 0 \\;(\\text{非二次方程})}';
  }
  const deltaStr = fmtNum(d.discriminant, 2);
  const color =
    d.discriminant > 0.01 ? '#FC6255' : Math.abs(d.discriminant) <= 0.01 ? '#F7D060' : '#9A72AC';
  const signLabel =
    d.discriminant > 0.01 ? '> 0' : Math.abs(d.discriminant) <= 0.01 ? '= 0' : '< 0';
  return `\\color{${color}}{\\Delta = ${deltaStr} \\;(${signLabel})}`;
}
