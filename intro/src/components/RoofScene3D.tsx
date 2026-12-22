import { ContactShadows, Environment, Float, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useSceneStore, type RoofProfile } from '../store/useSceneStore'

function createSlopeGeometry(profile: RoofProfile, thicknessMm: number) {
  const width = 3.8
  const depth = 2.05
  const geo = new THREE.PlaneGeometry(width, depth, 110, 36)
  geo.rotateX(-Math.PI / 2)

  const pos = geo.attributes.position
  const ampScale = 0.85 + (thicknessMm - 0.4) * 1.4

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    let y = 0

    if (profile === 'metallocherepitsa') {
      const wave = Math.sin(x * 6.2) * 0.08 * ampScale
      const step = Math.sin(z * 4.5) * 0.032 * ampScale
      y = wave + step
    } else if (profile === 'profnastil') {
      const raw = Math.sin(x * 7.5)
      const trap = Math.max(-0.65, Math.min(0.65, raw * 1.6))
      y = trap * 0.11 * ampScale
    } else {
      const mod = Math.abs(((x + 10) % 0.7) - 0.35)
      y = mod < 0.032 ? 0.12 * ampScale : 0
    }

    pos.setY(i, y)
  }

  geo.computeVertexNormals()
  return geo
}

function ArchitecturalRoof() {
  const { color, thicknessMm, profile } = useSceneStore()
  const groupRef = useRef<THREE.Group>(null)

  const slopeGeo = useMemo(
    () => createSlopeGeometry(profile, thicknessMm),
    [profile, thicknessMm],
  )

  useFrame((state) => {
    if (!groupRef.current) return
    const t = state.clock.getElapsedTime()
    groupRef.current.rotation.y = Math.sin(t * 0.3) * 0.25 - 0.45
  })

  const slopeAngle = 0.46

  return (
    <Float speed={1.2} rotationIntensity={0.08} floatIntensity={0.22}>
      <group ref={groupRef} position={[0, -0.15, 0]}>
        {/* Minimal architectural house base */}
        <mesh position={[0, -0.58, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.35, 1.15, 3.15]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.85} metalness={0.05} />
        </mesh>

        {/* Subtle dark architectural window band */}
        <mesh position={[0, -0.45, 1.585]}>
          <planeGeometry args={[1.6, 0.55]} />
          <meshStandardMaterial color="#0f172a" roughness={0.15} metalness={0.7} />
        </mesh>

        {/* Front roof slope */}
        <mesh
          geometry={slopeGeo}
          position={[0, 0.42, 0.88]}
          rotation={[slopeAngle, 0, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={color}
            metalness={0.68}
            roughness={0.28}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Back roof slope */}
        <mesh
          geometry={slopeGeo}
          position={[0, 0.42, -0.88]}
          rotation={[-slopeAngle, 0, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={color}
            metalness={0.68}
            roughness={0.28}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Ridge cap */}
        <mesh position={[0, 0.89, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.11, 0.11, 3.84, 16, 1, false, 0, Math.PI]} />
          <meshStandardMaterial color={color} metalness={0.72} roughness={0.24} />
        </mesh>
      </group>
    </Float>
  )
}

export function RoofScene3D() {
  return (
    <div className="h-full w-full">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [3.2, 2.2, 4.4], fov: 38 }}
        gl={{ antialias: true, alpha: true }}
      >
        <ambientLight intensity={0.75} />
        <directionalLight
          position={[6, 8, 5]}
          intensity={1.5}
          castShadow
          shadow-mapSize={[1024, 1024]}
        />
        <directionalLight position={[-5, 4, -4]} intensity={0.55} color="#dbeafe" />

        <ArchitecturalRoof />

        <ContactShadows
          position={[0, -1.25, 0]}
          opacity={0.35}
          scale={10}
          blur={2.4}
          far={4}
          color="#0f172a"
        />
        <Environment preset="city" />
        <OrbitControls
          enablePan={false}
          enableZoom={false}
          minPolarAngle={Math.PI / 5}
          maxPolarAngle={Math.PI / 2.15}
        />
      </Canvas>
    </div>
  )
}
