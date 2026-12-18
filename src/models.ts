import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'

// Realistic character/enemy models loaded from GLB.
// Summer Engine uses procedural geometry for buildings/props;
// GLB models are loaded separately for characters and beasts.
export type ModelKey = 'samurai' | 'beast' | 'snake'

const modelBase = `${import.meta.env.BASE_URL}assets/models/`
const modelPath: Record<ModelKey, string> = {
  samurai: `${modelBase}samurai.glb`,
  beast: `${modelBase}beast.glb`,
  snake: `${modelBase}snake.glb`,
}

const loader = new GLTFLoader()
const cache = new Map<ModelKey, THREE.Group>()

export async function loadModel(key: ModelKey): Promise<THREE.Group> {
  const cached = cache.get(key)
  if (cached) return cloneSkeleton(cached) as THREE.Group

  const gltf = await loader.loadAsync(modelPath[key])
  const group = gltf.scene
  group.traverse(child => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true
      child.receiveShadow = true
    }
  })
  cache.set(key, group)
  return cloneSkeleton(group) as THREE.Group
}

export interface ModelInstance {
  key: ModelKey
  x: number
  z: number
  y?: number
  yaw?: number
  scale?: number
}

const placedInstances: ModelInstance[] = []

export async function placeModels(
  scene: THREE.Scene,
  instances: ModelInstance[],
): Promise<THREE.Group[]> {
  const groups: THREE.Group[] = []
  for (const inst of instances) {
    const group = await loadModel(inst.key)
    group.position.set(inst.x, inst.y ?? 0, inst.z)
    group.rotation.y = inst.yaw ?? 0
    const s = inst.scale ?? 1
    group.scale.set(s, s, s)
    group.name = inst.key + '-' + groups.length
    scene.add(group)
    groups.push(group)
    placedInstances.push(inst)
  }
  return groups
}

// Simple distance-based collision check for GLB models
export function modelRadius(key: ModelKey): number {
  const radii: Record<ModelKey, number> = {
    samurai: 0.6,
    beast: 1.2,
    snake: 0.5,
  }
  return radii[key]
}

export function modelHeight(key: ModelKey): number {
  const heights: Record<ModelKey, number> = {
    samurai: 1.75,
    beast: 2.0,
    snake: 0.4,
  }
  return heights[key]
}

export function modelBlocks(x: number, z: number, feetY?: number, eyeHeight?: number): boolean {
  const playerRadius = 0.28
  const playerEye = eyeHeight ?? 1.62
  const playerFeet = feetY ?? 0
  for (const inst of placedInstances) {
    const dx = x - inst.x
    const dz = z - inst.z
    const dist = Math.hypot(dx, dz)
    const r = modelRadius(inst.key) + playerRadius
    if (dist > r) continue
    // Check vertical overlap: model base sits at its placed ground height
    const modelY = inst.y ?? 0
    const modelTop = modelY + modelHeight(inst.key) * (inst.scale ?? 1)
    const playerTop = playerFeet + playerEye + 0.13
    const playerBottom = playerFeet
    if (playerBottom > modelTop || playerTop < modelY) continue
    return true
  }
  return false
}
