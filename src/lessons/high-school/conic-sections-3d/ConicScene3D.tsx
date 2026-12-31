import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { CameraPreset } from '@/engine/stage3d/Stage3D';
import { MathAxes3D, SpriteLabel3D, Stage3D } from '@/engine/stage3d/Stage3D';
import {
  CONE_ALPHA_DEG,
  CONE_HALF_HEIGHT,
  classifyFromTheta,
  computeConePlaneIntersection,
} from './conicMath';

interface ConicScene3DProps {
  /** Smoothly animated plane tilt angle in degrees [0, 82]. */
  thetaDeg: number;
  /** Smoothly animated plane vertical offset h in [-2.2, 2.2]. */
  heightOffset: number;
  /** Camera preset for the current beat. */
  cameraPreset: CameraPreset;
  /** Key that triggers camera glide when changed. */
  presetKey: string | number;
  /** Highlight a cone generatrix parallel to the slicing plane near theta = 45 deg. */
  highlightGeneratrix?: boolean;
  /** Show the slicing plane & glowing intersection curve (hidden briefly only if desired). */
  showSlicingPlane?: boolean;
}

const GENERATRIX_COUNT = 16;
const RING_LEVELS = [-3.2, -2.2, -1.1, 1.1, 2.2, 3.2];

const DoubleConeMesh: React.FC<{ highlightGeneratrix: boolean; isParabolaZone: boolean }> = ({
  highlightGeneratrix,
  isParabolaZone,
}) => {
  const H = CONE_HALF_HEIGHT;
  const R = H; // tan(45 deg) = 1

  const generatrices = useMemo(() => {
    const lines: Array<[[number, number, number], [number, number, number]]> = [];
    for (let i = 0; i < GENERATRIX_COUNT; i++) {
      const a = (2 * Math.PI * i) / GENERATRIX_COUNT;
      const dx = Math.cos(a) * R;
      const dz = Math.sin(a) * R;
      lines.push([
        [-dx, -H, -dz],
        [dx, H, dz],
      ]);
    }
    return lines;
  }, [H, R]);

  const rings = useMemo(() => {
    return RING_LEVELS.map((y) => {
      const r = Math.abs(y);
      const pts: Array<[number, number, number]> = [];
      const segs = 72;
      for (let i = 0; i <= segs; i++) {
        const a = (2 * Math.PI * i) / segs;
        pts.push([r * Math.cos(a), y, r * Math.sin(a)]);
      }
      return { y, isRim: Math.abs(y) >= H - 0.05, pts };
    });
  }, [H]);

  const showParallelGuide = highlightGeneratrix || isParabolaZone;

  return (
    <group>
      {/* Upper Cone: apex at origin (0,0,0), base at y = +H */}
      <mesh position={[0, H / 2, 0]} rotation={[Math.PI, 0, 0]} renderOrder={1}>
        <coneGeometry args={[R, H, 72, 1, true]} />
        <meshPhysicalMaterial
          color="#38BDF8"
          emissive="#0C4A6E"
          emissiveIntensity={0.45}
          transparent
          opacity={0.17}
          roughness={0.22}
          metalness={0.1}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Lower Cone: apex at origin (0,0,0), base at y = -H */}
      <mesh position={[0, -H / 2, 0]} renderOrder={1}>
        <coneGeometry args={[R, H, 72, 1, true]} />
        <meshPhysicalMaterial
          color="#38BDF8"
          emissive="#0C4A6E"
          emissiveIntensity={0.45}
          transparent
          opacity={0.17}
          roughness={0.22}
          metalness={0.1}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Crisp Generatrix Wireframe Lines */}
      {generatrices.map((seg, idx) => (
        <Line
          key={`gen-${idx}`}
          points={seg}
          color="#58C4DD"
          lineWidth={idx % 4 === 0 ? 1.25 : 0.7}
          transparent
          opacity={idx % 4 === 0 ? 0.42 : 0.2}
        />
      ))}

      {/* Highlighted Parallel Generatrix (y = z, x = 0) to prove Parabola parallelism */}
      {showParallelGuide && (
        <group>
          <Line
            points={[
              [0, -H, -H],
              [0, H, H],
            ]}
            color="#83C167"
            lineWidth={3.2}
            transparent
            opacity={0.95}
          />
          <SpriteLabel3D
            text="母线 ∥ 截平面 (α = 45°)"
            position={[0.25, 2.35, 2.35]}
            color="#83C167"
            scale={0.42}
          />
        </group>
      )}

      {/* Latitude Contour Rings */}
      {rings.map((ring) => (
        <Line
          key={`ring-${ring.y}`}
          points={ring.pts}
          color={ring.isRim ? '#58C4DD' : '#38BDF8'}
          lineWidth={ring.isRim ? 1.8 : 0.85}
          transparent
          opacity={ring.isRim ? 0.58 : 0.2}
        />
      ))}

      {/* Glowing Cone Apex */}
      <mesh position={[0, 0, 0]}>
        <sphereGeometry args={[0.085, 20, 20]} />
        <meshStandardMaterial
          color="#F7D060"
          emissive="#F7D060"
          emissiveIntensity={1.1}
        />
      </mesh>
    </group>
  );
};

const SlicingPlaneAndCurve: React.FC<{
  thetaDeg: number;
  heightOffset: number;
  showSlicingPlane: boolean;
}> = ({ thetaDeg, heightOffset, showSlicingPlane }) => {
  const planeGroupRef = useRef<THREE.Group>(null);
  const pulseRef = useRef<THREE.Mesh>(null);

  const thetaRad = (thetaDeg * Math.PI) / 180;
  const info = useMemo(
    () => classifyFromTheta(thetaDeg, heightOffset),
    [thetaDeg, heightOffset],
  );

  const curve3D = useMemo(
    () => computeConePlaneIntersection(thetaDeg, heightOffset, CONE_HALF_HEIGHT),
    [thetaDeg, heightOffset],
  );

  const planeHalfSize = 3.55;
  const planeBorder = useMemo<Array<[number, number, number]>>(
    () => [
      [-planeHalfSize, 0, -planeHalfSize],
      [planeHalfSize, 0, -planeHalfSize],
      [planeHalfSize, 0, planeHalfSize],
      [-planeHalfSize, 0, planeHalfSize],
      [-planeHalfSize, 0, -planeHalfSize],
    ],
    [],
  );

  const planeGridLines = useMemo(() => {
    const lines: Array<[[number, number, number], [number, number, number]]> = [];
    for (let k = -2.4; k <= 2.41; k += 1.2) {
      lines.push([
        [k, 0, -planeHalfSize],
        [k, 0, planeHalfSize],
      ]);
      lines.push([
        [-planeHalfSize, 0, k],
        [planeHalfSize, 0, k],
      ]);
    }
    return lines;
  }, []);

  // Gentle breathing shimmer on apex/highlight markers
  useFrame((state) => {
    if (planeGroupRef.current) {
      planeGroupRef.current.position.y = heightOffset;
      planeGroupRef.current.rotation.x = -thetaRad;
    }
    if (pulseRef.current) {
      const s = 1 + 0.14 * Math.sin(state.clock.elapsedTime * 3.4);
      pulseRef.current.scale.setScalar(s);
    }
  });

  if (!showSlicingPlane) return null;

  // Color accent for the curve: bright gold for ellipse/circle, cyan-gold for parabola, coral-gold for hyperbola
  const curveCoreColor =
    info.kind === 'hyperbola'
      ? '#FF7A6B'
      : info.kind === 'parabola'
        ? '#7CE8FF'
        : info.kind === 'circle'
          ? '#A7F38B'
          : '#FFE066';

  const curveGlowColor = info.color;

  return (
    <group>
      {/* Translucent Glowing Slicing Plane: y = z * tan(theta) + h */}
      <group ref={planeGroupRef} position={[0, heightOffset, 0]} rotation={[-thetaRad, 0, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
          <planeGeometry args={[planeHalfSize * 2, planeHalfSize * 2]} />
          <meshPhysicalMaterial
            color={info.color}
            emissive={info.color}
            emissiveIntensity={0.22}
            transparent
            opacity={0.14}
            roughness={0.18}
            metalness={0.05}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>

        {/* Subtle Plane Grid */}
        {planeGridLines.map((seg, i) => (
          <Line
            key={`pgrid-${i}`}
            points={seg}
            color={info.color}
            lineWidth={0.75}
            transparent
            opacity={0.22}
          />
        ))}

        {/* Crisp Glowing Plane Frame */}
        <Line
          points={planeBorder}
          color={info.color}
          lineWidth={2.0}
          transparent
          opacity={0.78}
        />

        {/* Floating Angle Tag on the Plane Edge */}
        <SpriteLabel3D
          text={`θ = ${thetaDeg.toFixed(1)}° · e = ${info.eccentricity.toFixed(2)}`}
          position={[planeHalfSize - 0.55, 0.28, planeHalfSize - 0.35]}
          color={info.color}
          scale={0.42}
        />
      </group>

      {/* Analytical 3D Intersection Curve — Dual-Layer Neon Glow */}
      {curve3D.branches.map((branch, idx) =>
        branch.length >= 2 ? (
          <group key={`branch-${idx}`}>
            {/* Outer warm bloom stroke */}
            <Line
              points={branch}
              color={curveGlowColor}
              lineWidth={7.5}
              transparent
              opacity={0.34}
              renderOrder={4}
            />
            {/* Inner razor-sharp luminous core */}
            <Line
              points={branch}
              color={curveCoreColor}
              lineWidth={3.4}
              renderOrder={5}
            />
          </group>
        ) : null,
      )}

      {/* Degenerate Apex Point Marker */}
      {curve3D.apexPoint && (
        <mesh ref={pulseRef} position={curve3D.apexPoint}>
          <sphereGeometry args={[0.16, 24, 24]} />
          <meshStandardMaterial
            color="#FFE066"
            emissive="#F7D060"
            emissiveIntensity={1.6}
          />
        </mesh>
      )}
    </group>
  );
};

export const ConicScene3D: React.FC<ConicScene3DProps> = ({
  thetaDeg,
  heightOffset,
  cameraPreset,
  presetKey,
  highlightGeneratrix = false,
  showSlicingPlane = true,
}) => {
  const isParabolaZone = Math.abs(thetaDeg - CONE_ALPHA_DEG) <= 1.1;

  return (
    <Stage3D
      cameraPreset={cameraPreset}
      presetKey={presetKey}
      showFloorGrid={false}
    >
      {/* Subtle reference floor positioned beneath the lower cone */}
      <gridHelper args={[14, 14, '#243247', '#151e2e']} position={[0, -CONE_HALF_HEIGHT - 0.02, 0]} />

      <MathAxes3D length={4.1} labels={['x', 'y', 'z']} />

      <DoubleConeMesh
        highlightGeneratrix={highlightGeneratrix}
        isParabolaZone={isParabolaZone}
      />

      <SlicingPlaneAndCurve
        thetaDeg={thetaDeg}
        heightOffset={heightOffset}
        showSlicingPlane={showSlicingPlane}
      />
    </Stage3D>
  );
};
