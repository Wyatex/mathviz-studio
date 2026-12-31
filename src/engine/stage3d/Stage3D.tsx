import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

type OrbitControlsImpl = React.ComponentRef<typeof OrbitControls>;

export interface CameraPreset {
  position: [number, number, number];
  target?: [number, number, number];
}

interface Stage3DProps {
  children: React.ReactNode;
  cameraPreset?: CameraPreset;
  presetKey?: string | number;
  className?: string;
  showFloorGrid?: boolean;
}

const CameraRig: React.FC<{
  preset?: CameraPreset;
  presetKey?: string | number;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}> = ({ preset, presetKey, controlsRef }) => {
  const { camera } = useThree();
  const isAnimatingRef = useRef(false);
  const desiredPosRef = useRef(new THREE.Vector3(6, 5, 7));
  const desiredTargetRef = useRef(new THREE.Vector3(0, 0, 0));

  useEffect(() => {
    if (!preset) return;
    desiredPosRef.current.set(...preset.position);
    desiredTargetRef.current.set(...(preset.target ?? [0, 0, 0]));
    isAnimatingRef.current = true;
  }, [presetKey]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const stopAnimation = () => {
      isAnimatingRef.current = false;
    };
    controls.addEventListener('start', stopAnimation);
    return () => {
      controls.removeEventListener('start', stopAnimation);
    };
  }, [controlsRef]);

  useFrame((_, delta) => {
    if (!isAnimatingRef.current) return;
    const alpha = 1 - Math.exp(-4.5 * Math.min(delta, 0.05));
    camera.position.lerp(desiredPosRef.current, alpha);
    if (controlsRef.current) {
      controlsRef.current.target.lerp(desiredTargetRef.current, alpha);
      controlsRef.current.update();
    }
    if (
      camera.position.distanceTo(desiredPosRef.current) < 0.03 &&
      (!controlsRef.current || controlsRef.current.target.distanceTo(desiredTargetRef.current) < 0.03)
    ) {
      isAnimatingRef.current = false;
    }
  });

  return null;
};

export const Stage3D: React.FC<Stage3DProps> = ({
  children,
  cameraPreset = { position: [6.5, 5, 7.5], target: [0, 0, 0] },
  presetKey,
  className = '',
  showFloorGrid = true,
}) => {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  return (
    <div className={`relative w-full h-full overflow-hidden bg-[#090C12] ${className}`}>
      <Canvas
        dpr={[1, 2]}
        camera={{
          position: cameraPreset.position,
          fov: 42,
          near: 0.1,
          far: 120,
        }}
        gl={{ antialias: true, alpha: false }}
      >
        <color attach="background" args={['#090C12']} />
        <fog attach="fog" args={['#090C12', 18, 42]} />

        <ambientLight intensity={0.62} />
        <directionalLight position={[8, 12, 8]} intensity={1.15} color="#eef6ff" />
        <directionalLight position={[-8, -4, -6]} intensity={0.45} color="#58C4DD" />
        <pointLight position={[0, 6, 0]} intensity={0.5} color="#F7D060" />

        {showFloorGrid && (
          <Grid
            position={[0, -0.01, 0]}
            args={[16, 16]}
            cellSize={1}
            cellThickness={0.5}
            cellColor="#1e293b"
            sectionSize={4}
            sectionThickness={1}
            sectionColor="#334155"
            fadeDistance={24}
            fadeStrength={1.5}
          />
        )}

        {children}

        <OrbitControls
          ref={controlsRef}
          enableDamping
          dampingFactor={0.07}
          minDistance={2.2}
          maxDistance={24}
        />
        <CameraRig preset={cameraPreset} presetKey={presetKey} controlsRef={controlsRef} />
      </Canvas>

      {/* Subtle 3D interaction hint */}
      <div className="pointer-events-none absolute top-3 right-3 rounded-full bg-[#0B0E14]/75 border border-slate-700/60 px-3 py-1 text-[11px] text-slate-400 backdrop-blur-md">
        左键旋转 · 滚轮缩放 · 右键平移
      </div>
    </div>
  );
};

export interface SpriteLabel3DProps {
  text: string;
  position?: [number, number, number];
  color?: string;
  scale?: number;
  pill?: boolean;
}

/**
 * Pure WebGL CanvasTexture sprite badge for 3D scenes.
 * Avoids nested React DOM roots (drei <Html>) so 2D <-> 3D switching is 100% immune
 * to React 19 synchronous unmount / removeChild races.
 */
export const SpriteLabel3D: React.FC<SpriteLabel3DProps> = ({
  text,
  position = [0, 0, 0],
  color = '#58C4DD',
  scale = 0.42,
  pill = true,
}) => {
  const { texture, aspect } = useMemo(() => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const fontSize = 32;
    const font = `700 ${fontSize}px "JetBrains Mono", "Noto Sans SC", system-ui, sans-serif`;

    let textWidth = text.length * 22;
    if (ctx) {
      ctx.font = font;
      textWidth = Math.ceil(ctx.measureText(text).width);
    }

    const padX = pill ? 26 : 12;
    const padY = pill ? 16 : 8;
    const w = Math.max(64, textWidth + padX * 2);
    const h = fontSize + padY * 2;
    canvas.width = w;
    canvas.height = h;

    if (ctx) {
      ctx.clearRect(0, 0, w, h);
      if (pill) {
        ctx.fillStyle = 'rgba(11, 14, 20, 0.88)';
        ctx.strokeStyle = `${color}AA`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(3, 3, w - 6, h - 6, 14);
        ctx.fill();
        ctx.stroke();
      }
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 1);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return { texture: tex, aspect: w / h };
  }, [text, color, pill]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  return (
    <sprite position={position} scale={[scale * aspect, scale, 1]} renderOrder={25}>
      <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false} />
    </sprite>
  );
};

interface MathAxes3DProps {
  length?: number;
  labels?: [string, string, string];
}

/**
 * Clean 3Blue1Brown-style 3D axes (X=Green, Y=Gold, Z=Coral).
 */
export const MathAxes3D: React.FC<MathAxes3DProps> = ({
  length = 4.2,
  labels = ['x', 'y', 'z'],
}) => {
  return (
    <group>
      {/* X Axis */}
      <Line points={[[-length, 0, 0], [length, 0, 0]]} color="#83C167" lineWidth={1.8} transparent opacity={0.75} />
      <mesh position={[length, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <coneGeometry args={[0.09, 0.24, 16]} />
        <meshStandardMaterial color="#83C167" emissive="#83C167" emissiveIntensity={0.3} />
      </mesh>
      <SpriteLabel3D text={labels[0]} position={[length + 0.35, 0, 0]} color="#83C167" scale={0.38} pill={false} />

      {/* Y Axis (Three.js vertical) */}
      <Line points={[[0, -length, 0], [0, length, 0]]} color="#F7D060" lineWidth={1.8} transparent opacity={0.75} />
      <mesh position={[0, length, 0]}>
        <coneGeometry args={[0.09, 0.24, 16]} />
        <meshStandardMaterial color="#F7D060" emissive="#F7D060" emissiveIntensity={0.3} />
      </mesh>
      <SpriteLabel3D text={labels[1]} position={[0, length + 0.35, 0]} color="#F7D060" scale={0.38} pill={false} />

      {/* Z Axis */}
      <Line points={[[0, 0, -length], [0, 0, length]]} color="#FC6255" lineWidth={1.8} transparent opacity={0.75} />
      <mesh position={[0, 0, length]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.09, 0.24, 16]} />
        <meshStandardMaterial color="#FC6255" emissive="#FC6255" emissiveIntensity={0.3} />
      </mesh>
      <SpriteLabel3D text={labels[2]} position={[0, 0, length + 0.35]} color="#FC6255" scale={0.38} pill={false} />
    </group>
  );
};
