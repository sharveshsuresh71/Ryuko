// @ts-nocheck
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
// ============================================================================ // SPATIAL_GARDENER - Vegetation & Foliage Painting (ported from Godot plugin) // Paint vegetation on any surface in 3D space // ============================================================================
export interface VegetationInstance {
mesh: THREE.Mesh
position: THREE.Vector3
scale: number
rotation: number }
export class SpatialGardener {
private instances: VegetationInstance[] = []
private meshCache: Map<string, THREE.Mesh> = new Map()
constructor(private scene: THREE.Scene) {}
async paintVegetation(
modelPath: string,
count: number,
area: { center: THREE.Vector3; radius: number },
groundY: (x: number, z: number) => number,
options: {
scaleRange?: [number, number]
alignToNormal?: boolean
randomRotation?: boolean
} = {}
): Promise<void> {
const { scaleRange = [0.8, 1.2], alignToNormal = true, randomRotation = true } = options
const loader = new GLTFLoader()
const gltf = await loader.loadAsync(modelPath)
const baseMesh = gltf.scene.children[0] as THREE.Mesh
baseMesh.castShadow = true
baseMesh.receiveShadow = true
for (let i = 0; i < count; i++) {
const angle = Math.random() * Math.PI * 2
const dist = Math.random() * area.radius
const x = area.center.x + Math.cos(angle) * dist
const z = area.center.z + Math.sin(angle) * dist
const y = groundY(x, z)
const instance = baseMesh.clone()
const scale = Math.random() * (scaleRange[1] - scaleRange[0]) + scaleRange[0]
instance.scale.set(scale, scale, scale)
instance.rotation.y = randomRotation ? Math.random() * Math.PI * 2 : 0
instance.position.set(x, y, z)
if (alignToNormal) {
const h = groundY(x, z)
const hx = groundY(x + 0.3, z)
const hz = groundY(x, z + 0.3)
const normal = new THREE.Vector3(-(hx - h), 1, -(hz - h)).normalize()
instance.lookAt(new THREE.Vector3(x, y, z).add(normal))
}
this.scene.add(instance)
this.instances.push({
mesh: instance,
position: new THREE.Vector3(x, y, z),
scale,
rotation: instance.rotation.y,
})
}
console.log(`SpatialGardener: Painted ${count} vegetation instances`)
}
paintCircle(
modelPath: string,
center: THREE.Vector3,
radius: number,
count: number,
groundY: (x: number, z: number) => number
): Promise<void> {
return this.paintVegetation(modelPath, count, { center, radius }, groundY)
}
paintLine(
modelPath: string,
start: THREE.Vector3,
end: THREE.Vector3,
count: number,
groundY: (x: number, z: number) => number,
width: number = 2
): Promise<void> {
const instances: VegetationInstance[] = []
const loader = new GLTFLoader()
return loader.loadAsync(modelPath).then(gltf => {
const baseMesh = gltf.scene.children[0] as THREE.Mesh
baseMesh.castShadow = true
baseMesh.receiveShadow = true
for (let i = 0; i < count; i++) {
const t = i / Math.max(count - 1, 1)
const x = start.x + (end.x - start.x) * t + (Math.random() - 0.5) * width
const z = start.z + (end.z - start.z) * t + (Math.random() - 0.5) * width
const y = groundY(x, z)
const instance = baseMesh.clone()
instance.scale.setScalar(0.8 + Math.random() * 0.4)
instance.rotation.y = Math.random() * Math.PI * 2
instance.position.set(x, y, z)
this.scene.add(instance)
this.instances.push({
mesh: instance,
position: new THREE.Vector3(x, y, z),
scale: 1,
rotation: instance.rotation.y,
})
}
console.log(`SpatialGardener: Painted ${count} vegetation along path`)
})
}
clearAll(): void {
for (const inst of this.instances) {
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
this.instances = []
}
getInstanceCount(): number {
return this.instances.length
} }
export const spatialGardener = new SpatialGardener(new THREE.Scene())
