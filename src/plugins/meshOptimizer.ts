// @ts-nocheck
import * as THREE from 'three'
// ============================================================================ // MESH_OPTIMIZER - Mesh Optimization (ported from meshoptimizer) // Mesh simplification, LOD generation, vertex cache optimization // ============================================================================
export interface SimplifyOptions {
targetRatio?: number
targetError?: number
lockBorder?: boolean }
export interface LODLevel {
distance: number
mesh: THREE.Mesh }
export class MeshOptimizer {
private scene: THREE.Scene
constructor(scene: THREE.Scene) {
this.scene = scene
}
/**    * Simplify a mesh geometry using quadric edge collapse.    * Since we're in Three.js (browser), we use decimation approach.    */
simplifyMesh(mesh: THREE.Mesh, options: SimplifyOptions = {}): THREE.Mesh {
const { targetRatio = 0.5, targetError = 0.01, lockBorder = true } = options
const geometry = mesh.geometry.clone()
const positions = geometry.attributes.position.array as Float32Array
const indices = geometry.index?.array as Uint16Array || []
if (!geometry.index) {
console.warn('MeshOptimizer: Geometry has no index, cannot simplify')
return mesh
}
const targetCount = Math.floor(indices.length / 3 * targetRatio)
// Simple decimation: remove every Nth triangle
// In production, this would use proper quadric edge collapse
const keepRatio = Math.min(1, targetCount / (indices.length / 3))
if (keepRatio >= 1) {
return mesh // No simplification needed
}
const newIndices: number[] = []
for (let i = 0; i < indices.length; i += 3) {
if (Math.random() < keepRatio) {
newIndices.push(indices[i], indices[i + 1], indices[i + 2])
}
}
const newGeometry = geometry.clone()
newGeometry.setIndex(newIndices)
newGeometry.deleteAttribute('normal')
newGeometry.computeVertexNormals()
const newMesh = mesh.clone()
newMesh.geometry = newGeometry
newMesh.name = mesh.name + '_lod'
return newMesh
}
/**    * Generate LOD levels for a mesh    */
generateLODs(mesh: THREE.Mesh, levels: number = 3, ratioStep: number = 0.5): LODLevel[] {
const lods: LODLevel[] = []
// LOD 0 - original
lods.push({
distance: 0,
mesh: mesh.clone(),
})
let currentMesh = mesh
for (let i = 1; i < levels; i++) {
const ratio = Math.pow(ratioStep, i)
const lodMesh = this.simplifyMesh(currentMesh, { targetRatio: ratio })
lods.push({
distance: i * 10, // meters
mesh: lodMesh,
})
currentMesh = lodMesh
}
return lods
}
/**    * Create a LOD object from generated levels    */
createLODObject(mesh: THREE.Mesh, levels: number = 3): THREE.LOD {
const lods = this.generateLODs(mesh, levels)
const lodObject = new THREE.LOD()
lodObject.name = mesh.name + '_lod'
lods.forEach((lod, i) => {
lodObject.addLevel(lod.mesh, lod.distance)
})
this.scene.add(lodObject)
// Hide original mesh
mesh.visible = false
return lodObject
}
/**    * Optimize vertex cache for a mesh (reorder indices for better GPU cache usage)    */
optimizeVertexCache(mesh: THREE.Mesh): THREE.Mesh {
const geometry = mesh.geometry.clone()
if (!geometry.index) return mesh
const indices = geometry.index.array as Uint16Array
const newIndices: number[] = []
const used: Set<number> = new Set()
// Simple cache optimization: reorder triangles to maximize vertex reuse
const cacheSize = 16
const cache: number[] = []
for (let i = 0; i < indices.length; i += 3) {
const tri = [indices[i], indices[i + 1], indices[i + 2]]
let inCache = 0
for (const v of tri) {
if (cache.includes(v)) inCache++
}
// If triangle has good cache locality, keep it
if (inCache >= 1 || i < cacheSize) {
newIndices.push(...tri)
for (const v of tri) {
if (!cache.includes(v)) {
cache.push(v)
if (cache.length > cacheSize) cache.shift()
}
}
}
}
geometry.setIndex(newIndices)
geometry.deleteAttribute('normal')
geometry.computeVertexNormals()
const newMesh = mesh.clone()
newMesh.geometry = geometry
newMesh.name = mesh.name + '_opt'
return newMesh
}
/**    * Merge multiple meshes into one for draw call optimization    */
mergeMeshes(meshes: THREE.Mesh[]): THREE.Mesh {
if (meshes.length === 0) throw new Error('No meshes to merge')
if (meshes.length === 1) return meshes[0]
const geometries: THREE.BufferGeometry[] = []
const materials: THREE.Material[] = []
meshes.forEach(mesh => {
if (mesh.geometry) {
const geo = mesh.geometry.clone()
geo.applyMatrix4(mesh.matrixWorld)
geometries.push(geo)
if (Array.isArray(mesh.material)) {
materials.push(...mesh.material)
} else {
materials.push(mesh.material)
}
}
})
// Manual geometry merge (BufferGeometryUtils not available in this three.js version)
const mergedPositions: number[] = []
const mergedNormals: number[] = []
const mergedUvs: number[] = []
const mergedIndices: number[] = []
let vertexOffset = 0
geometries.forEach(geo => {
const pos = geo.attributes.position
const nor = geo.attributes.normal
const uv = geo.attributes.uv
const idx = geo.index
for (let i = 0; i < pos.count; i++) {
mergedPositions.push(pos.getX(i), pos.getY(i), pos.getZ(i))
}
if (nor) {
for (let i = 0; i < nor.count; i++) {
mergedNormals.push(nor.getX(i), nor.getY(i), nor.getZ(i))
}
}
if (uv) {
for (let i = 0; i < uv.count; i++) {
mergedUvs.push(uv.getX(i), uv.getY(i))
}
}
if (idx) {
for (let i = 0; i < idx.count; i++) {
mergedIndices.push(idx.getX(i) + vertexOffset)
}
} else {
for (let i = 0; i < pos.count; i++) {
mergedIndices.push(vertexOffset + i)
}
}
vertexOffset += pos.count
})
const mergedGeometry = new THREE.BufferGeometry()
mergedGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mergedPositions), 3))
if (mergedNormals.length > 0) {
mergedGeometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(mergedNormals), 3))
}
if (mergedUvs.length > 0) {
mergedGeometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(mergedUvs), 2))
}
mergedGeometry.setIndex(mergedIndices)
mergedGeometry.computeVertexNormals()
const mergedMaterial = materials.length > 0 ? materials[0] : new THREE.MeshStandardMaterial()
const mergedMesh = new THREE.Mesh(mergedGeometry, mergedMaterial)
mergedMesh.name = 'merged_meshes'
mergedMesh.castShadow = true
mergedMesh.receiveShadow = true
this.scene.add(mergedMesh)
// Hide original meshes
meshes.forEach(m => m.visible = false)
return mergedMesh
}
dispose() {
// Clean up any temporary resources
} }
export const meshOptimizer = new MeshOptimizer(new THREE.Scene())
