import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { clamp } from '@/engine/math/core';
import { SpriteLabel3D } from '@/engine/stage3d/Stage3D';
import { elevationToRgb, SURFACE_PRESETS, type SurfacePresetId } from './mathModels';

export type GradientFlowMode = 'ascent' | 'descent';

export interface GradientSurface3DProps {
  preset: SurfacePresetId;
  x0: number;
  y0: number;
  showTangentPlane: boolean;
  showSliceCurves: boolean;
  showGradientArrow: boolean;
  showParticles: boolean;
  flowMode: GradientFlowMode;
  onSelectPoint?: (x: number, y: number) => void;
}

/**
 * Right-handed math-to-Three.js coordinate mapping:
 * Math (x, y, z) -> Three.js (x, z, -y)
 * Verify: e_x × e_y = (1,0,0) × (0,0,-1) = (0,1,0) = e_z (vertical up).
 */
function mathToThree(x: number, y: number, z: number): [number, number, number] {
  return [x, z, -y];
}

// ============================================================================
// Reusable 3D Arrow Mesh (shaft + cone tip)
// ============================================================================
const Arrow3D: React.FC<{
  from: [number, number, number];
  to: [number, number, number];
  color: string;
  radius?: number;
  headLength?: number;
  headRadius?: number;
  opacity?: number;
}> = ({
  from,
  to,
  color,
  radius = 0.032,
  headLength = 0.24,
  headRadius = 0.095,
  opacity = 1,
}) => {
  const { shaftPos, shaftLen, conePos, quaternion, valid } = useMemo(() => {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const dir = end.clone().sub(start);
    const totalLen = dir.length();
    if (totalLen < 0.05) {
      return {
        shaftPos: from,
        shaftLen: 0,
        conePos: to,
        quaternion: new THREE.Quaternion(),
        valid: false,
      };
    }
    const unit = dir.clone().normalize();
    const clampedHead = Math.min(headLength, totalLen * 0.48);
    const bodyLen = Math.max(0.01, totalLen - clampedHead);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), unit);

    const midShaft = start.clone().addScaledVector(unit, bodyLen * 0.5);
    const midCone = start.clone().addScaledVector(unit, bodyLen + clampedHead * 0.5);

    return {
      shaftPos: [midShaft.x, midShaft.y, midShaft.z] as [number, number, number],
      shaftLen: bodyLen,
      conePos: [midCone.x, midCone.y, midCone.z] as [number, number, number],
      quaternion: quat,
      valid: true,
    };
  }, [from, to, headLength]);

  if (!valid) return null;

  return (
    <group>
      <mesh position={shaftPos} quaternion={quaternion}>
        <cylinderGeometry args={[radius, radius, shaftLen, 12]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.45}
          transparent={opacity < 1}
          opacity={opacity}
        />
      </mesh>
      <mesh position={conePos} quaternion={quaternion}>
        <coneGeometry args={[headRadius, headLength, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.5}
          transparent={opacity < 1}
          opacity={opacity}
        />
      </mesh>
    </group>
  );
};

// ============================================================================
// Right-Handed Math Axes (x = Green +X, y = Coral -Z, z = Gold +Y)
// ============================================================================
const CalculusAxes3D: React.FC<{ domain: number; floorY: number }> = ({ domain, floorY }) => {
  const len = domain + 0.55;
  const zTop = 2.45;
  return (
    <group>
      {/* Math +x axis (Three.js +X) at floorY */}
      <Line
        points={[[-len, floorY, 0], [len, floorY, 0]]}
        color="#83C167"
        lineWidth={1.6}
        transparent
        opacity={0.78}
      />
      <mesh position={[len, floorY, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <coneGeometry args={[0.08, 0.22, 14]} />
        <meshStandardMaterial color="#83C167" emissive="#83C167" emissiveIntensity={0.4} />
      </mesh>
      <SpriteLabel3D text="x" position={[len + 0.28, floorY + 0.08, 0]} color="#83C167" scale={0.36} pill={false} />

      {/* Math +y axis (Three.js -Z) at floorY */}
      <Line
        points={[[0, floorY, len], [0, floorY, -len]]}
        color="#FC6255"
        lineWidth={1.6}
        transparent
        opacity={0.78}
      />
      <mesh position={[0, floorY, -len]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.08, 0.22, 14]} />
        <meshStandardMaterial color="#FC6255" emissive="#FC6255" emissiveIntensity={0.4} />
      </mesh>
      <SpriteLabel3D text="y" position={[0, floorY + 0.08, -len - 0.28]} color="#FC6255" scale={0.36} pill={false} />

      {/* Math +z = f(x,y) vertical axis (Three.js +Y) */}
      <Line
        points={[[0, floorY, 0], [0, zTop, 0]]}
        color="#F7D060"
        lineWidth={1.6}
        transparent
        opacity={0.72}
      />
      <mesh position={[0, zTop, 0]}>
        <coneGeometry args={[0.08, 0.22, 14]} />
        <meshStandardMaterial color="#F7D060" emissive="#F7D060" emissiveIntensity={0.4} />
      </mesh>
      <SpriteLabel3D text="z = f(x,y)" position={[0, zTop + 0.3, 0]} color="#F7D060" scale={0.38} pill={false} />
    </group>
  );
};

// ============================================================================
// Animated Gradient Ascent / Descent Glowing Trail Particles
// ============================================================================
interface ParticleState {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  anchoredToPoint: boolean;
  anchorOffsetAngle: number;
  trail: Array<[number, number, number]>;
}

const PARTICLE_COUNT = 22;
const TRAIL_LENGTH = 18;

const GradientParticles: React.FC<{
  preset: SurfacePresetId;
  x0: number;
  y0: number;
  flowMode: GradientFlowMode;
  visible: boolean;
}> = ({ preset, x0, y0, flowMode, visible }) => {
  const spec = SURFACE_PRESETS[preset];
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const trailGeoRef = useRef<THREE.BufferGeometry>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  // Pre-allocated buffers for zero-GC trail rendering
  const { trailPositions, trailColors } = useMemo(() => {
    const segCount = PARTICLE_COUNT * (TRAIL_LENGTH - 1);
    return {
      trailPositions: new Float32Array(segCount * 2 * 3),
      trailColors: new Float32Array(segCount * 2 * 3),
    };
  }, []);

  const particlesRef = useRef<ParticleState[]>([]);

  const respawnParticle = (p: ParticleState, index: number, curX0: number, curY0: number) => {
    const bound = spec.domain * 0.86;
    if (p.anchoredToPoint) {
      const r = 0.08 + (index % 3) * 0.07;
      p.x = clamp(curX0 + Math.cos(p.anchorOffsetAngle) * r, -bound, bound);
      p.y = clamp(curY0 + Math.sin(p.anchorOffsetAngle) * r, -bound, bound);
    } else {
      // Pseudo-random seeded well across terrain
      p.x = (Math.random() * 2 - 1) * bound;
      p.y = (Math.random() * 2 - 1) * bound;
    }
    p.age = 0;
    p.maxAge = 3.2 + Math.random() * 2.4;
    const z = spec.fn(p.x, p.y) + 0.045;
    const startPt = mathToThree(p.x, p.y, z);
    p.trail = Array.from({ length: TRAIL_LENGTH }, () => [...startPt] as [number, number, number]);
  };

  // Initialize / re-seed when preset or flowMode switches
  useEffect(() => {
    const list: ParticleState[] = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const anchored = i < 4;
      const p: ParticleState = {
        x: 0,
        y: 0,
        age: Math.random() * 2.5,
        maxAge: 4,
        anchoredToPoint: anchored,
        anchorOffsetAngle: (i / 4) * Math.PI * 2,
        trail: [],
      };
      respawnParticle(p, i, x0, y0);
      p.age = Math.random() * p.maxAge * 0.7;
      list.push(p);
    }
    particlesRef.current = list;
  }, [preset, flowMode]);

  const x0Ref = useRef(x0);
  const y0Ref = useRef(y0);
  const lastEmitRef = useRef({ x: x0, y: y0 });
  x0Ref.current = x0;
  y0Ref.current = y0;

  // Immediately emit fresh anchored particles from (x0, y0) when user moves point significantly
  useEffect(() => {
    const dist = Math.hypot(x0 - lastEmitRef.current.x, y0 - lastEmitRef.current.y);
    if (dist > 0.25 && particlesRef.current.length >= 2) {
      lastEmitRef.current = { x: x0, y: y0 };
      respawnParticle(particlesRef.current[0], 0, x0, y0);
      respawnParticle(particlesRef.current[1], 1, x0, y0);
    }
  }, [x0, y0]);

  useFrame((_, rawDelta) => {
    if (!visible) return;
    const dt = Math.min(0.04, rawDelta);
    const sign = flowMode === 'ascent' ? 1 : -1;
    const bound = spec.domain * 0.94;
    const particles = particlesRef.current;
    const mesh = meshRef.current;
    const trailGeo = trailGeoRef.current;
    if (!mesh || !trailGeo || particles.length === 0) return;

    // Color theme: ascent = luminous cyan -> gold; descent = coral -> violet
    const headCol = flowMode === 'ascent' ? [0.35, 0.92, 0.98] : [0.99, 0.45, 0.38];
    const tailCol = flowMode === 'ascent' ? [0.12, 0.25, 0.38] : [0.34, 0.14, 0.36];

    let ptr = 0;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.age += dt;
      const [gx, gy] = spec.grad(p.x, p.y);
      const gradMag = Math.hypot(gx, gy);

      // Step smoothly along ±∇f with speed normalization so even gentle hills flow cleanly
      const speedScale = gradMag > 1e-4 ? Math.min(1.5, 0.55 + gradMag * 0.75) / Math.max(0.35, gradMag) : 0;
      p.x += sign * gx * speedScale * dt;
      p.y += sign * gy * speedScale * dt;

      const outOfBounds = Math.abs(p.x) > bound || Math.abs(p.y) > bound;
      const stalled = gradMag < 0.035 && p.age > 0.7;

      if (outOfBounds || stalled || p.age > p.maxAge) {
        respawnParticle(p, i, x0Ref.current, y0Ref.current);
      } else {
        const z = spec.fn(p.x, p.y) + 0.048;
        const head = mathToThree(p.x, p.y, z);
        p.trail.pop();
        p.trail.unshift(head);
      }

      // Update head sphere transform
      const head = p.trail[0];
      const lifeFade = Math.sin(clamp(p.age / p.maxAge, 0, 1) * Math.PI);
      const sphereScale = (p.anchoredToPoint ? 1.25 : 0.95) * (0.45 + 0.55 * lifeFade);
      dummy.position.set(head[0], head[1], head[2]);
      dummy.scale.setScalar(sphereScale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // Update trail line segments
      for (let s = 0; s < TRAIL_LENGTH - 1; s++) {
        const a = p.trail[s];
        const b = p.trail[s + 1];
        const tA = 1 - s / (TRAIL_LENGTH - 1);
        const tB = 1 - (s + 1) / (TRAIL_LENGTH - 1);
        const fadeA = tA * tA * (0.35 + 0.65 * lifeFade);
        const fadeB = tB * tB * (0.35 + 0.65 * lifeFade);

        trailPositions[ptr] = a[0];
        trailPositions[ptr + 1] = a[1];
        trailPositions[ptr + 2] = a[2];
        trailColors[ptr] = tailCol[0] + (headCol[0] - tailCol[0]) * fadeA;
        trailColors[ptr + 1] = tailCol[1] + (headCol[1] - tailCol[1]) * fadeA;
        trailColors[ptr + 2] = tailCol[2] + (headCol[2] - tailCol[2]) * fadeA;
        ptr += 3;

        trailPositions[ptr] = b[0];
        trailPositions[ptr + 1] = b[1];
        trailPositions[ptr + 2] = b[2];
        trailColors[ptr] = tailCol[0] + (headCol[0] - tailCol[0]) * fadeB;
        trailColors[ptr + 1] = tailCol[1] + (headCol[1] - tailCol[1]) * fadeB;
        trailColors[ptr + 2] = tailCol[2] + (headCol[2] - tailCol[2]) * fadeB;
        ptr += 3;
      }
    }

    mesh.instanceMatrix.needsUpdate = true;
    const posAttr = trailGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = trailGeo.getAttribute('color') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  });

  if (!visible) return null;

  return (
    <group>
      <instancedMesh ref={meshRef} args={[undefined, undefined, PARTICLE_COUNT]}>
        <sphereGeometry args={[0.068, 12, 12]} />
        <meshStandardMaterial
          color={flowMode === 'ascent' ? '#58C4DD' : '#FC6255'}
          emissive={flowMode === 'ascent' ? '#58C4DD' : '#FC6255'}
          emissiveIntensity={1.1}
          roughness={0.2}
        />
      </instancedMesh>

      <lineSegments>
        <bufferGeometry ref={trailGeoRef}>
          <bufferAttribute attach="attributes-position" args={[trailPositions, 3]} />
          <bufferAttribute attach="attributes-color" args={[trailColors, 3]} />
        </bufferGeometry>
        <lineBasicMaterial vertexColors transparent opacity={0.82} />
      </lineSegments>
    </group>
  );
};

// ============================================================================
// Main 3D Surface + Partial Derivatives + Tangent Plane + Gradient Scene
// ============================================================================
export const GradientSurface3D: React.FC<GradientSurface3DProps> = ({
  preset,
  x0,
  y0,
  showTangentPlane,
  showSliceCurves,
  showGradientArrow,
  showParticles,
  flowMode,
  onSelectPoint,
}) => {
  const spec = SURFACE_PRESETS[preset];
  const floorY = Math.min(-1.65, spec.zMin - 0.35);

  // 1. Build parametric heightfield BufferGeometry with smooth vertex colors
  const surfaceGeometry = useMemo(() => {
    const segs = 76;
    const size = spec.domain * 2;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    const zRange = Math.max(0.1, spec.zMax - spec.zMin);

    for (let i = 0; i < posAttr.count; i++) {
      // PlaneGeometry starts in XY plane; interpret plane X as math x, plane Y as math y
      const mx = posAttr.getX(i);
      const my = posAttr.getY(i);
      const mz = spec.fn(mx, my);
      // Map math (mx, my, mz) -> Three.js (mx, mz, -my)
      posAttr.setXYZ(i, mx, mz, -my);

      const t = (mz - spec.zMin) / zRange;
      const [r, g, b] = elevationToRgb(t);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, [spec]);

  useEffect(() => {
    return () => {
      surfaceGeometry.dispose();
    };
  }, [surfaceGeometry]);

  // 2. Subtle contour/wireframe grid lines hugging the surface for depth perception
  const surfaceGridLines = useMemo(() => {
    const lines: Array<Array<[number, number, number]>> = [];
    const d = spec.domain;
    const count = 9;
    const samples = 44;

    for (let k = 0; k <= count; k++) {
      const fixed = -d + (2 * d * k) / count;
      const rowX: Array<[number, number, number]> = [];
      const rowY: Array<[number, number, number]> = [];
      for (let s = 0; s <= samples; s++) {
        const v = -d + (2 * d * s) / samples;
        rowX.push(mathToThree(v, fixed, spec.fn(v, fixed) + 0.01));
        rowY.push(mathToThree(fixed, v, spec.fn(fixed, v) + 0.01));
      }
      lines.push(rowX, rowY);
    }
    return lines;
  }, [spec]);

  // 3. Evaluate point, partial derivatives, slice curves, tangent plane, and gradient
  const z0 = spec.fn(x0, y0);
  const [fx, fy] = spec.grad(x0, y0);
  const gradNorm = Math.hypot(fx, fy);
  const point3D = mathToThree(x0, y0, z0);
  const floorPoint3D = mathToThree(x0, y0, floorY);

  // Cross-section curves z = f(x, y0) (Green) and z = f(x0, y) (Coral)
  const { sliceXPoints, sliceYPoints } = useMemo(() => {
    const d = spec.domain;
    const n = 72;
    const sx: Array<[number, number, number]> = [];
    const sy: Array<[number, number, number]> = [];
    for (let i = 0; i <= n; i++) {
      const t = -d + (2 * d * i) / n;
      sx.push(mathToThree(t, y0, spec.fn(t, y0) + 0.018));
      sy.push(mathToThree(x0, t, spec.fn(x0, t) + 0.018));
    }
    return { sliceXPoints: sx, sliceYPoints: sy };
  }, [spec, x0, y0]);

  // Partial derivative tangent lines
  const tangentSpan = 1.15;
  const txStart = mathToThree(x0 - tangentSpan, y0, z0 - fx * tangentSpan);
  const txEnd = mathToThree(x0 + tangentSpan, y0, z0 + fx * tangentSpan);
  const tyStart = mathToThree(x0, y0 - tangentSpan, z0 - fy * tangentSpan);
  const tyEnd = mathToThree(x0, y0 + tangentSpan, z0 + fy * tangentSpan);

  // Tangent Plane geometry (patch u, v in [-0.95, 0.95])
  const tangentPlaneData = useMemo(() => {
    const r = 0.95;
    const c1 = mathToThree(x0 - r, y0 - r, z0 + fx * -r + fy * -r + 0.012);
    const c2 = mathToThree(x0 + r, y0 - r, z0 + fx * r + fy * -r + 0.012);
    const c3 = mathToThree(x0 + r, y0 + r, z0 + fx * r + fy * r + 0.012);
    const c4 = mathToThree(x0 - r, y0 + r, z0 + fx * -r + fy * r + 0.012);

    const positions = new Float32Array([
      ...c1, ...c2, ...c3,
      ...c1, ...c3, ...c4,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    return { geo, border: [c1, c2, c3, c4, c1] as Array<[number, number, number]> };
  }, [x0, y0, z0, fx, fy]);

  useEffect(() => {
    return () => {
      tangentPlaneData.geo.dispose();
    };
  }, [tangentPlaneData]);

  // Gradient vectors (floor 2D projection & surface steepest-ascent 3D tangent)
  const gradScale = gradNorm > 1e-4 ? clamp(gradNorm * 0.95, 0.45, 1.85) / gradNorm : 0;
  const gdx = fx * gradScale;
  const gdy = fy * gradScale;
  const floorGradStart = mathToThree(x0, y0, floorY + 0.03);
  const floorGradEnd = mathToThree(x0 + gdx, y0 + gdy, floorY + 0.03);

  const surfGradDirLen = Math.hypot(fx, fy, fx * fx + fy * fy);
  const surfScale = surfGradDirLen > 1e-4 ? clamp(gradNorm * 0.9, 0.55, 1.55) / surfGradDirLen : 0;
  const surfGradStart = mathToThree(x0, y0, z0 + 0.035);
  const surfGradEnd = mathToThree(
    x0 + fx * surfScale,
    y0 + fy * surfScale,
    z0 + 0.035 + (fx * fx + fy * fy) * surfScale,
  );

  // Clicking directly on the surface moves (x0, y0)
  const handleSurfaceClick = (e: ThreeEvent<MouseEvent>) => {
    if (!onSelectPoint) return;
    // Ignore drag-releases from OrbitControls by checking pointer movement delta
    if (e.delta > 5) return;
    e.stopPropagation();
    const clickX = clamp(Number(e.point.x.toFixed(2)), -spec.domain * 0.85, spec.domain * 0.85);
    const clickY = clamp(Number((-e.point.z).toFixed(2)), -spec.domain * 0.85, spec.domain * 0.85);
    onSelectPoint(clickX, clickY);
  };

  return (
    <group>
      {/* Math Axes & Reference Floor Plane */}
      <CalculusAxes3D domain={spec.domain} floorY={floorY} />

      {/* Subtle translucent domain floor grid */}
      <gridHelper
        args={[spec.domain * 2, 12, '#334155', '#1e293b']}
        position={[0, floorY, 0]}
      />

      {/* Main Parametric Elevation Heatmap Surface */}
      <mesh geometry={surfaceGeometry} onClick={handleSurfaceClick}>
        <meshStandardMaterial
          vertexColors
          roughness={0.38}
          metalness={0.12}
          side={THREE.DoubleSide}
          transparent
          opacity={0.92}
        />
      </mesh>

      {/* Surface Contour / Parameter Grid Hints */}
      {surfaceGridLines.map((pts, idx) => (
        <Line
          key={idx}
          points={pts}
          color="#cbd5e1"
          lineWidth={0.7}
          transparent
          opacity={0.17}
        />
      ))}

      {/* Highlighted Cross-Section Curves passing through (x0, y0) */}
      {showSliceCurves && (
        <>
          <Line points={sliceXPoints} color="#83C167" lineWidth={2.0} transparent opacity={0.68} />
          <Line points={sliceYPoints} color="#FC6255" lineWidth={2.0} transparent opacity={0.68} />
        </>
      )}

      {/* Partial Derivative ∂f/∂x Tangent Line (Green) */}
      <Line points={[txStart, txEnd]} color="#83C167" lineWidth={3.2} />
      <Arrow3D
        from={point3D}
        to={txEnd}
        color="#83C167"
        radius={0.024}
        headLength={0.2}
        headRadius={0.075}
      />
      <SpriteLabel3D
        text={`∂f/∂x = ${fx.toFixed(2)}`}
        position={[txEnd[0] + 0.14, txEnd[1] + 0.22, txEnd[2]]}
        color="#83C167"
        scale={0.36}
      />

      {/* Partial Derivative ∂f/∂y Tangent Line (Coral Red) */}
      <Line points={[tyStart, tyEnd]} color="#FC6255" lineWidth={3.2} />
      <Arrow3D
        from={point3D}
        to={tyEnd}
        color="#FC6255"
        radius={0.024}
        headLength={0.2}
        headRadius={0.075}
      />
      <SpriteLabel3D
        text={`∂f/∂y = ${fy.toFixed(2)}`}
        position={[tyEnd[0], tyEnd[1] + 0.22, tyEnd[2] - 0.14]}
        color="#FC6255"
        scale={0.36}
      />

      {/* Translucent Glowing Gold Tangent Plane Patch */}
      {showTangentPlane && (
        <group>
          <mesh geometry={tangentPlaneData.geo}>
            <meshStandardMaterial
              color="#F7D060"
              emissive="#F7D060"
              emissiveIntensity={0.28}
              transparent
              opacity={0.34}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <Line
            points={tangentPlaneData.border}
            color="#F7D060"
            lineWidth={2.2}
            transparent
            opacity={0.92}
          />
        </group>
      )}

      {/* Cyan Gradient Arrows: Floor Projection ∇f & Surface Steepest Ascent */}
      {showGradientArrow && gradNorm > 0.03 && (
        <group>
          {/* Floor 2D projection arrow */}
          <Arrow3D
            from={floorGradStart}
            to={floorGradEnd}
            color="#58C4DD"
            radius={0.032}
            headLength={0.24}
            headRadius={0.095}
          />
          <SpriteLabel3D
            text="∇f (最速爬坡)"
            position={[floorGradEnd[0], floorGradEnd[1] + 0.28, floorGradEnd[2]]}
            color="#58C4DD"
            scale={0.38}
          />

          {/* Surface 3D steepest-ascent tangent arrow */}
          <Arrow3D
            from={surfGradStart}
            to={surfGradEnd}
            color="#58C4DD"
            radius={0.034}
            headLength={0.24}
            headRadius={0.095}
          />
        </group>
      )}

      {/* Glowing Point Marker at (x0, y0, z0) + Vertical Projection Line */}
      <mesh position={point3D}>
        <sphereGeometry args={[0.115, 22, 22]} />
        <meshStandardMaterial
          color="#F7D060"
          emissive="#F7D060"
          emissiveIntensity={0.85}
          roughness={0.2}
        />
      </mesh>
      <Line
        points={[point3D, floorPoint3D]}
        color="#F7D060"
        lineWidth={1.4}
        dashed
        dashSize={0.12}
        gapSize={0.08}
        transparent
        opacity={0.75}
      />
      {/* Floor shadow ring at (x0, y0) */}
      <mesh position={[floorPoint3D[0], floorPoint3D[1] + 0.015, floorPoint3D[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.09, 0.15, 24]} />
        <meshBasicMaterial color="#F7D060" transparent opacity={0.85} side={THREE.DoubleSide} />
      </mesh>

      {/* Real-time Gradient Ascent / Descent Glowing Trail Particles */}
      <GradientParticles
        preset={preset}
        x0={x0}
        y0={y0}
        flowMode={flowMode}
        visible={showParticles}
      />
    </group>
  );
};
