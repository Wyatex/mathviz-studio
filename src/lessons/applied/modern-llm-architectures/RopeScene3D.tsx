import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { Stage3D, SpriteLabel3D, type CameraPreset } from '@/engine/stage3d/Stage3D';
import { dotProduct, ropeRotate2D, type Vec2 } from '@/engine/math/core';

export interface RopeScene3DProps {
  posM: number;
  posN: number;
  thetaFast: number;
  thetaSlow: number;
  showRelativeBridge: boolean;
  shiftPulseKey: number;
  cameraPreset?: CameraPreset;
  presetKey?: string | number;
}

const MAX_POS = 12;
const HELIX_HALF_LEN = 4.6;
const HELIX_RADIUS = 1.08;
const FAST_Y = 1.48;
const SLOW_Y = -1.48;

// Base unrotated Query & Key 2D subspace vectors (chosen so dot product is vivid & non-trivial)
const Q_FAST_BASE: Vec2 = [0.95, 0.31];
const K_FAST_BASE: Vec2 = [0.82, 0.57];
const Q_SLOW_BASE: Vec2 = [0.92, -0.39];
const K_SLOW_BASE: Vec2 = [0.76, 0.65];

function posToX(pos: number): number {
  return -HELIX_HALF_LEN + (pos / MAX_POS) * (HELIX_HALF_LEN * 2);
}

interface VectorArrow3DProps {
  origin: [number, number, number];
  dirYZ: Vec2; // [yOffset, zOffset] in the YZ plane perpendicular to X
  color: string;
  length?: number;
  radius?: number;
  opacity?: number;
}

/**
 * 3D glowing vector arrow lying in the YZ rotation plane at x = origin[0].
 */
const VectorArrow3D: React.FC<VectorArrow3DProps> = ({
  origin,
  dirYZ,
  color,
  length = HELIX_RADIUS,
  radius = 0.042,
  opacity = 1,
}) => {
  const norm = Math.hypot(dirYZ[0], dirYZ[1]) || 1;
  const uy = dirYZ[0] / norm;
  const uz = dirYZ[1] / norm;
  const shaftLen = Math.max(0.12, length - 0.22);
  const headLen = 0.24;

  // Quaternion aligning local +Y axis to (0, uy, uz)
  const quaternion = useMemo(() => {
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, uy, uz));
    return q;
  }, [uy, uz]);

  const shaftPos: [number, number, number] = [
    origin[0],
    origin[1] + uy * (shaftLen * 0.5),
    origin[2] + uz * (shaftLen * 0.5),
  ];

  const tipPos: [number, number, number] = [
    origin[0],
    origin[1] + uy * (shaftLen + headLen * 0.45),
    origin[2] + uz * (shaftLen + headLen * 0.45),
  ];

  return (
    <group>
      <mesh position={shaftPos} quaternion={quaternion}>
        <cylinderGeometry args={[radius, radius, shaftLen, 14]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={opacity > 0.7 ? 0.55 : 0.2}
          transparent={opacity < 1}
          opacity={opacity}
        />
      </mesh>
      <mesh position={tipPos} quaternion={quaternion}>
        <coneGeometry args={[radius * 2.5, headLen, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={opacity > 0.7 ? 0.7 : 0.25}
          transparent={opacity < 1}
          opacity={opacity}
        />
      </mesh>
    </group>
  );
};

interface PhaseDisk3DProps {
  x: number;
  yCenter: number;
  color: string;
  radius?: number;
}

/**
 * Translucent glowing circular phase-ring disk perpendicular to the token position axis (X).
 */
const PhaseDisk3D: React.FC<PhaseDisk3DProps> = ({
  x,
  yCenter,
  color,
  radius = HELIX_RADIUS,
}) => {
  const ringPts = useMemo(() => {
    const pts: [number, number, number][] = [];
    const segs = 48;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push([x, yCenter + Math.cos(a) * radius, Math.sin(a) * radius]);
    }
    return pts;
  }, [x, yCenter, radius]);

  return (
    <group>
      <mesh position={[x, yCenter, 0]} rotation={[0, Math.PI / 2, 0]}>
        <circleGeometry args={[radius, 40]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.13}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <Line points={ringPts} color={color} lineWidth={2.2} transparent opacity={0.85} />
    </group>
  );
};

interface HelixTrackProps {
  yCenter: number;
  theta: number;
  helixColor: string;
  titleLabel: string;
  posM: number;
  posN: number;
  qBase: Vec2;
  kBase: Vec2;
  showRelativeBridge: boolean;
}

const HelixTrack3D: React.FC<HelixTrackProps> = ({
  yCenter,
  theta,
  helixColor,
  titleLabel,
  posM,
  posN,
  qBase,
  kBase,
  showRelativeBridge,
}) => {
  // Smooth continuous helix curve for reference unit vector [1, 0] rotated by m * theta
  const helixPoints = useMemo(() => {
    const pts: [number, number, number][] = [];
    const samples = 140;
    for (let i = 0; i <= samples; i++) {
      const p = (i / samples) * MAX_POS;
      const [ry, rz] = ropeRotate2D(qBase, p, theta);
      pts.push([posToX(p), yCenter + ry * HELIX_RADIUS, rz * HELIX_RADIUS]);
    }
    return pts;
  }, [yCenter, theta, qBase]);

  // Subtle background clock-hand spokes at every integer token position 0..12
  const integerSpokes = useMemo(() => {
    const list: Array<{
      pos: number;
      x: number;
      tip: [number, number, number];
    }> = [];
    for (let p = 0; p <= MAX_POS; p++) {
      const x = posToX(p);
      const [ry, rz] = ropeRotate2D(qBase, p, theta);
      list.push({
        pos: p,
        x,
        tip: [x, yCenter + ry * (HELIX_RADIUS * 0.86), rz * (HELIX_RADIUS * 0.86)],
      });
    }
    return list;
  }, [yCenter, theta, qBase]);

  const xM = posToX(posM);
  const xN = posToX(posN);
  const qRot = ropeRotate2D(qBase, posM, theta);
  const kRot = ropeRotate2D(kBase, posN, theta);

  // Relative angle arc projected onto the Query plane (x = xM) so the user sees (m - n) * theta directly
  const angleArcPoints = useMemo(() => {
    if (!showRelativeBridge) return [];
    const aQ = Math.atan2(qRot[1], qRot[0]);
    const aK = Math.atan2(kRot[1], kRot[0]);
    let diff = aK - aQ;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const pts: [number, number, number][] = [];
    const segs = 24;
    const arcR = HELIX_RADIUS * 0.52;
    for (let i = 0; i <= segs; i++) {
      const a = aQ + (diff * i) / segs;
      pts.push([xM, yCenter + Math.cos(a) * arcR, Math.sin(a) * arcR]);
    }
    return pts;
  }, [showRelativeBridge, qRot, kRot, xM, yCenter]);

  return (
    <group>
      {/* Central Token Position Spine */}
      <Line
        points={[
          [-HELIX_HALF_LEN - 0.3, yCenter, 0],
          [HELIX_HALF_LEN + 0.35, yCenter, 0],
        ]}
        color="#475569"
        lineWidth={1.6}
      />

      {/* Continuous glowing RoPE spiral */}
      <Line points={helixPoints} color={helixColor} lineWidth={2.4} transparent opacity={0.72} />

      {/* Channel label at left end */}
      <SpriteLabel3D
        text={titleLabel}
        position={[-HELIX_HALF_LEN - 1.35, yCenter + 0.45, 0]}
        color={helixColor}
        scale={0.38}
      />

      {/* Integer token ticks and subtle clock-hand spokes */}
      {integerSpokes.map((s) => {
        const isM = Math.abs(s.pos - posM) < 0.25;
        const isN = Math.abs(s.pos - posN) < 0.25;
        return (
          <group key={s.pos}>
            <mesh position={[s.x, yCenter, 0]}>
              <sphereGeometry args={[isM || isN ? 0.085 : 0.042, 12, 12]} />
              <meshStandardMaterial
                color={isM ? '#83C167' : isN ? '#FC6255' : helixColor}
                emissive={isM ? '#83C167' : isN ? '#FC6255' : helixColor}
                emissiveIntensity={isM || isN ? 0.9 : 0.35}
              />
            </mesh>
            <Line
              points={[[s.x, yCenter, 0], s.tip]}
              color={helixColor}
              lineWidth={1.1}
              transparent
              opacity={0.28}
            />
            <mesh position={s.tip}>
              <sphereGeometry args={[0.036, 10, 10]} />
              <meshStandardMaterial
                color={helixColor}
                emissive={helixColor}
                emissiveIntensity={0.45}
                transparent
                opacity={0.7}
              />
            </mesh>
          </group>
        );
      })}

      {/* Translucent Phase Disks at m (Emerald) & n (Coral) */}
      <PhaseDisk3D x={xM} yCenter={yCenter} color="#83C167" />
      <PhaseDisk3D x={xN} yCenter={yCenter} color="#FC6255" />

      {/* Active Query Vector R_m q (Emerald) */}
      <VectorArrow3D
        origin={[xM, yCenter, 0]}
        dirYZ={qRot}
        color="#83C167"
        length={HELIX_RADIUS * 1.04}
        radius={0.046}
      />

      {/* Active Key Vector R_n k (Coral) */}
      <VectorArrow3D
        origin={[xN, yCenter, 0]}
        dirYZ={kRot}
        color="#FC6255"
        length={HELIX_RADIUS * 1.04}
        radius={0.046}
      />

      {/* Projected ghost of R_n k onto m's plane + angle arc showing invariant angle */}
      {showRelativeBridge && (
        <group>
          <VectorArrow3D
            origin={[xM, yCenter, 0]}
            dirYZ={kRot}
            color="#FC6255"
            length={HELIX_RADIUS * 0.88}
            radius={0.024}
            opacity={0.45}
          />
          {angleArcPoints.length > 1 && (
            <Line points={angleArcPoints} color="#F7D060" lineWidth={3.2} />
          )}
          {/* Relative distance bridge along spine */}
          <Line
            points={[
              [xM, yCenter, 0],
              [xN, yCenter, 0],
            ]}
            color="#F7D060"
            lineWidth={3.4}
          />
        </group>
      )}
    </group>
  );
};

interface AnimatedRopeRigProps {
  posM: number;
  posN: number;
  thetaFast: number;
  thetaSlow: number;
  showRelativeBridge: boolean;
}

const AnimatedRopeRig: React.FC<AnimatedRopeRigProps> = ({
  posM,
  posN,
  thetaFast,
  thetaSlow,
  showRelativeBridge,
}) => {
  const smoothRef = useRef({
    m: posM,
    n: posN,
    tf: thetaFast,
    ts: thetaSlow,
  });
  const [rendered, setRendered] = React.useState({
    m: posM,
    n: posN,
    tf: thetaFast,
    ts: thetaSlow,
  });

  useFrame((_, delta) => {
    const alpha = 1 - Math.exp(-9 * Math.min(delta, 0.05));
    const cur = smoothRef.current;
    const dm = posM - cur.m;
    const dn = posN - cur.n;
    const dtf = thetaFast - cur.tf;
    const dts = thetaSlow - cur.ts;
    if (
      Math.abs(dm) > 1e-3 ||
      Math.abs(dn) > 1e-3 ||
      Math.abs(dtf) > 1e-4 ||
      Math.abs(dts) > 1e-4
    ) {
      cur.m += dm * alpha;
      cur.n += dn * alpha;
      cur.tf += dtf * alpha;
      cur.ts += dts * alpha;
      setRendered({ m: cur.m, n: cur.n, tf: cur.tf, ts: cur.ts });
    } else if (cur.m !== posM || cur.n !== posN || cur.tf !== thetaFast || cur.ts !== thetaSlow) {
      cur.m = posM;
      cur.n = posN;
      cur.tf = thetaFast;
      cur.ts = thetaSlow;
      setRendered({ m: posM, n: posN, tf: thetaFast, ts: thetaSlow });
    }
  });

  const xM = posToX(rendered.m);
  const xN = posToX(rendered.n);
  const midX = (xM + xN) * 0.5;
  const relDist = posM - posN;

  // Integer position labels along the middle corridor
  const posTicks = useMemo(() => [0, 3, 6, 9, 12], []);

  return (
    <group>
      {/* Fast Frequency Helix (Cyan) */}
      <HelixTrack3D
        yCenter={FAST_Y}
        theta={rendered.tf}
        helixColor="#58C4DD"
        titleLabel={`高频秒针 θ₁=${thetaFast.toFixed(2)}`}
        posM={rendered.m}
        posN={rendered.n}
        qBase={Q_FAST_BASE}
        kBase={K_FAST_BASE}
        showRelativeBridge={showRelativeBridge}
      />

      {/* Slow Frequency Helix (Gold) */}
      <HelixTrack3D
        yCenter={SLOW_Y}
        theta={rendered.ts}
        helixColor="#F7D060"
        titleLabel={`低频时针 θ₂=${thetaSlow.toFixed(2)}`}
        posM={rendered.m}
        posN={rendered.n}
        qBase={Q_SLOW_BASE}
        kBase={K_SLOW_BASE}
        showRelativeBridge={showRelativeBridge}
      />

      {/* Vertical connector linking the same token position m across both subspaces */}
      <Line
        points={[
          [xM, SLOW_Y - 0.1, 0],
          [xM, FAST_Y + 0.1, 0],
        ]}
        color="#83C167"
        lineWidth={1.6}
        dashed
        dashSize={0.14}
        gapSize={0.1}
      />
      <Line
        points={[
          [xN, SLOW_Y - 0.1, 0],
          [xN, FAST_Y + 0.1, 0],
        ]}
        color="#FC6255"
        lineWidth={1.6}
        dashed
        dashSize={0.14}
        gapSize={0.1}
      />

      {/* SpriteLabel3D badges for Query m, Key n, and Relative Distance */}
      <SpriteLabel3D
        text={`Query R_m q (m=${posM})`}
        position={[xM, FAST_Y + HELIX_RADIUS + 0.42, 0]}
        color="#83C167"
        scale={0.36}
      />
      <SpriteLabel3D
        text={`Key R_n k (n=${posN})`}
        position={[xN, SLOW_Y - HELIX_RADIUS - 0.42, 0]}
        color="#FC6255"
        scale={0.36}
      />

      {showRelativeBridge && (
        <SpriteLabel3D
          text={`相对距离 m - n = ${relDist >= 0 ? `+${relDist}` : relDist}`}
          position={[midX, 0, 0.25]}
          color="#F7D060"
          scale={0.38}
        />
      )}

      {/* Position axis tick numbers along y = 0 */}
      {posTicks.map((t) => (
        <SpriteLabel3D
          key={t}
          text={`pos ${t}`}
          position={[posToX(t), 0, -0.55]}
          color="#94A3B8"
          scale={0.26}
          pill={false}
        />
      ))}
    </group>
  );
};

interface PhaseClockMiniProps {
  title: string;
  color: string;
  qVec: Vec2;
  kVec: Vec2;
  dotVal: number;
}

const PhaseClockMini: React.FC<PhaseClockMiniProps> = ({
  title,
  color,
  qVec,
  kVec,
  dotVal,
}) => {
  const cx = 34;
  const cy = 34;
  const r = 24;
  const qx = cx + qVec[0] * r;
  const qy = cy - qVec[1] * r;
  const kx = cx + kVec[0] * r;
  const ky = cy - kVec[1] * r;

  return (
    <div className="flex items-center gap-2">
      <svg width={68} height={68} className="shrink-0">
        <circle cx={cx} cy={cy} r={r} fill="rgba(15,23,42,0.7)" stroke={`${color}66`} strokeWidth={1.5} />
        <line x1={cx - r} y1={cy} x2={cx + r} y2={cy} stroke="rgba(148,163,184,0.22)" strokeWidth={1} />
        <line x1={cx} y1={cy - r} x2={cx} y2={cy + r} stroke="rgba(148,163,184,0.22)" strokeWidth={1} />
        {/* Key vector */}
        <line x1={cx} y1={cy} x2={kx} y2={ky} stroke="#FC6255" strokeWidth={2.4} strokeLinecap="round" />
        <circle cx={kx} cy={ky} r={3} fill="#FC6255" />
        {/* Query vector */}
        <line x1={cx} y1={cy} x2={qx} y2={qy} stroke="#83C167" strokeWidth={2.4} strokeLinecap="round" />
        <circle cx={qx} cy={qy} r={3} fill="#83C167" />
        <circle cx={cx} cy={cy} r={2} fill="#E2E8F0" />
      </svg>
      <div className="text-[11px] leading-tight">
        <div className="font-semibold" style={{ color }}>
          {title}
        </div>
        <div className="font-mono text-slate-300 mt-0.5">
          点积: <span className="text-white font-bold">{dotVal.toFixed(3)}</span>
        </div>
      </div>
    </div>
  );
};

export const RopeScene3D: React.FC<RopeScene3DProps> = ({
  posM,
  posN,
  thetaFast,
  thetaSlow,
  showRelativeBridge,
  shiftPulseKey,
  cameraPreset = { position: [0.4, 2.3, 10.6], target: [0, 0, 0] },
  presetKey,
}) => {
  const qFast = ropeRotate2D(Q_FAST_BASE, posM, thetaFast);
  const kFast = ropeRotate2D(K_FAST_BASE, posN, thetaFast);
  const qSlow = ropeRotate2D(Q_SLOW_BASE, posM, thetaSlow);
  const kSlow = ropeRotate2D(K_SLOW_BASE, posN, thetaSlow);

  const dotFast = dotProduct(qFast, kFast);
  const dotSlow = dotProduct(qSlow, kSlow);
  const totalDot = dotFast + dotSlow;
  const relDist = posM - posN;

  return (
    <div className="relative w-full h-full">
      <Stage3D
        cameraPreset={cameraPreset}
        presetKey={presetKey}
        showFloorGrid={false}
      >
        <AnimatedRopeRig
          posM={posM}
          posN={posN}
          thetaFast={thetaFast}
          thetaSlow={thetaSlow}
          showRelativeBridge={showRelativeBridge}
        />
      </Stage3D>

      {/* On-screen 2D Phase HUD Card proving <R_m q, R_n k> depends ONLY on (m - n) */}
      <div className="pointer-events-none absolute bottom-14 right-3 z-10 w-[260px] rounded-2xl border border-slate-700/75 bg-[#0B0E14]/88 p-3 shadow-2xl backdrop-blur-md">
        <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-800">
          <span className="text-[11px] font-bold text-[#F7D060] tracking-wide">
            RoPE 旋转相位 &amp; 点积监测
          </span>
          <span
            key={shiftPulseKey}
            className="rounded-full bg-[#83C167]/20 border border-[#83C167]/50 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#83C167]"
          >
            Δ = {relDist >= 0 ? `+${relDist}` : relDist}
          </span>
        </div>

        <div className="space-y-1.5">
          <PhaseClockMini
            title={`高频通道 (θ₁=${thetaFast.toFixed(2)})`}
            color="#58C4DD"
            qVec={qFast}
            kVec={kFast}
            dotVal={dotFast}
          />
          <PhaseClockMini
            title={`低频通道 (θ₂=${thetaSlow.toFixed(2)})`}
            color="#F7D060"
            qVec={qSlow}
            kVec={kSlow}
            dotVal={dotSlow}
          />
        </div>

        <div className="mt-2 pt-2 border-t border-slate-800 flex items-center justify-between text-xs font-mono">
          <span className="text-slate-400">⟨R_m q, R_n k⟩</span>
          <span className="font-bold text-white bg-slate-800/90 border border-[#F7D060]/40 rounded-md px-2 py-0.5">
            {totalDot.toFixed(4)}
          </span>
        </div>
        <div className="mt-1.5 text-[10px] text-slate-400 flex items-center justify-between">
          <span>
            <span className="text-[#83C167] font-semibold">● q (m={posM})</span>
            {' · '}
            <span className="text-[#FC6255] font-semibold">● k (n={posN})</span>
          </span>
          <span className="text-[#5CD0B3] font-semibold">平移绝对不变!</span>
        </div>
      </div>
    </div>
  );
};
