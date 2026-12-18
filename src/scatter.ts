import * as THREE from 'three'

// Scatter algorithms ported from PANDA/proton_scatter (Godot) to Three.js/Summer Engine.
// Implements Poisson disk sampling, grid placement, edge placement, and relaxation.

export interface ScatterOptions {
  count?: number
  bounds?: { min: THREE.Vector3; max: THREE.Vector3 }
  seed?: number
  surfaceY?: (x: number, z: number) => number
  rows?: number
  cols?: number
}

/**
 * Poisson disk scattering (Bridson algorithm) - ported from scatter_util.gd
 * Places points with minimum distance between them, useful for trees, rocks, grass.
 */
export function poissonDiskScatter(options: ScatterOptions): THREE.Vector3[] {
  const {
    count = 100,
    bounds = { min: new THREE.Vector3(-50, 0, -50), max: new THREE.Vector3(50, 0, 50) },
    seed = 1337,
    surfaceY,
  } = options

  const rng = new SeededRandom(seed)
  const points: THREE.Vector3[] = []
  const minDistance = 2
  const gridSize = minDistance / Math.sqrt(2)
  const gridWidth = Math.ceil((bounds.max.x - bounds.min.x) / gridSize)
  const gridHeight = Math.ceil((bounds.max.z - bounds.min.z) / gridSize)
  const grid: (THREE.Vector3 | null)[] = new Array(gridWidth * gridHeight).fill(null)

  const getGridCoord = (p: THREE.Vector3) => {
    const gx = Math.floor((p.x - bounds.min.x) / gridSize)
    const gz = Math.floor((p.z - bounds.min.z) / gridSize)
    return { gx, gz }
  }

  const isValid = (p: THREE.Vector3) => {
    if (p.x < bounds.min.x || p.x > bounds.max.x || p.z < bounds.min.z || p.z > bounds.max.z)
      return false
    const { gx, gz } = getGridCoord(p)
    const searchRadius = 2
    for (let i = -searchRadius; i <= searchRadius; i++) {
      for (let j = -searchRadius; j <= searchRadius; j++) {
        const ni = gx + i
        const nj = gz + j
        if (ni >= 0 && ni < gridWidth && nj >= 0 && nj < gridHeight) {
          const neighbor = grid[ni + nj * gridWidth]
          if (neighbor && neighbor.distanceTo(p) < minDistance) return false
        }
      }
    }
    return true
  }

  const tryCandidate = (p: THREE.Vector3) => {
    if (!isValid(p)) return false
    const { gx, gz } = getGridCoord(p)
    grid[gx + gz * gridWidth] = p.clone()
    points.push(p.clone())
    return true
  }

  const first = new THREE.Vector3(
    rng.range(bounds.min.x, bounds.max.x),
    0,
    rng.range(bounds.min.z, bounds.max.z),
  )
  if (surfaceY) first.y = surfaceY(first.x, first.z)
  const g0 = getGridCoord(first)
  grid[g0.gx + g0.gz * gridWidth] = first.clone()
  points.push(first)

  const activeList: THREE.Vector3[] = [first]

  while (activeList.length > 0 && points.length < count) {
    const idx = Math.floor(rng.range(0, activeList.length))
    const base = activeList[idx]
    let found = false

    for (let attempts = 0; attempts < 30; attempts++) {
      const angle = rng.range(0, Math.PI * 2)
      const dist = rng.range(minDistance, minDistance * 2)
      const candidate = new THREE.Vector3(
        base.x + Math.cos(angle) * dist,
        0,
        base.z + Math.sin(angle) * dist,
      )
      if (surfaceY) candidate.y = surfaceY(candidate.x, candidate.z)
      if (tryCandidate(candidate)) {
        activeList.push(candidate.clone())
        found = true
        break
      }
    }

    if (!found) {
      activeList.splice(idx, 1)
    }
  }

  return points
}

/**
 * Grid-based scattering - places points on a regular grid with jitter.
 * Ported from create_inside_grid.gd
 */
export function gridScatter(options: ScatterOptions): THREE.Vector3[] {
  const {
    rows = 10,
    cols = 10,
    bounds = { min: new THREE.Vector3(-50, 0, -50), max: new THREE.Vector3(50, 0, 50) },
    seed = 1337,
    surfaceY,
  } = options

  const rng = new SeededRandom(seed)
  const points: THREE.Vector3[] = []
  const stepX = (bounds.max.x - bounds.min.x) / (cols - 1)
  const stepZ = (bounds.max.z - bounds.min.z) / (rows - 1)
  const jitter = 0.5

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let x = bounds.min.x + c * stepX
      let z = bounds.min.z + r * stepZ
      x += (rng.range(-1, 1) * jitter * stepX) / 2
      z += (rng.range(-1, 1) * jitter * stepZ) / 2
      const p = new THREE.Vector3(x, 0, z)
      if (surfaceY) p.y = surfaceY(p.x, p.z)
      points.push(p)
    }
  }

  return points
}

/**
 * Edge-based scattering - places points along the edges of shapes.
 * Ported from create_along_edge_*.gd modifiers
 */
export function edgeScatter(options: ScatterOptions & { edgeCount?: number; edgeType?: 'box' | 'sphere' }): THREE.Vector3[] {
  const {
    edgeCount = 20,
    edgeType = 'box',
    bounds = { min: new THREE.Vector3(-5, 0, -5), max: new THREE.Vector3(5, 0, 5) },
    seed = 1337,
    surfaceY,
  } = options

  const rng = new SeededRandom(seed)
  const points: THREE.Vector3[] = []
  const cx = (bounds.min.x + bounds.max.x) / 2
  const cz = (bounds.min.z + bounds.max.z) / 2
  const hx = (bounds.max.x - bounds.min.x) / 2
  const hz = (bounds.max.z - bounds.min.z) / 2

  for (let i = 0; i < edgeCount; i++) {
    const t = i / edgeCount
    let x = 0, z = 0

    switch (edgeType) {
      case 'box':
        const perimeter = 2 * (hx + hz)
        const d = (t * perimeter) % (2 * hx + 2 * hz)
        if (d < hx) {
          x = bounds.min.x + d
          z = bounds.min.z
        } else if (d < hx + hz) {
          x = bounds.max.x
          z = bounds.min.z + (d - hx)
        } else if (d < 2 * hx + hz) {
          x = bounds.max.x - (d - hx - hz)
          z = bounds.max.z
        } else {
          x = bounds.min.x
          z = bounds.max.z - (d - 2 * hx - hz)
        }
        break
      case 'sphere':
        const angle = t * Math.PI * 2
        const radius = Math.min(hx, hz) * (0.7 + rng.range(0, 0.3))
        x = cx + Math.cos(angle) * radius
        z = cz + Math.sin(angle) * radius
        break
    }

    const p = new THREE.Vector3(x, 0, z)
    if (surfaceY) p.y = surfaceY(p.x, p.z)
    points.push(p)
  }

  return points
}

/**
 * Relax points using a simple repulsion algorithm (ported from compute_relax.glsl)
 * Spreads points apart to avoid clustering.
 */
export function relaxPoints(points: THREE.Vector3[], iterations: number = 5, strength: number = 0.5): THREE.Vector3[] {
  const result = points.map(p => p.clone())
  const minDist = 1

  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < result.length; i++) {
      const pi = result[i]
      let dx = 0, dz = 0
      let count = 0

      for (let j = 0; j < result.length; j++) {
        if (i === j) continue
        const pj = result[j]
        const d = Math.hypot(pi.x - pj.x, pi.z - pj.z)
        if (d < minDist && d > 0) {
          dx += (pi.x - pj.x) / d
          dz += (pi.z - pj.z) / d
          count++
        }
      }

      if (count > 0) {
        pi.x += (dx / count) * strength
        pi.z += (dz / count) * strength
      }
    }
  }

  return result
}

/**
 * Seeded random number generator (deterministic, like Godot's RandomNumberGenerator)
 */
class SeededRandom {
  private seed: number
  constructor(seed: number) {
    this.seed = seed
  }
  private next(): number {
    this.seed = (this.seed * 16807) % 2147483647
    return (this.seed - 1) / 2147483646
  }
  range(min: number, max: number): number {
    return min + (max - min) * this.next()
  }
}
