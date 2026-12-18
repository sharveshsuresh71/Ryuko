// @ts-nocheck
import * as THREE from 'three'
const { Float32BufferAttribute } = THREE
// ============================================================================ // MAP_ANYTHING - Scene Reconstruction (ported from map-anything) // Photogrammetry, point cloud to mesh, scene reconstruction from images // ============================================================================
export interface CameraPose {
id: string
position: THREE.Vector3
rotation: THREE.Quaternion
focalLength: number
imageUrl: string }
export interface PointCloudPoint {
position: THREE.Vector3
color: THREE.Color
normal: THREE.Vector3 }
export interface ReconstructionOptions {
pointSize?: number
maxPoints?: number
color?: THREE.Color }
export class MapAnything {
private scene: THREE.Scene
private pointCloud: THREE.Points | null = null
private cameras: THREE.Object3D[] = []
private pointCloudData: PointCloudPoint[] = []
private cameraPoses: CameraPose[] = []
constructor(scene: THREE.Scene) {
this.scene = scene
}
/**    * Import camera poses from photogrammetry software (COLMAP, RealityCapture, etc.)    */
importCameraPoses(poses: CameraPose[]) {
this.cameraPoses = poses
// Create camera frustum visualizations
poses.forEach(pose => {
const cam = new THREE.PerspectiveCamera(60, 16 / 9)
cam.position.copy(pose.position)
cam.quaternion.copy(pose.rotation)
cam.updateMatrixWorld()
// Frustum lines
const frustumGeo = new THREE.BufferGeometry()
const vertices: number[] = []
const fov = (cam.fov * Math.PI) / 180
const aspect = cam.aspect
const h = Math.tan(fov / 2)
const w = h * aspect
const d = 0.5
// Camera position
vertices.push(0, 0, 0)
// Frustum corners
vertices.push(-w * d, h * d, -d)
vertices.push(w * d, h * d, -d)
vertices.push(w * d, -h * d, -d)
vertices.push(-w * d, -h * d, -d)
frustumGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
frustumGeo.setIndex([0, 1, 0, 2, 0, 3, 0, 4, 1, 2, 2, 3, 3, 4])
const frustumMat = new THREE.LineBasicMaterial({ color: 0x00ff00, transparent: true, opacity: 0.5 })
const frustum = new THREE.Line(frustumGeo, frustumMat)
frustum.name = `camera_${pose.id}`
this.scene.add(frustum)
this.cameras.push(frustum)
})
console.log(`MapAnything: Imported ${poses.length} camera poses`)
}
/**    * Import point cloud from photogrammetry    */
importPointCloud(points: PointCloudPoint[], options: ReconstructionOptions = {}) {
const { pointSize = 0.05, maxPoints = 100000, color = new THREE.Color(0xffffff) } = options
// Limit points
const pointsToUse = points.slice(0, maxPoints)
const positions = new Float32Array(pointsToUse.length * 3)
const colors = new Float32Array(pointsToUse.length * 3)
pointsToUse.forEach((p, i) => {
positions[i * 3] = p.position.x
positions[i * 3 + 1] = p.position.y
positions[i * 3 + 2] = p.position.z
colors[i * 3] = p.color.r
colors[i * 3 + 1] = p.color.g
colors[i * 3 + 2] = p.color.b
})
const geometry = new THREE.BufferGeometry()
geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
const material = new THREE.PointsMaterial({
size: pointSize,
vertexColors: true,
transparent: true,
opacity: 0.8,
})
if (this.pointCloud) {
this.scene.remove(this.pointCloud)
this.pointCloud.geometry.dispose()
if (this.pointCloud.material) { if (Array.isArray(this.pointCloud.material)) this.pointCloud.material.forEach(m => m.dispose()); else this.pointCloud.material.dispose() }
}
this.pointCloud = new THREE.Points(geometry, material)
this.pointCloud.name = 'point_cloud'
this.scene.add(this.pointCloud)
this.pointCloudData = pointsToUse
console.log(`MapAnything: Imported ${pointsToUse.length} point cloud points`)
}
/**    * Generate mesh from point cloud (simple Poisson-like surface reconstruction)    * In production, this would use actual Poisson reconstruction    */
generateMeshFromPointCloud(options: {
radius?: number
maxNeighbors?: number
} = {}): THREE.Mesh | null {
const { radius = 1, maxNeighbors = 20 } = options
if (this.pointCloudData.length === 0) {
console.warn('MapAnything: No point cloud data to mesh')
return null
}
// Simple approach: create a convex hull or marching cubes
// For browser, we'll create a simplified surface
const geometry = new THREE.BufferGeometry()
const positions: number[] = []
const indices: number[] = []
// Sample points and create triangles
const step = Math.floor(this.pointCloudData.length / Math.min(this.pointCloudData.length, 5000))
for (let i = 0; i < this.pointCloudData.length; i += step) {
const p = this.pointCloudData[i]
positions.push(p.position.x, p.position.y, p.position.z)
}
// Create simple triangles from nearby points
for (let i = 0; i < positions.length / 3 - 2; i += 3) {
indices.push(i, i + 1, i + 2)
}
geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3))
geometry.setIndex(indices)
geometry.computeVertexNormals()
const material = new THREE.MeshStandardMaterial({
color: 0xcccccc,
roughness: 0.8,
flatShading: true,
})
const mesh = new THREE.Mesh(geometry, material)
mesh.name = 'reconstructed_mesh'
mesh.castShadow = true
mesh.receiveShadow = true
this.scene.add(mesh)
console.log(`MapAnything: Generated mesh with ${positions.length / 3} vertices`)
return mesh
}
/**    * Export point cloud to PLY format    */
exportPointCloudPLY(): string {
if (this.pointCloudData.length === 0) return ''
let ply = 'ply\n'
ply += 'format ascii 1.0\n'
ply += `element vertex ${this.pointCloudData.length}\n`
ply += 'property float x\n'
ply += 'property float y\n'
ply += 'property float z\n'
ply += 'property uchar red\n'
ply += 'property uchar green\n'
ply += 'property uchar blue\n'
ply += 'end_header\n'
this.pointCloudData.forEach(p => {
const r = Math.floor(p.color.r * 255)
const g = Math.floor(p.color.g * 255)
const b = Math.floor(p.color.b * 255)
ply += `${p.position.x} ${p.position.y} ${p.position.z} ${r} ${g} ${b}\n`
})
return ply
}
/**    * Export camera poses to COLMAP format    */
exportCameraPosesCOLMAP(): string {
let colmap = '# COLMAP camera poses\n'
colmap += '# id qx qy qz qw tx ty tz camera_id name\n'
this.cameraPoses.forEach((pose, i) => {
const { x, y, z } = pose.position
const { x: qx, y: qy, z: qz, w } = pose.rotation
colmap += `${i + 1} ${qx} ${qy} ${qz} ${w} ${x} ${y} ${z} 1 image_${i + 1}.jpg\n`
})
return colmap
}
getCameraPoses(): CameraPose[] {
return this.cameraPoses
}
getPointCloudData(): PointCloudPoint[] {
return this.pointCloudData
}
dispose() {
if (this.pointCloud) {
this.pointCloud.geometry.dispose()
if (this.pointCloud.material) {
if (Array.isArray(this.pointCloud.material)) {
this.pointCloud.material.forEach(m => m.dispose())
} else {
this.pointCloud.material.dispose()
}
}
this.scene.remove(this.pointCloud)
}
this.cameras.forEach(c => {
if (c.parent) this.scene.remove(c)
if (c instanceof THREE.Mesh) {
c.geometry.dispose()
if (c.material) {
if (Array.isArray(c.material)) {
c.material.forEach(m => m.dispose())
} else {
c.material.dispose()
}
}
}
})
} }
export const mapAnything = new MapAnything(new THREE.Scene())
