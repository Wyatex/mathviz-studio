import { clamp, factorial, taylorCos, taylorExp, taylorSin } from '@/engine/math/core';

// ============================================================================
// Mode 1: Derivative Microscope Function  f(x) = sin(x) + 0.35 x^2
// ============================================================================

export function microscopeFn(x: number): number {
  return Math.sin(x) + 0.35 * x * x;
}

export function microscopeDerivative(x: number): number {
  return Math.cos(x) + 0.7 * x;
}

// ============================================================================
// Mode 2: Taylor Series Target Functions
// ============================================================================

export type TaylorTargetId = 'sin' | 'cos' | 'exp';

export interface TaylorTargetSpec {
  id: TaylorTargetId;
  label: string;
  texName: string;
  fn: (x: number) => number;
  taylor: (x: number, order: number) => number;
  defaultOrder: number;
  maxOrder: number;
  worldSpanX: number;
  centerY: number;
  probeDefaultX: number;
}

export const TAYLOR_TARGETS: Record<TaylorTargetId, TaylorTargetSpec> = {
  sin: {
    id: 'sin',
    label: 'sin(x)',
    texName: '\\sin(x)',
    fn: (x) => Math.sin(x),
    taylor: (x, order) => taylorSin(x, order),
    defaultOrder: 5,
    maxOrder: 13,
    worldSpanX: 13.5,
    centerY: 0,
    probeDefaultX: 2.2,
  },
  cos: {
    id: 'cos',
    label: 'cos(x)',
    texName: '\\cos(x)',
    fn: (x) => Math.cos(x),
    taylor: (x, order) => taylorCos(x, order),
    defaultOrder: 4,
    maxOrder: 12,
    worldSpanX: 13.5,
    centerY: 0,
    probeDefaultX: 2.0,
  },
  exp: {
    id: 'exp',
    label: 'eˣ',
    texName: 'e^x',
    fn: (x) => Math.exp(x),
    taylor: (x, order) => taylorExp(x, order),
    defaultOrder: 4,
    maxOrder: 10,
    worldSpanX: 10.5,
    centerY: 2.2,
    probeDefaultX: 1.8,
  },
};

/**
 * Evaluates a fractional-order Taylor polynomial for silky 3B1B "unfolding arm" transitions.
 */
export function evaluateSmoothTaylor(target: TaylorTargetId, x: number, smoothOrder: number): number {
  const spec = TAYLOR_TARGETS[target];
  const low = Math.max(0, Math.floor(smoothOrder));
  const high = Math.min(spec.maxOrder, Math.ceil(smoothOrder));
  const frac = smoothOrder - low;
  if (low === high || frac < 1e-4) {
    return spec.taylor(x, low);
  }
  const yLow = spec.taylor(x, low);
  const yHigh = spec.taylor(x, high);
  return yLow + (yHigh - yLow) * frac;
}

/**
 * Builds a clean, color-coded KaTeX string for the N-th order Maclaurin polynomial.
 */
export function buildTaylorPolynomialTex(target: TaylorTargetId, order: number): string {
  const terms: Array<{ sign: '+' | '-'; body: string; degree: number }> = [];

  if (target === 'sin') {
    for (let n = 0; 2 * n + 1 <= order; n++) {
      const k = 2 * n + 1;
      const sign: '+' | '-' = n % 2 === 0 ? '+' : '-';
      const body = k === 1 ? 'x' : `\\frac{x^{${k}}}{${k}!}`;
      terms.push({ sign, body, degree: k });
    }
  } else if (target === 'cos') {
    for (let n = 0; 2 * n <= order; n++) {
      const k = 2 * n;
      const sign: '+' | '-' = n % 2 === 0 ? '+' : '-';
      const body = k === 0 ? '1' : `\\frac{x^{${k}}}{${k}!}`;
      terms.push({ sign, body, degree: k });
    }
  } else {
    for (let k = 0; k <= order; k++) {
      const body = k === 0 ? '1' : k === 1 ? 'x' : `\\frac{x^{${k}}}{${k}!}`;
      terms.push({ sign: '+', body, degree: k });
    }
  }

  if (terms.length === 0) {
    return `\\textcolor{#F7D060}{P_{${order}}(x)} = 0`;
  }

  // Keep KaTeX compact if there are many terms: show first 4 + \cdots + last term
  const maxVisible = 5;
  const formatTerm = (t: { sign: '+' | '-'; body: string }, isFirst: boolean, highlight: boolean) => {
    const prefix = isFirst ? (t.sign === '-' ? '-' : '') : ` ${t.sign} `;
    return highlight ? `${prefix}\\textcolor{#F7D060}{${t.body}}` : `${prefix}${t.body}`;
  };

  let rhs = '';
  if (terms.length <= maxVisible) {
    rhs = terms
      .map((t, i) => formatTerm(t, i === 0, i === terms.length - 1 && terms.length > 1))
      .join('');
  } else {
    const head = terms
      .slice(0, 3)
      .map((t, i) => formatTerm(t, i === 0, false))
      .join('');
    const tail = terms[terms.length - 1];
    rhs = `${head} + \\cdots ${formatTerm(tail, false, true)}`;
  }

  return `\\textcolor{#F7D060}{P_{${order}}(x)} = ${rhs}`;
}

/**
 * Estimates the largest symmetric interval [-R, R] where |P_N(x) - f(x)| < threshold.
 */
export function estimateAccurateRadius(
  target: TaylorTargetId,
  order: number,
  threshold = 0.08,
  maxSearch = 7.5,
): number {
  const spec = TAYLOR_TARGETS[target];
  const step = 0.05;
  for (let r = step; r <= maxSearch; r += step) {
    const errPos = Math.abs(spec.taylor(r, order) - spec.fn(r));
    const errNeg = Math.abs(spec.taylor(-r, order) - spec.fn(-r));
    if (errPos > threshold || errNeg > threshold) {
      return Math.max(0, r - step);
    }
  }
  return maxSearch;
}

export function taylorTermCoefficient(target: TaylorTargetId, degree: number): number {
  if (target === 'sin') {
    if (degree % 2 === 0) return 0;
    const n = (degree - 1) / 2;
    return (n % 2 === 0 ? 1 : -1) / factorial(degree);
  }
  if (target === 'cos') {
    if (degree % 2 === 1) return 0;
    const n = degree / 2;
    return (n % 2 === 0 ? 1 : -1) / factorial(degree);
  }
  return 1 / factorial(degree);
}

// ============================================================================
// Mode 3: 3D Surfaces z = f(x, y) & Analytic Gradients
// ============================================================================

export type SurfacePresetId = 'peaks' | 'saddle' | 'ripples';

export interface SurfacePresetSpec {
  id: SurfacePresetId;
  name: string;
  shortName: string;
  formulaTex: string;
  domain: number; // [-domain, domain]
  zMin: number;
  zMax: number;
  defaultPoint: [number, number];
  fn: (x: number, y: number) => number;
  grad: (x: number, y: number) => [number, number];
}

export const SURFACE_PRESETS: Record<SurfacePresetId, SurfacePresetSpec> = {
  peaks: {
    id: 'peaks',
    name: '双峰山谷',
    shortName: '双峰山谷',
    formulaTex:
      'z = 1.6 e^{-0.4((x-1)^2+(y-0.5)^2)} - 1.2 e^{-0.5((x+1.2)^2+(y+0.8)^2)}',
    domain: 3.1,
    zMin: -1.25,
    zMax: 1.65,
    defaultPoint: [0.25, -0.2],
    fn: (x, y) => {
      const dx1 = x - 1;
      const dy1 = y - 0.5;
      const g1 = 1.6 * Math.exp(-0.4 * (dx1 * dx1 + dy1 * dy1));
      const dx2 = x + 1.2;
      const dy2 = y + 0.8;
      const g2 = 1.2 * Math.exp(-0.5 * (dx2 * dx2 + dy2 * dy2));
      return g1 - g2;
    },
    grad: (x, y) => {
      const dx1 = x - 1;
      const dy1 = y - 0.5;
      const g1 = 1.6 * Math.exp(-0.4 * (dx1 * dx1 + dy1 * dy1));
      const dx2 = x + 1.2;
      const dy2 = y + 0.8;
      const g2 = 1.2 * Math.exp(-0.5 * (dx2 * dx2 + dy2 * dy2));
      const dfdx = -0.8 * dx1 * g1 + 1.0 * dx2 * g2;
      const dfdy = -0.8 * dy1 * g1 + 1.0 * dy2 * g2;
      return [dfdx, dfdy];
    },
  },
  saddle: {
    id: 'saddle',
    name: '马鞍面',
    shortName: '马鞍面',
    formulaTex: 'z = 0.25(x^2 - y^2)',
    domain: 2.8,
    zMin: -1.8,
    zMax: 1.8,
    defaultPoint: [1.1, 0.8],
    fn: (x, y) => 0.25 * (x * x - y * y),
    grad: (x, y) => [0.5 * x, -0.5 * y],
  },
  ripples: {
    id: 'ripples',
    name: '波纹曲面',
    shortName: '波纹曲面',
    formulaTex: 'z = 0.8\\cos(0.9x)\\cos(0.9y)',
    domain: 3.1,
    zMin: -0.85,
    zMax: 0.85,
    defaultPoint: [0.85, 0.65],
    fn: (x, y) => 0.8 * Math.cos(0.9 * x) * Math.cos(0.9 * y),
    grad: (x, y) => [
      -0.72 * Math.sin(0.9 * x) * Math.cos(0.9 * y),
      -0.72 * Math.cos(0.9 * x) * Math.sin(0.9 * y),
    ],
  },
};

/**
 * Smooth 3Blue1Brown-inspired topographic elevation color ramp:
 * deep indigo valleys -> royal blue -> Manim cyan midlands -> emerald -> warm Manim gold peaks.
 */
export function elevationToRgb(tRaw: number): [number, number, number] {
  const t = clamp(tRaw, 0, 1);
  const stops: Array<{ p: number; rgb: [number, number, number] }> = [
    { p: 0.0, rgb: [0.11, 0.12, 0.34] }, // Deep indigo valley
    { p: 0.28, rgb: [0.14, 0.29, 0.58] }, // Midnight royal blue
    { p: 0.54, rgb: [0.22, 0.64, 0.82] }, // Manim cyan midlands
    { p: 0.78, rgb: [0.46, 0.82, 0.58] }, // Emerald slope
    { p: 0.94, rgb: [0.97, 0.82, 0.38] }, // Warm Manim gold peak
    { p: 1.0, rgb: [1.0, 0.94, 0.68] }, // Luminous summit
  ];

  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (t >= a.p && t <= b.p) {
      const u = (t - a.p) / (b.p - a.p);
      return [
        a.rgb[0] + (b.rgb[0] - a.rgb[0]) * u,
        a.rgb[1] + (b.rgb[1] - a.rgb[1]) * u,
        a.rgb[2] + (b.rgb[2] - a.rgb[2]) * u,
      ];
    }
  }
  return stops[stops.length - 1].rgb;
}
