import { clamp } from '@/engine/math/core';

export type ConicKind = 'circle' | 'ellipse' | 'parabola' | 'hyperbola';

/** Half-apex angle of the double cone (45 degrees -> tan(alpha) = 1). */
export const CONE_ALPHA_DEG = 45;
export const CONE_ALPHA_RAD = (CONE_ALPHA_DEG * Math.PI) / 180;
export const CONE_HALF_HEIGHT = 3.2;

export const PARABOLA_EPS_DEG = 0.35;
export const CIRCLE_EPS_DEG = 0.5;

export interface ConicClassification {
  kind: ConicKind;
  zhName: string;
  enName: string;
  color: string;
  eccentricity: number;
  isDegenerate: boolean;
}

export function eccentricityFromTheta(thetaDeg: number): number {
  const rad = (clamp(thetaDeg, 0, 89.5) * Math.PI) / 180;
  return Math.sin(rad) / Math.cos(CONE_ALPHA_RAD);
}

export function thetaFromEccentricity(e: number): number {
  const sinVal = clamp(e * Math.cos(CONE_ALPHA_RAD), 0, Math.sin((82 * Math.PI) / 180));
  return (Math.asin(sinVal) * 180) / Math.PI;
}

export function classifyFromTheta(thetaDeg: number, heightOffset = 1): ConicClassification {
  const e = eccentricityFromTheta(thetaDeg);
  const isDegenerate = Math.abs(heightOffset) < 0.04;

  if (thetaDeg <= CIRCLE_EPS_DEG) {
    return {
      kind: 'circle',
      zhName: isDegenerate ? '退化为单点（圆锥顶点）' : '圆',
      enName: 'Circle',
      color: '#83C167',
      eccentricity: 0,
      isDegenerate,
    };
  }
  if (Math.abs(thetaDeg - CONE_ALPHA_DEG) <= PARABOLA_EPS_DEG) {
    return {
      kind: 'parabola',
      zhName: isDegenerate ? '退化为单条母线' : '抛物线',
      enName: 'Parabola',
      color: '#58C4DD',
      eccentricity: 1,
      isDegenerate,
    };
  }
  if (thetaDeg < CONE_ALPHA_DEG) {
    return {
      kind: 'ellipse',
      zhName: isDegenerate ? '退化为单点（圆锥顶点）' : '椭圆',
      enName: 'Ellipse',
      color: '#F7D060',
      eccentricity: e,
      isDegenerate,
    };
  }
  return {
    kind: 'hyperbola',
    zhName: isDegenerate ? '退化为两条相交直线' : '双曲线',
    enName: 'Hyperbola',
    color: '#FC6255',
    eccentricity: e,
    isDegenerate,
  };
}

export function classifyFromEccentricity(e: number): ConicClassification {
  if (e < 0.02) {
    return {
      kind: 'circle',
      zhName: '圆',
      enName: 'Circle',
      color: '#83C167',
      eccentricity: 0,
      isDegenerate: false,
    };
  }
  if (Math.abs(e - 1) <= 0.015) {
    return {
      kind: 'parabola',
      zhName: '抛物线',
      enName: 'Parabola',
      color: '#58C4DD',
      eccentricity: 1,
      isDegenerate: false,
    };
  }
  if (e < 1) {
    return {
      kind: 'ellipse',
      zhName: '椭圆',
      enName: 'Ellipse',
      color: '#F7D060',
      eccentricity: e,
      isDegenerate: false,
    };
  }
  return {
    kind: 'hyperbola',
    zhName: '双曲线',
    enName: 'Hyperbola',
    color: '#FC6255',
    eccentricity: e,
    isDegenerate: false,
  };
}

export interface ConicCurve3D {
  /** Contiguous polylines in Three.js world space [x, y, z] clipped neatly inside |y| <= H. */
  branches: Array<Array<[number, number, number]>>;
  /** Optional single point when the plane passes right through the apex for theta < 45 deg. */
  apexPoint?: [number, number, number];
}

/**
 * Exact analytical 3D intersection between the double cone
 *   x^2 + z^2 = y^2   (half-apex angle alpha = 45 deg)
 * and the slicing plane
 *   y = z * tan(theta) + h
 *
 * Parametrized cleanly in plane coordinates (u, v):
 *   x = u,  y = h + v * sin(theta),  z = v * cos(theta)
 * yielding:
 *   u^2 + cos(2*theta) * v^2 - 2 * h * sin(theta) * v - h^2 = 0
 *
 * Every branch is clipped analytically to |y| <= maxY so endpoints rest cleanly on the cone rim
 * with zero spikes, zero NaNs, and smooth continuity across theta = 45 deg.
 */
export function computeConePlaneIntersection(
  thetaDeg: number,
  heightOffset: number,
  maxY = CONE_HALF_HEIGHT,
): ConicCurve3D {
  const thetaRad = (clamp(thetaDeg, 0, 88) * Math.PI) / 180;
  const s = Math.sin(thetaRad);
  const c = Math.cos(thetaRad);
  const h = heightOffset;
  const B = c * c - s * s; // cos(2*theta)

  const toWorld = (u: number, v: number): [number, number, number] => [
    u,
    h + v * s,
    v * c,
  ];

  // Degenerate case: plane slices right through the cone apex (h ~ 0)
  if (Math.abs(h) < 0.015) {
    if (B > 1e-6) {
      return { branches: [], apexPoint: [0, 0, 0] };
    }
    if (Math.abs(B) <= 1e-6) {
      // Single generatrix line u = 0, y = v*s
      const vMax = maxY / Math.max(s, 1e-4);
      return {
        branches: [[toWorld(0, -vMax), toWorld(0, vMax)]],
      };
    }
    // Pair of intersecting lines u = +/- sqrt(-B) * v
    const k = Math.sqrt(-B);
    const vMax = maxY / Math.max(s, 1e-4);
    return {
      branches: [
        [toWorld(-k * vMax, -vMax), toWorld(k * vMax, vMax)],
        [toWorld(k * vMax, -vMax), toWorld(-k * vMax, vMax)],
      ],
    };
  }

  // Case 1: Parabola (|cos(2*theta)| <= 1e-6, i.e., theta within ~0.00003 deg of 45 deg)
  if (Math.abs(B) <= 1e-6) {
    const absH = Math.abs(h);
    const uSqMax = 2 * absH * maxY - absH * absH;
    if (uSqMax <= 1e-6) {
      return { branches: [] };
    }
    const uMax = Math.sqrt(uSqMax);
    const samples = 160;
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i <= samples; i++) {
      const u = -uMax + (2 * uMax * i) / samples;
      const v = (u * u - h * h) / (2 * h * s);
      pts.push(toWorld(u, v));
    }
    return { branches: [pts] };
  }

  // Case 2: Circle / Ellipse (B > 1e-6)
  if (B > 1e-6) {
    const v0 = (h * s) / B;
    const aU = (Math.abs(h) * c) / Math.sqrt(B);
    const bV = (Math.abs(h) * c) / B;

    // Horizontal circle: y = h is constant
    if (s < 1e-5) {
      if (Math.abs(h) > maxY) return { branches: [] };
      const samples = 160;
      const pts: Array<[number, number, number]> = [];
      for (let i = 0; i <= samples; i++) {
        const phi = (2 * Math.PI * i) / samples;
        pts.push(toWorld(aU * Math.cos(phi), v0 + bV * Math.sin(phi)));
      }
      return { branches: [pts] };
    }

    const yCenter = h + v0 * s;
    const yAmp = bV * s; // > 0
    const qMinRaw = (-maxY - yCenter) / yAmp;
    const qMaxRaw = (maxY - yCenter) / yAmp;

    // Completely outside cone height bounds
    if (qMaxRaw < -1 || qMinRaw > 1) {
      return { branches: [] };
    }

    // Entire ellipse fits cleanly inside the cone
    if (qMinRaw <= -1 && qMaxRaw >= 1) {
      const samples = 180;
      const pts: Array<[number, number, number]> = [];
      for (let i = 0; i <= samples; i++) {
        const phi = (2 * Math.PI * i) / samples;
        pts.push(toWorld(aU * Math.cos(phi), v0 + bV * Math.sin(phi)));
      }
      return { branches: [pts] };
    }

    // Partially clipped by top or bottom cone rim -> sample exact valid phi intervals
    const qMin = clamp(qMinRaw, -1, 1);
    const qMax = clamp(qMaxRaw, -1, 1);
    const aMin = Math.asin(qMin);
    const aMax = Math.asin(qMax);

    const sampleArc = (phiStart: number, phiEnd: number, count: number) => {
      const arc: Array<[number, number, number]> = [];
      for (let i = 0; i <= count; i++) {
        const phi = phiStart + ((phiEnd - phiStart) * i) / count;
        arc.push(toWorld(aU * Math.cos(phi), v0 + bV * Math.sin(phi)));
      }
      return arc;
    };

    if (qMinRaw <= -1 && qMaxRaw < 1) {
      // Single arc passing through bottom vertex (phi = 3*pi/2)
      return { branches: [sampleArc(Math.PI - aMax, 2 * Math.PI + aMax, 160)] };
    }
    if (qMinRaw > -1 && qMaxRaw >= 1) {
      // Single arc passing through top vertex (phi = pi/2)
      return { branches: [sampleArc(aMin, Math.PI - aMin, 160)] };
    }
    // Clipped at both ends -> two symmetric arcs
    return {
      branches: [
        sampleArc(aMin, aMax, 96),
        sampleArc(Math.PI - aMax, Math.PI - aMin, 96),
      ],
    };
  }

  // Case 3: Hyperbola (B < -1e-3)
  const C = -B; // s^2 - c^2 > 0
  const v0 = -(h * s) / C;
  const aV = (Math.abs(h) * c) / C;
  const bU = (Math.abs(h) * c) / Math.sqrt(C);
  const yShift = -(h * c * c) / C;
  const yScale = aV * s; // > 0

  const branches: Array<Array<[number, number, number]>> = [];
  const samples = 130;

  // Upper branch (+1): y(t) = yShift + yScale * cosh(t) > 0
  const coshMaxUpper = (maxY - yShift) / yScale;
  if (coshMaxUpper > 1 + 1e-6) {
    const tMax = Math.acosh(coshMaxUpper);
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i <= samples; i++) {
      const t = -tMax + (2 * tMax * i) / samples;
      pts.push(toWorld(bU * Math.sinh(t), v0 + aV * Math.cosh(t)));
    }
    branches.push(pts);
  }

  // Lower branch (-1): y(t) = yShift - yScale * cosh(t) < 0
  const coshMaxLower = (maxY + yShift) / yScale;
  if (coshMaxLower > 1 + 1e-6) {
    const tMax = Math.acosh(coshMaxLower);
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i <= samples; i++) {
      const t = -tMax + (2 * tMax * i) / samples;
      pts.push(toWorld(bU * Math.sinh(t), v0 - aV * Math.cosh(t)));
    }
    branches.push(pts);
  }

  return { branches };
}
