// @ts-nocheck
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
// ============================================================================ // PROTON_SCATTER - Procedural Environment Scattering (ported from Godot plugin) // Place anything procedurally, non-destructive placement // ============================================================================
export type ScatterPreset = {
name: string
count: number
radius: number
min_distance: number
models: string[]
scale_range: [number, number]
align_to_normal: boolean
density?: number }
export interface PlacedInstance {
mesh: THREE.Mesh
preset: string
index: number }
export class ProtonScatter {
private placed: PlacedInstance[] = []
private meshCache: Map<string, THREE.Mesh> = new Map()
constructor(private scene: THREE.Scene) {}
async loadModel(path: string): Promise<THREE.Mesh> {
if (this.meshCache.has(path)) {
const cached = this.meshCache.get(path)!
return cached.clone() as THREE.Mesh
}
const loader = new GLTFLoader()
const gltf = await loader.loadAsync(path)
const mesh = gltf.scene.children[0] as THREE.Mesh
mesh.castShadow = true
mesh.receiveShadow = true
this.meshCache.set(path, mesh)
return mesh.clone() as THREE.Mesh
}
async scatterPreset(preset: ScatterPreset, groundY: (x: number, z: number) => number): Promise<void> {
const { count, radius, min_distance, models, scale_range, align_to_normal } = preset
const center = new THREE.Vector3(0, 0, 0) // Will be set by caller
let placed = 0
let attempts = 0
const maxAttempts = count * 10
while (placed < count && attempts < maxAttempts) {
attempts++
const angle = Math.random() * Math.PI * 2
const dist = Math.random() * radius
const x = Math.cos(angle) * dist
const z = Math.sin(angle) * dist
const y = groundY(x, z)
// Check minimum distance
let tooClose = false
for (const inst of this.placed) {
if (inst.mesh.position.distanceTo(new THREE.Vector3(x, y, z)) < min_distance) {
tooClose = true
break
}
}
if (tooClose) continue
const modelPath = models[Math.floor(Math.random() * models.length)]
const model = await this.loadModel(modelPath)
const instance = model.clone()
const scale = Math.random() * (scale_range[1] - scale_range[0]) + scale_range[0]
instance.scale.set(scale, scale, scale)
instance.rotation.y = Math.random() * Math.PI * 2
instance.position.set(x, y, z)
instance.name = `${preset.name}_${placed}`
if (align_to_normal) {
const normal = this.getTerrainNormal(x, z, groundY)
instance.lookAt(new THREE.Vector3(x, y, z).add(normal))
}
this.scene.add(instance)
this.placed.push({ mesh: instance, preset: preset.name, index: placed })
placed++
}
console.log(`ProtonScatter: Placed ${placed}/${count} instances for '${preset.name}'`)
}
private getTerrainNormal(x: number, z: number, groundY: (x: number, z: number) => number): THREE.Vector3 {
const h = groundY(x, z)
const hx = groundY(x + 0.5, z)
const hz = groundY(x, z + 0.5)
return new THREE.Vector3(-(hx - h), 1.0, -(hz - h)).normalize()
}
clearAll(): void {
for (const inst of this.placed) {
if (inst.mesh.parent) inst.mesh.parent.remove(inst.mesh)
inst.mesh.geometry.dispose()
if (inst.mesh.material) {
if (Array.isArray(inst.mesh.material)) {
inst.mesh.material.forEach(m => m.dispose())
} else {
inst.mesh.material.dispose()
}
}
}
this.placed = []
}
getInstanceCount(): number {
return this.placed.length
} }
