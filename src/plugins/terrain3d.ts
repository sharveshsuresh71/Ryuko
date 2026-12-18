// @ts-nocheck
import * as THREE from 'three'
// ============================================================================
// TERRAIN_3D - Editable Terrain System (ported from Godot plugin)
// Heightfield terrain with procedural generation, bilinear height queries,
// slope queries and vertex-colour splat painting. Used as the game's world
// ground (open world) rather than a demo plane.
// ============================================================================
export interface TerrainOptions {
  width: number
  depth: number
  resolution: number
  heightScale?: number
}

export class Terrain3D {
  private mesh: THREE.Mesh | null = null
  private geometry: THREE.PlaneGeometry | null = null
  private material: THREE.MeshStandardMaterial | null = null
  private heightData: Float32Array = new Float32Array(0)
  private resolution = 0
  private width = 0
  private depth = 0

  constructor(private scene: THREE.Scene, options: TerrainOptions) {
    this.createTerrain(options)
  }

  private createTerrain(options: TerrainOptions) {
    const { width, depth, resolution } = options
    this.width = width
    this.depth = depth
    this.resolution = resolution
    this.heightData = new Float32Array(resolution * resolution)
    this.geometry = new THREE.PlaneGeometry(width, depth, resolution - 1, resolution - 1)
    this.geometry.rotateX(-Math.PI / 2)
    // PlaneGeometry vertices are row-major: index = iz * resolution + ix,
    // with x across width and z across depth after the rotateX.
    const positions = this.geometry.attributes.position
    for (let i = 0; i < positions.count; i++) {
      const ix = i % resolution
      const iz = Math.floor(i / resolution)
      positions.setX(i, -width / 2 + (ix / (resolution - 1)) * width)
      positions.setZ(i, -depth / 2 + (iz / (resolution - 1)) * depth)
      positions.setY(i, 0)
    }
    this.geometry.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(positions.count * 3), 3),
    )
    this.geometry.attributes.position.needsUpdate = true
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0,
      vertexColors: true,
    })
    this.mesh = new THREE.Mesh(this.geometry, this.material)
    this.mesh.name = 'terrain_3d'
    this.mesh.castShadow = false
    this.mesh.receiveShadow = true
    this.scene.add(this.mesh)
  }

  getMesh(): THREE.Mesh | null {
    return this.mesh
  }

  getResolution(): number {
    return this.resolution
  }

  getWidth(): number {
    return this.width
  }

  getDepth(): number {
    return this.depth
  }

  private worldX(ix: number): number {
    return -this.width / 2 + (ix / (this.resolution - 1)) * this.width
  }

  private worldZ(iz: number): number {
    return -this.depth / 2 + (iz / (this.resolution - 1)) * this.depth
  }

  /** Write heights from a procedural function, then sync the mesh. */
  generateHeightmap(fn: (x: number, z: number) => number) {
    if (!this.geometry) return
    const res = this.resolution
    const positions = this.geometry.attributes.position
    for (let iz = 0; iz < res; iz++) {
      for (let ix = 0; ix < res; ix++) {
        const i = iz * res + ix
        this.heightData[i] = fn(this.worldX(ix), this.worldZ(iz))
      }
    }
    this.syncGeometry()
  }

  /** Push heightData into the geometry and refresh normals. */
  private syncGeometry() {
    if (!this.geometry) return
    const positions = this.geometry.attributes.position
    for (let i = 0; i < positions.count; i++) positions.setY(i, this.heightData[i])
    positions.needsUpdate = true
    this.geometry.computeVertexNormals()
    this.geometry.computeBoundingSphere()
  }

  /** Paint vertex colours from a callback (h, slope, x, z, color). */
  applyVertexColors(fn: (h: number, slope: number, x: number, z: number, color: THREE.Color) => void) {
    if (!this.geometry) return
    const res = this.resolution
    const colors = this.geometry.attributes.color
    const c = new THREE.Color()
    for (let iz = 0; iz < res; iz++) {
      for (let ix = 0; ix < res; ix++) {
        const i = iz * res + ix
        const x = this.worldX(ix)
        const z = this.worldZ(iz)
        const h = this.heightData[i]
        fn(h, this.slopeAt(x, z), x, z, c)
        colors.setXYZ(i, c.r, c.g, c.b)
      }
    }
    colors.needsUpdate = true
  }

  // Set height at a specific grid position (nearest vertex)
  setHeight(x: number, z: number, height: number) {
    const res = this.resolution
    const gridX = Math.round(((x + this.width / 2) / this.width) * (res - 1))
    const gridZ = Math.round(((z + this.depth / 2) / this.depth) * (res - 1))
    if (gridX < 0 || gridX >= res || gridZ < 0 || gridZ >= res) return
    this.heightData[gridZ * res + gridX] = height
    this.syncGeometry()
  }

  // Raise/lower terrain in a radius (brush)
  brushHeight(centerX: number, centerZ: number, radius: number, heightDelta: number) {
    const res = this.resolution
    for (let iz = 0; iz < res; iz++) {
      for (let ix = 0; ix < res; ix++) {
        const wx = this.worldX(ix)
        const wz = this.worldZ(iz)
        const dist = Math.hypot(wx - centerX, wz - centerZ)
        if (dist < radius) {
          const falloff = 1 - dist / radius
          const i = iz * res + ix
          this.heightData[i] += heightDelta * falloff
        }
      }
    }
    this.syncGeometry()
  }

  /** Nearest-vertex height (legacy API). */
  getHeight(x: number, z: number): number {
    const res = this.resolution
    const gridX = Math.round(((x + this.width / 2) / this.width) * (res - 1))
    const gridZ = Math.round(((z + this.depth / 2) / this.depth) * (res - 1))
    if (gridX < 0 || gridX >= res || gridZ < 0 || gridZ >= res) return 0
    return this.heightData[gridZ * res + gridX]
  }

  /** Bilinear-interpolated height: the ground the player and props stand on. */
  getHeightSmooth(x: number, z: number): number {
    const res = this.resolution
    const fx = ((x + this.width / 2) / this.width) * (res - 1)
    const fz = ((z + this.depth / 2) / this.depth) * (res - 1)
    const cx = Math.max(0, Math.min(res - 2, Math.floor(fx)))
    const cz = Math.max(0, Math.min(res - 2, Math.floor(fz)))
    const tx = Math.max(0, Math.min(1, fx - cx))
    const tz = Math.max(0, Math.min(1, fz - cz))
    const h = this.heightData
    const h00 = h[cz * res + cx]
    const h10 = h[cz * res + cx + 1]
    const h01 = h[(cz + 1) * res + cx]
    const h11 = h[(cz + 1) * res + cx + 1]
    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz
  }

  /** Surface slope (rise/run) at a world position. */
  slopeAt(x: number, z: number): number {
    const e = 0.75
    const dx = this.getHeightSmooth(x + e, z) - this.getHeightSmooth(x - e, z)
    const dz = this.getHeightSmooth(x, z + e) - this.getHeightSmooth(x, z - e)
    return Math.hypot(dx, dz) / (2 * e)
  }

  dispose() {
    if (this.mesh) {
      this.mesh.geometry.dispose()
      if (this.mesh.material) {
        if (Array.isArray(this.mesh.material)) this.mesh.material.forEach(m => m.dispose())
        else this.mesh.material.dispose()
      }
      if (this.mesh.parent) this.mesh.parent.remove(this.mesh)
    }
  }
}