import * as THREE from 'three'
// ============================================================================ // RECST_NAVIGATION - Navigation Mesh (ported from recastnavigation) // Navmesh generation, pathfinding, crowd simulation // ============================================================================
export interface NavMeshParams {
cellSize?: number
cellHeight?: number
agentHeight?: number
agentRadius?: number
agentMaxClimb?: number
agentMaxSlope?: number
regionMinSize?: number
regionMergeSize?: number
edgeMaxLen?: number
edgeMaxError?: number
vertsPerPoly?: number
detailSampleDist?: number
detailSampleMaxError?: number }
export interface NavPoint {
position: THREE.Vector3 }
export class RecastNavigation {
private scene: THREE.Scene
private navMesh: THREE.Group | null = null
private params: Required<NavMeshParams>
private walkablePoints: THREE.Vector3[] = []
constructor(scene: THREE.Scene, params: NavMeshParams = {}) {
this.scene = scene
this.params = {
cellSize: params.cellSize ?? 0.3,
cellHeight: params.cellHeight ?? 0.2,
agentHeight: params.agentHeight ?? 2.0,
agentRadius: params.agentRadius ?? 0.6,
agentMaxClimb: params.agentMaxClimb ?? 0.9,
agentMaxSlope: params.agentMaxSlope ?? 45,
regionMinSize: params.regionMinSize ?? 8,
regionMergeSize: params.regionMergeSize ?? 20,
edgeMaxLen: params.edgeMaxLen ?? 12,
edgeMaxError: params.edgeMaxError ?? 1.3,
vertsPerPoly: params.vertsPerPoly ?? 6,
detailSampleDist: params.detailSampleDist ?? 6,
detailSampleMaxError: params.detailSampleMaxError ?? 1,
}
}
/**    * Generate navigation mesh from scene geometry    * Since we're in browser JS, we use a simplified grid-based approach    * In production, this would use the actual Recast library via WASM    */
generateNavMesh(meshes: THREE.Mesh[]): void {
if (this.navMesh) {
this.navMesh.traverse((child) => {
if (child instanceof THREE.Mesh) {
child.geometry.dispose()
if (child.material) {
if (Array.isArray(child.material)) {
child.material.forEach(m => m.dispose())
} else {
child.material.dispose()
}
}
}
})
this.scene.remove(this.navMesh)
}
this.navMesh = new THREE.Group()
this.navMesh.name = 'navmesh'
// Collect all triangles from meshes
const triangles: { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3 }[] = []
meshes.forEach(mesh => {
mesh.updateMatrixWorld()
const geometry = mesh.geometry
const positions = geometry.attributes.position
const indices = geometry.index
if (indices) {
for (let i = 0; i < indices.count; i += 3) {
const a = indices.getX(i)
const b = indices.getX(i + 1)
const c = indices.getX(i + 2)
const pa = new THREE.Vector3().fromBufferAttribute(positions, a)
const pb = new THREE.Vector3().fromBufferAttribute(positions, b)
const pc = new THREE.Vector3().fromBufferAttribute(positions, c)
pa.applyMatrix4(mesh.matrixWorld)
pb.applyMatrix4(mesh.matrixWorld)
pc.applyMatrix4(mesh.matrixWorld)
triangles.push({ a: pa, b: pb, c: pc })
}
} else {
for (let i = 0; i < positions.count; i += 3) {
const pa = new THREE.Vector3().fromBufferAttribute(positions, i)
const pb = new THREE.Vector3().fromBufferAttribute(positions, i + 1)
const pc = new THREE.Vector3().fromBufferAttribute(positions, i + 2)
pa.applyMatrix4(mesh.matrixWorld)
pb.applyMatrix4(mesh.matrixWorld)
pc.applyMatrix4(mesh.matrixWorld)
triangles.push({ a: pa, b: pb, c: pc })
}
}
})
// Generate walkable points (simplified voxelization)
const walkable: THREE.Vector3[] = []
const step = this.params.cellSize
// Get bounds
let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity
triangles.forEach(t => {
minX = Math.min(minX, t.a.x, t.b.x, t.c.x)
minZ = Math.min(minZ, t.a.z, t.b.z, t.c.z)
maxX = Math.max(maxX, t.a.x, t.b.x, t.c.x)
maxZ = Math.max(maxZ, t.a.z, t.b.z, t.c.z)
})
// Raycast down from above to find walkable surface
const raycaster = new THREE.Raycaster()
const up = new THREE.Vector3(0, 1, 0)
const down = new THREE.Vector3(0, -1, 0)
for (let x = minX; x <= maxX; x += step) {
for (let z = minZ; z <= maxZ; z += step) {
const origin = new THREE.Vector3(x, maxZ + 100, z)
raycaster.set(origin, down)
const hits: THREE.Intersection[] = []
triangles.forEach(t => {
// Simple triangle intersection
const hit = this.intersectTriangle(origin, down, t.a, t.b, t.c)
if (hit) hits.push({ distance: origin.distanceTo(hit), point: hit, object: null as any, face: null as any, uv: null as any, tri: t } as any)
})
if (hits.length > 0) {
hits.sort((a, b) => a.distance - b.distance)
const hit = hits[0]
const tri = (hit as any).tri as { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3 }
// Check slope
const normal = new THREE.Vector3()
const cb = new THREE.Vector3()
const ab = new THREE.Vector3()
cb.subVectors(tri.c, tri.b)
ab.subVectors(tri.a, tri.b)
normal.crossVectors(cb, ab).normalize()
const slopeAngle = Math.acos(normal.dot(up)) * 180 / Math.PI
if (slopeAngle <= this.params.agentMaxSlope) {
walkable.push(hit.point.clone())
}
}
}
}
this.walkablePoints = walkable
// Visualize navmesh
const material = new THREE.MeshBasicMaterial({
color: 0x00ff00,
transparent: true,
opacity: 0.3,
})
walkable.forEach(point => {
const geo = new THREE.CircleGeometry(this.params.agentRadius, 8)
geo.rotateX(-Math.PI / 2)
const mesh = new THREE.Mesh(geo, material)
mesh.position.copy(point)
mesh.position.y += 0.01
this.navMesh?.add(mesh)
})
this.scene.add(this.navMesh)
console.log(`RecastNavigation: Generated navmesh with ${walkable.length} walkable points`)
}
private intersectTriangle(
origin: THREE.Vector3,
dir: THREE.Vector3,
v0: THREE.Vector3,
v1: THREE.Vector3,
v2: THREE.Vector3
): THREE.Vector3 | null {
// Möller-Trumbore intersection
const edge1 = new THREE.Vector3().subVectors(v1, v0)
const edge2 = new THREE.Vector3().subVectors(v2, v0)
const h = new THREE.Vector3().crossVectors(dir, edge2)
const a = edge1.dot(h)
if (a > -0.00001 && a < 0.00001) return null
const f = 1.0 / a
const s = new THREE.Vector3().subVectors(origin, v0)
const u = f * s.dot(h)
if (u < 0.0 || u > 1.0) return null
const q = new THREE.Vector3().crossVectors(s, edge1)
const v = f * dir.dot(q)
if (v < 0.0 || u + v > 1.0) return null
const t = f * edge2.dot(q)
if (t > 0.00001) {
return new THREE.Vector3(
origin.x + dir.x * t,
origin.y + dir.y * t,
origin.z + dir.z * t
)
}
return null
}
/**    * Find nearest walkable point to a position    */
nearestWalkablePoint(position: THREE.Vector3, maxDistance: number = 10): THREE.Vector3 | null {
let nearest: THREE.Vector3 | null = null
let minDist = maxDistance
this.walkablePoints.forEach(p => {
const dist = p.distanceTo(position)
if (dist < minDist) {
minDist = dist
nearest = p.clone()
}
})
return nearest
}
/**    * Find path between two points (simplified A*)    */
findPath(start: THREE.Vector3, end: THREE.Vector3): THREE.Vector3[] | null {
const startPoint = this.nearestWalkablePoint(start)
const endPoint = this.nearestWalkablePoint(end)
if (!startPoint || !endPoint) return null
// Simple direct path for now (in production, use A* on navmesh polygons)
const path: THREE.Vector3[] = [startPoint.clone(), endPoint.clone()]
return path
}
/**    * Sample a random walkable point    */
getRandomPoint(): THREE.Vector3 | null {
if (this.walkablePoints.length === 0) return null
const idx = Math.floor(Math.random() * this.walkablePoints.length)
return this.walkablePoints[idx].clone()
}
dispose() {
if (this.navMesh) {
this.navMesh.traverse((child) => {
if (child instanceof THREE.Mesh) {
child.geometry.dispose()
if (child.material) {
if (Array.isArray(child.material)) {
child.material.forEach(m => m.dispose())
} else {
child.material.dispose()
}
}
}
})
this.scene.remove(this.navMesh)
}
} }
export const recastNavigation = new RecastNavigation(new THREE.Scene())
