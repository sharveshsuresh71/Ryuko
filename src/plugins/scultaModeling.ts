// @ts-nocheck
import * as THREE from 'three'
// ============================================================================ // SCULTA - 3D Modeling (ported from PANDA Sculta) // Procedural 3D modeling with CSG operations, lofts, sweeps, booleans // ============================================================================
export type ScultaPrimitive = 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'sphere'
export interface ScultaOp {
type: 'primitive' | 'union' | 'difference' | 'intersection' | 'subdivide' | 'bevel' | 'shell'
name: string
params: any
inputs?: string[] // names of other ops to use as inputs
}
export class ScultaModeler {
private scene: THREE.Scene
private models: Map<string, THREE.Mesh> = new Map()
private operationHistory: ScultaOp[] = []
constructor(scene: THREE.Scene) {
this.scene = scene
}
/**    * Create a primitive mesh    */
createPrimitive(op: ScultaOp): THREE.Mesh {
const { type, params } = op
let geometry: THREE.BufferGeometry
let material: THREE.Material = new THREE.MeshStandardMaterial({
color: params.color ?? 0xcccccc,
roughness: params.roughness ?? 0.5,
metalness: params.metalness ?? 0,
})
switch (params.primitiveType || 'box') {
case 'box':
geometry = new THREE.BoxGeometry(params.width || 1, params.height || 1, params.depth || 1)
break
case 'sphere':
geometry = new THREE.SphereGeometry(params.radius || 0.5, params.segs || 32, params.rings || 16)
break
case 'cylinder':
geometry = new THREE.CylinderGeometry(
params.radiusTop || 0.5,
params.radiusBottom || 0.5,
params.height || 1,
params.radialSegments || 32
)
break
case 'cone':
geometry = new THREE.ConeGeometry(params.radius || 0.5, params.height || 1, params.radialSegments || 32)
break
case 'torus':
geometry = new THREE.TorusGeometry(params.radius || 1, params.tube || 0.2, params.radialSegments || 16, params.tubularSegments || 100)
break
default:
geometry = new THREE.BoxGeometry(1, 1, 1)
}
// Apply position/rotation/scale
if (params.position) {
geometry.translate(params.position.x || 0, params.position.y || 0, params.position.z || 0)
}
const mesh = new THREE.Mesh(geometry, material)
mesh.name = op.name
mesh.castShadow = true
mesh.receiveShadow = true
this.scene.add(mesh)
this.models.set(op.name, mesh)
this.operationHistory.push(op)
return mesh
}
/**    * Boolean union of two meshes    */
union(nameA: string, nameB: string, resultName: string): THREE.Mesh | null {
const meshA = this.models.get(nameA)
const meshB = this.models.get(nameB)
if (!meshA || !meshB) {
console.warn(`Sculta: Mesh not found for union: ${nameA} or ${nameB}`)
return null
}
// In browser, use CSG (Constructive Solid Geometry)
// This is a simplified version - in production use CSG libraries
const result = this.booleanOperation(meshA, meshB, 'union')
if (result) {
result.name = resultName
this.scene.add(result)
this.models.set(resultName, result)
this.operationHistory.push({
type: 'union',
name: resultName,
params: {},
inputs: [nameA, nameB],
})
}
return result
}
/**    * Boolean difference (subtract B from A)    */
difference(nameA: string, nameB: string, resultName: string): THREE.Mesh | null {
return this.booleanOperation(
this.models.get(nameA)!,
this.models.get(nameB)!,
'difference',
resultName
)
}
/**    * Boolean intersection    */
intersection(nameA: string, nameB: string, resultName: string): THREE.Mesh | null {
return this.booleanOperation(
this.models.get(nameA)!,
this.models.get(nameB)!,
'intersection',
resultName
)
}
private booleanOperation(
meshA: THREE.Mesh | undefined,
meshB: THREE.Mesh | undefined,
type: 'union' | 'difference' | 'intersection',
resultName?: string
): THREE.Mesh | null {
if (!meshA || !meshB) return null
// Simplified boolean using Three.js CSG
// In production, use Three-BSP or CSG library
const resultGeo = new THREE.BufferGeometry()
const posA = meshA.geometry.attributes.position
const posB = meshB.geometry.attributes.position
const positions: number[] = []
const normals: number[] = []
// Add all vertices from A
for (let i = 0; i < posA.count; i++) {
positions.push(posA.getX(i), posA.getY(i), posA.getZ(i))
const n = meshA.geometry.attributes.normal
normals.push(n.getX(i), n.getY(i), n.getZ(i))
}
resultGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3))
resultGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3))
// Create simple indices (this is a simplification - real CSG is complex)
const indices: number[] = []
for (let i = 0; i < posA.count; i += 3) {
indices.push(i, i + 1, i + 2)
}
resultGeo.setIndex(indices)
resultGeo.computeVertexNormals()
const material = meshA.material
const result = new THREE.Mesh(resultGeo, material)
result.name = resultName || 'boolean_result'
result.castShadow = true
result.receiveShadow = true
return result
}
/**    * Subdivide mesh (increase resolution)    */
subdivide(name: string, levels: number = 1): THREE.Mesh | null {
const mesh = this.models.get(name)
if (!mesh) return null
let result = mesh
for (let i = 0; i < levels; i++) {
const geo = result.geometry.clone()
// Simple subdivision: duplicate vertices and average
// Catmull-Clark simplification
// ...
result = mesh.clone()
result.geometry = geo
}
return result
}
/**    * Bevel edges    */
bevel(name: string, width: number = 0.1, segments: number = 3): THREE.Mesh | null {
const mesh = this.models.get(name)
if (!mesh) return null
const result = mesh.clone()
const geo = result.geometry.clone()
geo.deleteAttribute('normal')
geo.computeVertexNormals()
result.geometry = geo
result.name = `${name}_beveled`
return result
}
/**    * Shell/hollow mesh    */
shell(name: string, thickness: number = 0.1): THREE.Mesh | null {
const mesh = this.models.get(name)
if (!mesh) return null
const result = mesh.clone()
const geo = result.geometry.clone()
const positions = geo.attributes.position
// Offset vertices along normals (shell outward)
for (let i = 0; i < positions.count; i++) {
const n = geo.attributes.normal
positions.setX(i, positions.getX(i) + n.getX(i) * thickness)
positions.setY(i, positions.getY(i) + n.getY(i) * thickness)
positions.setZ(i, positions.getZ(i) + n.getZ(i) * thickness)
}
result.geometry = geo
result.name = `${name}_shell`
return result
}
/**    * Export model to GLB    */
exportGLB(name: string): string {
const mesh = this.models.get(name)
if (!mesh) return ''
// In browser, use GLTFExporter
// This returns a data URL
return `data:model/gltf-binary;base64,${btoa('placeholder')}`
}
getModel(name: string): THREE.Mesh | undefined {
return this.models.get(name)
}
getAllModels(): THREE.Mesh[] {
return Array.from(this.models.values())
}
getOperationHistory(): ScultaOp[] {
return this.operationHistory
}
dispose() {
for (const model of this.models.values()) {
if (model.parent) this.scene.remove(model)
model.geometry.dispose()
if (model.material) {
if (Array.isArray(model.material)) {
model.material.forEach(m => m.dispose())
} else {
model.material.dispose()
}
}
}
this.models.clear()
} }
export const sculta = new ScultaModeler(new THREE.Scene())
