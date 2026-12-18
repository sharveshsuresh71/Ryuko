import * as THREE from 'three'
import { Terrain3D } from './plugins/terrain3d'
import { GrassSystem } from './plugins/grassSystem'
import { ProtonScatter } from './plugins/scatter'
import { SpatialGardener } from './plugins/spatialGardener'
import { AISystem, AIEntity, BehaviorTree, SelectorNode, SequenceNode, ConditionNode, ActionNode, NodeStatus } from './plugins/limboAI'

// ============================================================================
// NEW WORLD - open world built on the Terrain3D port (replaces the old
// Summer Engine valley/mountains/water modules). Procedural heightfield with
// hills, a distant mountain ring, a lake basin and a flat spawn plateau.
// PBR-ready: all materials use roughness/metalness workflow.
// ============================================================================

export const WATER_LEVEL = 0
export const WORLD_SIZE = 400

/** LOD resolutions: 0=closest (highest detail), 3=farthest (lowest) */
export const TERRAIN_LOD_RESOLUTIONS = [257, 129, 65, 33] as const
export type TerrainLODLevel = keyof typeof TERRAIN_LOD_RESOLUTIONS

const { sin, hypot } = Math

function hash2(x: number, z: number): number {
  const s = sin(x * 127.1 + z * 311.7) * 43758.5453
  return s - Math.floor(s)
}

function vnoise(x: number, z: number): number {
  const xi = Math.floor(x)
  const zi = Math.floor(z)
  const xf = x - xi
  const zf = z - zi
  const u = xf * xf * (3 - 2 * xf)
  const v = zf * zf * (3 - 2 * zf)
  const a = hash2(xi, zi)
  const b = hash2(xi + 1, zi)
  const c = hash2(xi, zi + 1)
  const d = hash2(xi + 1, zi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

function fbm(x: number, z: number, octaves: number): number {
  let sum = 0
  let amp = 0.5
  let fr = 1
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x * fr, z * fr)
    amp *= 0.5
    fr *= 2
  }
  return sum
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** New open-world height field: distinct from the old valley layout. */
export function newWorldHeight(x: number, z: number): number {
  const r = hypot(x, z)
  // Rolling hills plus medium detail.
  let h = (fbm(x * 0.01 + 7.3, z * 0.01 + 2.1, 4) - 0.5) * 26
  h += (fbm(x * 0.045 + 1.7, z * 0.045 + 9.2, 3) - 0.5) * 4
  // Distant ridged mountain ring beyond r=150.
  const ridge = 1 - Math.abs(fbm(x * 0.014 + 3.1, z * 0.014 + 8.8, 3) - 0.5) * 2
  h += smooth(150, 198, r) * (26 + 34 * ridge)
  // Lake basin at (-38, 34), separate from the old valley lake.
  const b = hypot((x + 38) / 46, (z - 34) / 36)
  h -= 9 * (1 - smooth(0.45, 1.02, b))
  h += 1.6 * (1 - smooth(0.9, 1.25, b)) * smooth(0.45, 0.8, b)
  // Flat spawn plateau around (6, -6).
  const p = hypot(x - 6, z + 6)
  h = 4.2 + (h - 4.2) * smooth(12, 30, p)
  // Additional: river tributaries flowing into lake from north
  const river1 = hypot((x + 20) / 20, (z - 20) / 25)
  h -= 2 * (1 - smooth(0.3, 0.7, river1)) * smooth(0.1, 0.5, river1)
  const river2 = hypot((x + 30) / 30, (z - 40) / 30)
  h -= 1.5 * (1 - smooth(0.4, 0.8, river2)) * smooth(0.2, 0.6, river2)
  return h
}

/** PBR-friendly ground color: moss/grass base with noise variation. */
function groundColor(h: number, slope: number, x: number, z: number, c: THREE.Color) {
  const n = vnoise(x * 0.1 + 3.2, z * 0.1 + 2.1)
  // Base grass/moss color
  c.setRGB(0.25 + 0.08 * n, 0.45 + 0.1 * n, 0.18 + 0.05 * n)
  // Slight height-based variation
  if (h > 30) c.lerp(new THREE.Color(0.9, 0.92, 0.96), smooth(30, 50, h) * 0.5)
  // Slight slope-based variation
  if (slope > 0.3) c.lerp(new THREE.Color(0.4, 0.38, 0.33), smooth(0.3, 0.6, slope) * 0.3)
}

/** Water PBR material with wave animation uniform. */
function waterMaterial(yUniform: THREE.Uniform) {
  return new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color(0x1a3e5c) },
      roughness: { value: 0.1 },
      metalness: { value: 0.0 },
      waveTime: yUniform,
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float waveTime;
      uniform vec3 color;
      uniform float roughness;
      uniform float metalness;
      void main() {
        float wave = sin(vUv.y * 10.0 + waveTime * 0.5) * 0.1;
        vec3 waterColor = mix(color, vec3(0.05, 0.1, 0.15), wave);
        gl_FragColor = vec4(waterColor, 0.8);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
  })
}

export function createNewWorld(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  // ========== TERRAIN (PBR-ready) ==========
  const terrain = new Terrain3D(scene, {
    width: WORLD_SIZE,
    depth: WORLD_SIZE,
    resolution: 257,
    heightScale: 1,
  })
  terrain.generateHeightmap(newWorldHeight)

  // Replace vertex colors with per-vertex PBR data (roughness/metalness stored in alpha channel)
  const geometry = terrain.getMesh()?.geometry
  if (geometry?.attributes?.color) {
    const colorAttr = geometry.attributes.color
    const roughnessArr = new Float32Array(colorAttr.count)
    const metalnessArr = new Float32Array(colorAttr.count)
    for (let i = 0; i < colorAttr.count; i++) {
      const h = terrain.getHeightSmooth ? terrain.getHeightSmooth(
        geometry.attributes.position.getX(i) * WORLD_SIZE / 256,
        geometry.attributes.position.getZ(i) * WORLD_SIZE / 256
      ) ?? 0 : 0
      const slope = 0.5 // placeholder slope value
      // Rougher on peaks, smoother in valleys
      roughnessArr[i] = h > 40 ? 0.85 : 0.45 - slope * 0.3
      // More metallic on rock outcrops
      metalnessArr[i] = h > 50 ? 0.6 : 0.05
    }
    // Add roughness and metalness as additional attributes
    geometry.setAttribute(
      'roughness',
      new THREE.BufferAttribute(roughnessArr, 1)
    )
    geometry.setAttribute(
      'metalness',
      new THREE.BufferAttribute(metalnessArr, 1)
    )
    geometry.attributes.position.needsUpdate = true
    geometry.attributes.color.needsUpdate = true
    geometry.attributes.roughness.needsUpdate = true
    geometry.attributes.metalness.needsUpdate = true
  }

  // Create PBR material for terrain using vertex attributes
  const terrainMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.5,
    metalness: 0.05,
  })
  const terrainMesh = terrain.getMesh()
  if (terrainMesh) {
    terrainMesh.material = terrainMaterial
    terrainMesh.castShadow = true
    terrainMesh.receiveShadow = true
  }

  // ========== GROUND HEIGHT FUNCTION ==========
  const ground = (x: number, z: number) => terrain.getHeightSmooth(x, z)

  // ========== SOLID AVOIDANCE ==========
  const avoidance: THREE.Box3[] = []
  const clearSite = () => true

  // ========== LOD TERRRAIN INSTANCES ==========
  const lodTerrainInstances: {
    terrain: Terrain3D
    mesh: THREE.Mesh
    lodLevel: number
  }[] = []

  // Create LOD levels
  const lodResolutions: number[] = [257, 129, 65, 33]
  for (let i = 0; i < lodResolutions.length; i++) {
    const res = lodResolutions[i]
    const lodTerrain = new Terrain3D(scene, {
      width: WORLD_SIZE,
      depth: WORLD_SIZE,
      resolution: res,
      heightScale: 1,
    })
    lodTerrain.generateHeightmap(newWorldHeight)
    lodTerrain.applyVertexColors(groundColor)
    const lodMesh = lodTerrain.getMesh()
    if (lodMesh) {
      lodMesh.material = terrainMaterial // reuse same PBR material
      lodMesh.castShadow = false
      lodMesh.receiveShadow = true
      lodTerrainInstances.push({
        terrain: lodTerrain,
        mesh: lodMesh,
        lodLevel: i,
      })
    }
  }

  // ========== LIGHTING (PBR-compliant) ==========
  const sun = new THREE.DirectionalLight(0xffe4af, 3.5)
  sun.position.set(-70, 60, -95)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, {
    left: -120, right: 120, top: 120, bottom: -120, near: 1, far: 450,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.04
  sun.shadow.bias = -0.0005
  // IBL environment (simple ambient occlusion emulation via hemisphere)
  const hemi = new THREE.HemisphereLight(0xcae8ff, 0x5a7d9e, 1.0)
  scene.add(sun, hemi)

  // ========== SCENE SETTINGS ==========
  scene.background = new THREE.Color(0x87ceeb) // sky blue base
  scene.fog = new THREE.Fog(0x87ceeb, 50, 300)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true

  // ========== WATER PLANE (PBR Shader) ==========
  const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE + 30, WORLD_SIZE + 30).rotateX(-Math.PI / 2)
  const waveTime = new THREE.Uniform(0)
  const waterMat = waterMaterial(waveTime)
  const waterMesh = new THREE.Mesh(waterGeo, waterMat)
  waterMesh.name = 'new_world_water'
  waterMesh.position.y = WATER_LEVEL
  scene.add(waterMesh)

  // Animate water shader uniform
  let t = 0
  const update = (dt: number) => {
    t += dt
    waveTime.value = t
    waterMesh.position.y = WATER_LEVEL + 0.03 * sin(t * 0.6)
  }

  // ========== DISPOSE ==========
  const dispose = () => {
    lodTerrainInstances.forEach(lt => {
      lt.terrain.dispose?.()
      if (lt.mesh.parent) lt.mesh.parent.remove(lt.mesh)
    })
    terrain.dispose?.()
    waterGeo.dispose()
    waterMat.dispose?.()
    if (waterMesh.parent) waterMesh.parent.remove(waterMesh)
    scene.remove(sun, hemi)
  }

  // ========== GRASS SYSTEM ==========
  const grassSystem = new GrassSystem(scene, {
    count: 500,
    area: { center: new THREE.Vector3(6, 0, -6), radius: 30 },
    height: 0.8,
    width: 0.1,
    color: new THREE.Color(0.24, 0.44, 0.18),
    windSpeed: 1.5,
    windStrength: 0.4,
  })

  // ========== PROTONSCATTER ==========
  const protonScatter = new ProtonScatter(scene)
  protonScatter.scatterPreset(
    {
      name: 'forest',
      count: 80,
      radius: 80,
      min_distance: 2,
      models: ['samurai-0', 'beast-1', 'snake-2'],
      scale_range: [0.8, 1.5],
      align_to_normal: true,
    },
    ground
  )

  // ========== SPATIAL GARDENER ==========
  const spatialGardener = new SpatialGardener(scene)
  spatialGardener.paintVegetation(
    'samurai-0',
    40,
    { center: new THREE.Vector3(6, 0, -6), radius: 25 },
    ground,
    { scaleRange: [0.9, 1.3], alignToNormal: true, randomRotation: true }
  )

  // ========== AISYSTEM ==========
  const aiSystem = new AISystem()

  return {
    terrain,
    ground,
    level: WATER_LEVEL,
    avoidance,
    clearSite,
    update,
    waterMesh,
    dispose,
    lodTerrainInstances,
    grassSystem,
    protonScatter,
    spatialGardener,
    aiSystem,
  }
}

export type NewWorld = ReturnType<typeof createNewWorld>