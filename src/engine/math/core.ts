// Core pure-TypeScript numerical math library for 2D/3D visualizations

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
/** Column-major or row-major? We use row-major [[a, b], [c, d]] where i_hat = (a, c), j_hat = (b, d) */
export type Mat2 = [[number, number], [number, number]];
export type Mat3 = [
  [number, number, number],
  [number, number, number],
  [number, number, number],
];

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

// ==========================================
// Linear Algebra (2D & 3D)
// ==========================================

export function det2(m: Mat2): number {
  return m[0][0] * m[1][1] - m[0][1] * m[1][0];
}

export function mulMat2Vec2(m: Mat2, v: Vec2): Vec2 {
  return [
    m[0][0] * v[0] + m[0][1] * v[1],
    m[1][0] * v[0] + m[1][1] * v[1],
  ];
}

export function mulMat2(a: Mat2, b: Mat2): Mat2 {
  return [
    [
      a[0][0] * b[0][0] + a[0][1] * b[1][0] || 0,
      a[0][0] * b[0][1] + a[0][1] * b[1][1] || 0,
    ],
    [
      a[1][0] * b[0][0] + a[1][1] * b[1][0] || 0,
      a[1][0] * b[0][1] + a[1][1] * b[1][1] || 0,
    ],
  ];
}

export function lerpMat2(a: Mat2, b: Mat2, t: number): Mat2 {
  return [
    [lerp(a[0][0], b[0][0], t), lerp(a[0][1], b[0][1], t)],
    [lerp(a[1][0], b[1][0], t), lerp(a[1][1], b[1][1], t)],
  ];
}

export interface EigenPair2D {
  lambda: number;
  vector: Vec2;
}

export interface EigenResult2D {
  hasRealEigenvalues: boolean;
  discriminant: number;
  pairs: EigenPair2D[];
  complexPair?: { real: number; imag: number };
}

/**
 * Computes real eigenvalues and unit eigenvectors of a 2x2 matrix [[a,b],[c,d]].
 */
export function eigen2x2(m: Mat2): EigenResult2D {
  const a = m[0][0];
  const b = m[0][1];
  const c = m[1][0];
  const d = m[1][1];
  const trace = a + d;
  const det = a * d - b * c;
  const disc = trace * trace - 4 * det;

  if (disc < -1e-7) {
    return {
      hasRealEigenvalues: false,
      discriminant: disc,
      pairs: [],
      complexPair: {
        real: trace / 2,
        imag: Math.sqrt(-disc) / 2,
      },
    };
  }

  const safeDisc = Math.max(0, disc);
  const sqrtDisc = Math.sqrt(safeDisc);
  const l1 = (trace + sqrtDisc) / 2;
  const l2 = (trace - sqrtDisc) / 2;

  const findVec = (lambda: number): Vec2 => {
    const r1x = a - lambda;
    const r1y = b;
    const r2x = c;
    const r2y = d - lambda;
    const n1 = Math.hypot(r1x, r1y);
    const n2 = Math.hypot(r2x, r2y);

    if (n1 < 1e-6 && n2 < 1e-6) {
      // Scalar multiple of identity: every vector is an eigenvector
      return [1, 0];
    }

    let vx: number;
    let vy: number;
    if (n1 >= n2) {
      vx = -r1y;
      vy = r1x;
    } else {
      vx = -r2y;
      vy = r2x;
    }
    const len = Math.hypot(vx, vy) || 1;
    // Canonical sign for visual stability
    if (vx < -1e-6 || (Math.abs(vx) <= 1e-6 && vy < 0)) {
      vx = -vx;
      vy = -vy;
    }
    return [vx / len, vy / len];
  };

  if (Math.abs(l1 - l2) < 1e-5) {
    const v1 = findVec(l1);
    const isScalarIdentity =
      Math.abs(b) < 1e-5 && Math.abs(c) < 1e-5 && Math.abs(a - d) < 1e-5;
    if (isScalarIdentity) {
      return {
        hasRealEigenvalues: true,
        discriminant: safeDisc,
        pairs: [
          { lambda: l1, vector: [1, 0] },
          { lambda: l2, vector: [0, 1] },
        ],
      };
    }
    return {
      hasRealEigenvalues: true,
      discriminant: safeDisc,
      pairs: [{ lambda: l1, vector: v1 }],
    };
  }

  return {
    hasRealEigenvalues: true,
    discriminant: safeDisc,
    pairs: [
      { lambda: l1, vector: findVec(l1) },
      { lambda: l2, vector: findVec(l2) },
    ],
  };
}

export function det3(m: Mat3): number {
  const [r0, r1, r2] = m;
  return (
    r0[0] * (r1[1] * r2[2] - r1[2] * r2[1]) -
    r0[1] * (r1[0] * r2[2] - r1[2] * r2[0]) +
    r0[2] * (r1[0] * r2[1] - r1[1] * r2[0])
  );
}

export function mulMat3Vec3(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

// ==========================================
// Calculus & Taylor Approximations
// ==========================================

export function factorial(n: number): number {
  if (n <= 1) return 1;
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

export function numericalDerivative(fn: (x: number) => number, x: number, h = 1e-5): number {
  return (fn(x + h) - fn(x - h)) / (2 * h);
}

export function numericalGradient2D(
  fn: (x: number, y: number) => number,
  x: number,
  y: number,
  h = 1e-4,
): Vec2 {
  const dfdx = (fn(x + h, y) - fn(x - h, y)) / (2 * h);
  const dfdy = (fn(x, y + h) - fn(x, y - h)) / (2 * h);
  return [dfdx, dfdy];
}

export function taylorSin(x: number, maxOrder: number): number {
  let sum = 0;
  for (let n = 0; 2 * n + 1 <= maxOrder; n++) {
    const k = 2 * n + 1;
    sum += ((n % 2 === 0 ? 1 : -1) * Math.pow(x, k)) / factorial(k);
  }
  return sum;
}

export function taylorCos(x: number, maxOrder: number): number {
  let sum = 0;
  for (let n = 0; 2 * n <= maxOrder; n++) {
    const k = 2 * n;
    sum += ((n % 2 === 0 ? 1 : -1) * Math.pow(x, k)) / factorial(k);
  }
  return sum;
}

export function taylorExp(x: number, maxOrder: number): number {
  let sum = 0;
  for (let k = 0; k <= maxOrder; k++) {
    sum += Math.pow(x, k) / factorial(k);
  }
  return sum;
}

// ==========================================
// Probability & Statistics
// ==========================================

export function normalPdf(x: number, mu = 0, sigma = 1): number {
  const z = (x - mu) / sigma;
  return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
}

/** Abramowitz & Stegun approximation for standard normal CDF */
export function normalCdf(x: number, mu = 0, sigma = 1): number {
  const z = (x - mu) / (sigma * Math.SQRT2);
  const sign = z < 0 ? -1 : 1;
  const az = Math.abs(z);
  const t = 1 / (1 + 0.3275911 * az);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf =
    1 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-az * az);
  return 0.5 * (1 + sign * erf);
}

export function binomialCoeff(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  const m = Math.min(k, n - k);
  let res = 1;
  for (let i = 1; i <= m; i++) {
    res = (res * (n - m + i)) / i;
  }
  return res;
}

export function binomialPmf(n: number, k: number, p: number): number {
  return binomialCoeff(n, k) * Math.pow(p, k) * Math.pow(1 - p, n - k);
}

export interface BayesResult {
  truePositive: number;
  falsePositive: number;
  falseNegative: number;
  trueNegative: number;
  evidencePositive: number;
  posteriorGivenPositive: number;
}

/**
 * Computes exact Bayes' theorem area decomposition:
 * P(H|E) = P(E|H) P(H) / [P(E|H) P(H) + P(E|~H) P(~H)]
 */
export function bayesPosterior(
  prior: number,
  sensitivity: number,
  falsePositiveRate: number,
): BayesResult {
  const pH = clamp(prior, 0, 1);
  const pNotH = 1 - pH;
  const tp = pH * clamp(sensitivity, 0, 1);
  const fn = pH - tp;
  const fp = pNotH * clamp(falsePositiveRate, 0, 1);
  const tn = pNotH - fp;
  const evidence = tp + fp;
  return {
    truePositive: tp,
    falsePositive: fp,
    falseNegative: fn,
    trueNegative: tn,
    evidencePositive: evidence,
    posteriorGivenPositive: evidence > 1e-12 ? tp / evidence : 0,
  };
}

export type BaseDistributionType = 'uniform' | 'skewed' | 'bimodal' | 'u-shaped';

export function sampleBaseDistribution(type: BaseDistributionType): number {
  const u = Math.random();
  switch (type) {
    case 'uniform':
      return u;
    case 'skewed':
      // Exponential-like bounded in [0, 1]
      return Math.pow(u, 2.6);
    case 'bimodal': {
      // Two peaks around 0.22 and 0.78
      const center = Math.random() < 0.5 ? 0.22 : 0.78;
      const noise = (Math.random() + Math.random() - 1) * 0.14;
      return clamp(center + noise, 0.01, 0.99);
    }
    case 'u-shaped':
      // Arcsine distribution U-shape on [0, 1]
      return 0.5 - 0.5 * Math.cos(Math.PI * u);
  }
}

export function distributionStats(type: BaseDistributionType): { mean: number; std: number } {
  switch (type) {
    case 'uniform':
      return { mean: 0.5, std: Math.sqrt(1 / 12) };
    case 'skewed': {
      // For X = U^a, E[X] = 1/(a+1), E[X^2] = 1/(2a+1)
      const a = 2.6;
      const mean = 1 / (a + 1);
      const variance = 1 / (2 * a + 1) - mean * mean;
      return { mean, std: Math.sqrt(variance) };
    }
    case 'bimodal':
      return { mean: 0.5, std: 0.285 };
    case 'u-shaped':
      return { mean: 0.5, std: Math.sqrt(1 / 8) };
  }
}

// ==========================================
// Modern LLM & Transformer Math Primitives
// ==========================================

export function dotProduct(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += a[i] * b[i];
  return sum;
}

export function vectorNorm(v: readonly number[]): number {
  return Math.sqrt(dotProduct(v, v));
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const denom = vectorNorm(a) * vectorNorm(b);
  if (denom < 1e-12) return 0;
  return dotProduct(a, b) / denom;
}

/**
 * Numerically stable temperature-scaled Softmax.
 * Entries equal to -Infinity (causal mask) map cleanly to 0.
 */
export function softmax(logits: readonly number[], temperature = 1): number[] {
  const safeT = Math.max(1e-3, temperature);
  let maxVal = -Infinity;
  for (const x of logits) {
    if (Number.isFinite(x) && x / safeT > maxVal) {
      maxVal = x / safeT;
    }
  }
  if (!Number.isFinite(maxVal)) {
    return logits.map(() => 0);
  }
  const exps = logits.map((x) => (Number.isFinite(x) ? Math.exp(x / safeT - maxVal) : 0));
  const sum = exps.reduce((acc, v) => acc + v, 0);
  if (sum <= 0) return logits.map(() => 0);
  return exps.map((e) => e / sum);
}

/**
 * Scaled Dot-Product Attention: Softmax((Q K^T) / sqrt(d_k) + Mask) V
 */
export function scaledDotProductAttention(
  queries: readonly (readonly number[])[],
  keys: readonly (readonly number[])[],
  values: readonly (readonly number[])[],
  options?: { causal?: boolean; temperature?: number },
): { rawScores: number[][]; weights: number[][]; outputs: number[][] } {
  const seqLen = queries.length;
  const dk = Math.max(1, queries[0]?.length ?? 1);
  const scale = Math.sqrt(dk);
  const causal = options?.causal ?? false;
  const temp = options?.temperature ?? 1;

  const rawScores: number[][] = [];
  const weights: number[][] = [];
  const outputs: number[][] = [];

  for (let i = 0; i < seqLen; i++) {
    const rowScores: number[] = [];
    for (let j = 0; j < keys.length; j++) {
      if (causal && j > i) {
        rowScores.push(-Infinity);
      } else {
        rowScores.push(dotProduct(queries[i], keys[j]) / scale);
      }
    }
    rawScores.push(rowScores);
    const w = softmax(rowScores, temp);
    weights.push(w);

    const dv = values[0]?.length ?? 0;
    const out = new Array<number>(dv).fill(0);
    for (let j = 0; j < keys.length; j++) {
      const weight = w[j];
      for (let d = 0; d < dv; d++) {
        out[d] += weight * values[j][d];
      }
    }
    outputs.push(out);
  }

  return { rawScores, weights, outputs };
}

/**
 * 2D Rotary Position Embedding (RoPE) rotation of a 2D subspace pair by angle m * theta.
 */
export function ropeRotate2D(v: Vec2, pos: number, freqTheta = 0.5): Vec2 {
  const angle = pos * freqTheta;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c];
}

/**
 * RMSNorm: x / sqrt(mean(x^2) + eps) * gamma
 */
export function rmsNorm(x: readonly number[], eps = 1e-6): number[] {
  if (x.length === 0) return [];
  const meanSq = x.reduce((acc, v) => acc + v * v, 0) / x.length;
  const rms = Math.sqrt(meanSq + eps);
  return x.map((v) => v / rms);
}

/** SiLU / Swish activation used in SwiGLU (LLaMA, Qwen, DeepSeek) */
export function silu(x: number): number {
  return x / (1 + Math.exp(-x));
}

/** GELU activation (tanh approximation used in GPT / BERT) */
export function gelu(x: number): number {
  return 0.5 * x * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (x + 0.044715 * x * x * x)));
}
