import { describe, expect, it } from 'vitest';
import {
  bayesPosterior,
  binomialPmf,
  cosineSimilarity,
  det2,
  det3,
  dotProduct,
  eigen2x2,
  gelu,
  mulMat2,
  mulMat2Vec2,
  normalCdf,
  normalPdf,
  numericalDerivative,
  numericalGradient2D,
  rmsNorm,
  ropeRotate2D,
  scaledDotProductAttention,
  silu,
  softmax,
  taylorCos,
  taylorExp,
  taylorSin,
  type Vec2,
} from './core';

describe('MathCore numerical engine', () => {
  it('computes 2x2 determinants, products, and matrix-vector multiplication', () => {
    const a: [[number, number], [number, number]] = [
      [2, 1],
      [1, 3],
    ];
    expect(det2(a)).toBeCloseTo(5, 8);
    expect(mulMat2Vec2(a, [1, 2])).toEqual([4, 7]);

    const rot90: [[number, number], [number, number]] = [
      [0, -1],
      [1, 0],
    ];
    const prod = mulMat2(rot90, rot90);
    expect(prod).toEqual([
      [-1, 0],
      [0, -1],
    ]);
    expect(det2(rot90)).toBeCloseTo(1, 8);
  });

  it('finds real and complex eigenvalues for 2x2 matrices', () => {
    const diag: [[number, number], [number, number]] = [
      [3, 0],
      [0, -1],
    ];
    const res = eigen2x2(diag);
    expect(res.hasRealEigenvalues).toBe(true);
    expect(res.pairs.map((p) => p.lambda).sort((a, b) => b - a)).toEqual([3, -1]);

    // Pure 90-degree rotation has no real eigenvalues
    const rot: [[number, number], [number, number]] = [
      [0, -1],
      [1, 0],
    ];
    const rotRes = eigen2x2(rot);
    expect(rotRes.hasRealEigenvalues).toBe(false);
    expect(rotRes.complexPair?.real).toBeCloseTo(0, 6);
    expect(rotRes.complexPair?.imag).toBeCloseTo(1, 6);
  });

  it('computes 3x3 determinant accurately', () => {
    expect(
      det3([
        [2, 0, 0],
        [0, 3, 0],
        [0, 0, -4],
      ]),
    ).toBeCloseTo(-24, 8);
  });

  it('computes derivatives, gradients, and Taylor approximations accurately', () => {
    expect(numericalDerivative((x) => x * x * x, 2)).toBeCloseTo(12, 4);
    const [gx, gy] = numericalGradient2D((x, y) => x * x + 3 * y, 2, 5);
    expect(gx).toBeCloseTo(4, 4);
    expect(gy).toBeCloseTo(3, 4);

    expect(taylorSin(1, 9)).toBeCloseTo(Math.sin(1), 6);
    expect(taylorCos(1, 10)).toBeCloseTo(Math.cos(1), 6);
    expect(taylorExp(1, 12)).toBeCloseTo(Math.E, 6);
  });

  it('computes probability distributions and Bayes rare-disease posterior accurately', () => {
    expect(normalPdf(0, 0, 1)).toBeCloseTo(1 / Math.sqrt(2 * Math.PI), 6);
    expect(normalCdf(0, 0, 1)).toBeCloseTo(0.5, 5);
    expect(normalCdf(1.96, 0, 1)).toBeCloseTo(0.975, 3);
    expect(binomialPmf(4, 2, 0.5)).toBeCloseTo(6 / 16, 8);

    // Classic rare-disease paradox: 1% prior, 99% sensitivity, 5% false positive rate
    const bayes = bayesPosterior(0.01, 0.99, 0.05);
    expect(bayes.posteriorGivenPositive).toBeCloseTo((0.01 * 0.99) / (0.01 * 0.99 + 0.99 * 0.05), 6);
    expect(bayes.posteriorGivenPositive).toBeCloseTo(1 / 6, 4);
  });

  it('computes dot product and cosine similarity accurately', () => {
    expect(dotProduct([1, 2, 3], [4, -5, 6])).toBeCloseTo(12, 8);
    expect(dotProduct([1, 0], [0, 1])).toBeCloseTo(0, 8);

    expect(cosineSimilarity([2, 4], [1, 2])).toBeCloseTo(1, 8);
    expect(cosineSimilarity([1, 0], [0, 5])).toBeCloseTo(0, 8);
    expect(cosineSimilarity([3, -4], [-6, 8])).toBeCloseTo(-1, 8);
    expect(cosineSimilarity([0, 0], [1, 2])).toBe(0);
  });

  it('computes numerically stable temperature-scaled softmax with -Infinity masking', () => {
    const probs = softmax([2, 1, 0]);
    const sum = probs.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 8);
    expect(probs[0]).toBeGreaterThan(probs[1]);
    expect(probs[1]).toBeGreaterThan(probs[2]);

    // Shift invariance (numerical stability for large logits)
    const shifted = softmax([1002, 1001, 1000]);
    shifted.forEach((p, idx) => expect(p).toBeCloseTo(probs[idx], 8));

    // Low temperature sharpens peak; high temperature flattens distribution
    const sharp = softmax([2, 1, 0], 0.2);
    const flat = softmax([2, 1, 0], 5.0);
    expect(sharp[0]).toBeGreaterThan(probs[0]);
    expect(flat[0]).toBeLessThan(probs[0]);

    // Causal -Infinity entries map strictly to 0
    const masked = softmax([1.5, 0.5, -Infinity, -Infinity]);
    expect(masked[2]).toBe(0);
    expect(masked[3]).toBe(0);
    expect(masked[0] + masked[1]).toBeCloseTo(1, 8);
    expect(softmax([-Infinity, -Infinity])).toEqual([0, 0]);
  });

  it('computes scaled dot-product attention with and without causal masking', () => {
    const queries = [
      [1, 0, 1, 0],
      [0, 1, 0, 1],
      [1, 1, 0, 0],
    ];
    const keys = [
      [1, 0, 1, 0],
      [0, 1, 0, 1],
      [0, 0, 1, 1],
    ];
    const values = [
      [10, 0],
      [0, 20],
      [5, 5],
    ];

    // Non-causal: verify sqrt(d_k) = 2 scaling, normalized weights, and weighted value sum
    const full = scaledDotProductAttention(queries, keys, values);
    expect(full.rawScores[0][0]).toBeCloseTo(2 / Math.sqrt(4), 8);
    expect(full.rawScores[0][1]).toBeCloseTo(0, 8);
    for (const row of full.weights) {
      expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 8);
    }
    const expectedOut0 = [
      full.weights[0][0] * 10 + full.weights[0][1] * 0 + full.weights[0][2] * 5,
      full.weights[0][0] * 0 + full.weights[0][1] * 20 + full.weights[0][2] * 5,
    ];
    expect(full.outputs[0][0]).toBeCloseTo(expectedOut0[0], 8);
    expect(full.outputs[0][1]).toBeCloseTo(expectedOut0[1], 8);

    // Causal masking: j > i scores are -Infinity, weights are strictly 0, no future leakage
    const causal = scaledDotProductAttention(queries, keys, values, { causal: true });
    for (let i = 0; i < queries.length; i++) {
      expect(causal.weights[i].reduce((a, b) => a + b, 0)).toBeCloseTo(1, 8);
      for (let j = i + 1; j < keys.length; j++) {
        expect(causal.rawScores[i][j]).toBe(-Infinity);
        expect(causal.weights[i][j]).toBe(0);
      }
    }
    // Token 0 can only attend to token 0
    expect(causal.weights[0]).toEqual([1, 0, 0]);
    expect(causal.outputs[0]).toEqual(values[0]);

    // Modifying future token 2 value must not change causal outputs for tokens 0 and 1
    const perturbedValues = [values[0], values[1], [999, -999]];
    const causalPerturbed = scaledDotProductAttention(queries, keys, perturbedValues, {
      causal: true,
    });
    expect(causalPerturbed.outputs[0]).toEqual(causal.outputs[0]);
    expect(causalPerturbed.outputs[1]).toEqual(causal.outputs[1]);
  });

  it('proves exact RoPE relative-position dot-product invariance', () => {
    const q: Vec2 = [1.7, -0.9];
    const k: Vec2 = [-0.6, 2.3];
    const freqTheta = 0.37;

    // Position 0 is identity and rotation preserves Euclidean norm
    expect(ropeRotate2D(q, 0, freqTheta)).toEqual(q);
    const rotated = ropeRotate2D(q, 7, freqTheta);
    expect(Math.hypot(rotated[0], rotated[1])).toBeCloseTo(Math.hypot(q[0], q[1]), 10);

    // Exact relative-position invariance: <R_{m+s} q, R_{n+s} k> === <R_m q, R_n k> === <R_{m-n} q, k>
    const m = 3;
    const n = 11;
    const baseDot = dotProduct(ropeRotate2D(q, m, freqTheta), ropeRotate2D(k, n, freqTheta));
    const relativeDot = dotProduct(ropeRotate2D(q, m - n, freqTheta), k);
    expect(baseDot).toBeCloseTo(relativeDot, 10);

    for (const shift of [-5, 1, 4, 29, 128]) {
      const shiftedDot = dotProduct(
        ropeRotate2D(q, m + shift, freqTheta),
        ropeRotate2D(k, n + shift, freqTheta),
      );
      expect(shiftedDot).toBeCloseTo(baseDot, 10);
    }
  });

  it('computes RMSNorm, SiLU, and GELU accurately', () => {
    // RMSNorm produces unit root-mean-square and is positive-scale invariant
    expect(rmsNorm([])).toEqual([]);
    const x = [3, -4, 0, 5];
    const normed = rmsNorm(x);
    const rmsOut = Math.sqrt(normed.reduce((acc, v) => acc + v * v, 0) / normed.length);
    expect(rmsOut).toBeCloseTo(1, 6);

    const scaledNormed = rmsNorm(x.map((v) => v * 10));
    scaledNormed.forEach((v, i) => expect(v).toBeCloseTo(normed[i], 5));

    // SiLU: x * sigmoid(x)
    expect(silu(0)).toBeCloseTo(0, 8);
    expect(silu(2)).toBeCloseTo(2 / (1 + Math.exp(-2)), 8);
    expect(silu(-1)).toBeLessThan(0);
    expect(silu(-1)).toBeGreaterThan(-0.3);
    expect(silu(20)).toBeCloseTo(20, 6);
    expect(silu(-20)).toBeCloseTo(0, 6);

    // GELU (tanh approximation)
    expect(gelu(0)).toBeCloseTo(0, 8);
    expect(gelu(1)).toBeCloseTo(0.84119, 4);
    expect(gelu(-1)).toBeCloseTo(-0.15881, 4);
    expect(gelu(10)).toBeCloseTo(10, 6);
    expect(gelu(-10)).toBeCloseTo(0, 6);
  });
});
