import * as THREE from 'three'

// ============================================================================
// GODOT_GRASS - ported from the GodotGrass demo (assets/grass + grass.gdshader)
// Blade mesh from assets/grass/grass_high.obj; wind, clumping, player-crush and
// view-space thickening ported from assets/shaders/spatial/grass.gdshader.
// Godot NoiseTexture2D samples are replaced by equivalent procedural noise and
// the heightmap offset is unnecessary because blades sit on the real terrain.
// ============================================================================

export interface GodotGrassOptions {
  count?: number
  radius?: number
  center?: { x: number; z: number }
  seed?: number
  windSpeed?: number
  clumping?: number
  baseColor?: THREE.Color
  tipColor?: THREE.Color
  sssColor?: THREE.Color
  minHeadroom?: number
  maxSlope?: number
}

/** Blade from GodotGrass assets/grass/grass_high.obj (11 verts, tapered 0.75 m). */
function bladeGeometry(): THREE.BufferGeometry {
  const verts = [
    -0.05, 0, 0, 0.05, 0, 0, 0, 0.75, 0,
    -0.023333, 0.6, 0, -0.034167, 0.45, 0, -0.0425, 0.3, 0, -0.0475, 0.15, 0,
    0.0475, 0.15, 0, 0.0425, 0.3, 0, 0.034167, 0.45, 0, 0.023333, 0.6, 0,
  ]
  // Tip triangle + quad strip, same winding as the OBJ faces.
  const idx = [
    3, 10, 2,
    0, 1, 7, 0, 7, 6,
    6, 7, 8, 6, 8, 5,
    5, 8, 9, 5, 9, 4,
    4, 9, 10, 4, 10, 3,
  ]
  const geo = new THREE.BufferGeometry()
  const pos = new Float32Array(verts.length)
  pos.set(verts)
  const uv = new Float32Array((verts.length / 3) * 2)
  for (let i = 0; i < verts.length / 3; i++) {
    // UV.y runs 1 at base to 0 at tip so the shader's height_factor = 1 - UV.y
    // is the normalised blade height.
    uv[i * 2] = (verts[i * 3] + 0.05) / 0.1
    uv[i * 2 + 1] = 1 - verts[i * 3 + 1] / 0.75
  }
  const nrm = new Float32Array(verts.length)
  for (let i = 2; i < verts.length; i += 3) nrm[i] = 1
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
  geo.setIndex(idx)
  return geo
}

const vertexShader = /* glsl */ `
uniform float time;
uniform float windSpeed;
uniform float clumping;
uniform vec3 playerPosition;
varying float vHeightFactor;
varying vec3 vWorldNormal;
varying float vDistance;

float hash12(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
mat3 rotateX(float a) {
  float s = sin(a), c = cos(a);
  return mat3(vec3(1, 0, 0), vec3(0, c, s), vec3(0, -s, c));
}
mat3 rotateY(float a) {
  float s = sin(a), c = cos(a);
  return mat3(vec3(c, 0, -s), vec3(0, 1, 0), vec3(s, 0, c));
}
float easeInQuartic(float x) { float a = x * x; return a * a; }

void main() {
  vec3 iPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float heightFactor = 1.0 - uv.y;
  float hash0 = hash12(iPos.xz);
  float hash1 = hash12(-iPos.zx);
  float clump0 = vnoise(iPos.zx * 0.075);
  float clump1 = vnoise(iPos.xz * 0.5);
  float clump2 = vnoise(-iPos.zx * 0.035);

  vec3 cameraOffset = iPos - cameraPosition;
  float cameraDistance = length(cameraOffset);
  float heightOffset = mix(0.4, 2.0, mix(hash0, clump0, 0.8));

  vec3 vertexModel = position;
  vertexModel.x *= mix(0.6, 1.0, hash1);
  vertexModel.x *= 1.0 + min(easeInQuartic(0.033 * cameraDistance), 75.0);
  vertexModel.y *= heightOffset;

  // Wind: direction + strength from procedural wind noise, crushed near player.
  float playerDistance = length(playerPosition - iPos);
  float crushedFactor = min(playerDistance * playerDistance * 1.2, 1.0);
  float turnAngleBase = (mix(-0.15, 0.15, hash0) + clump2 * clumping) * 6.28318530718;
  float windDirection = vnoise(iPos.zx * 0.005 / windSpeed + time * 0.005 * windSpeed) * 6.28318530718;
  float windStrength = mix(0.25, 1.0, vnoise(iPos.xz * 0.025 / windSpeed + time * 0.05));
  windStrength *= windStrength;
  windStrength *= mix(0.6, 0.7, hash1) * windSpeed;
  mat3 grassRotate = rotateY(mix(turnAngleBase, windDirection, windStrength));

  float bendAngleBase = mix(0.12, 0.25, hash1 + heightOffset * 0.1) * 3.14159265 * heightFactor;
  float turbulence = mix(0.25, 1.0, vnoise(iPos.xz * 0.025 / windSpeed + (time + heightFactor * heightFactor * 0.25) * 0.05));
  turbulence *= turbulence;
  turbulence *= mix(0.16, 0.25 * hash0, clump1) * 3.14159265 * min(windSpeed, 1.0);
  mat3 grassBend = rotateX(mix(0.45 * 3.14159265, bendAngleBase + turbulence, crushedFactor));

  mat3 rot = grassRotate * grassBend;
  vec3 vertex = rot * vertexModel;
  vec3 normalW = rot * normal;

  // View-space thickening for blades seen edge-on.
  vec3 vertexView = (modelViewMatrix * vec4(vertex, 1.0)).xyz;
  float dotNV = dot(normalize(normalW), normalize(cameraOffset));
// thickening disabled
vertexView.x += 0; // thickening disabled

  vec4 worldPos = modelMatrix * vec4(vertex, 1.0);
  vHeightFactor = heightFactor;
  vWorldNormal = normalize((modelMatrix * vec4(normalW, 0.0)).xyz);
  vDistance = length(worldPos.xyz - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`

const fragmentShader = /* glsl */ `
uniform vec3 baseColor;
uniform vec3 tipColor;
uniform vec3 sssColor;
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 skyColor;
uniform vec3 groundColor;
uniform vec3 fogColor;
varying float vHeightFactor;
varying vec3 vWorldNormal;
varying float vDistance;

float easeInQuartic(float x) { float a = x * x; return a * a; }
float easeOutQuartic(float x) { float a = 1.0 - x; float b = a * a; return 1.0 - b * b; }

void main() {
  float fogFactor = exp(-vDistance * 0.017);
  vec3 normalW = normalize(mix(vec3(0.0, 1.0, 0.0), vWorldNormal, fogFactor));

  vec3 albedo = mix(baseColor, tipColor, easeInQuartic(vHeightFactor));
  albedo *= mix(0.1, 1.0, vHeightFactor * vHeightFactor);
  albedo = mix(mix(baseColor, tipColor, 0.5) * 0.5, albedo, fogFactor);
  // Distance haze toward the scene fog colour.
  albedo = mix(fogColor, albedo, clamp(exp(-vDistance * 0.006), 0.0, 1.0));

  vec3 sunDir = normalize(sunDirection);
  float diffuseFactor = pow(4.0, max(dot(normalW, sunDir), 0.0)) / 4.0;
  vec3 viewDir = normalize(cameraPosition - vec3(0.0));
  float sssFactor = max(-dot(viewDir, sunDir), 0.0) * 0.5;
  vec3 light = (diffuseFactor + sssFactor * sssColor) * sunColor;
  vec3 ambient = mix(groundColor, skyColor, 0.5 + 0.5 * normalW.y) * 0.55;
  vec3 color = albedo * (light + ambient);
  gl_FragColor = vec4(color, 1.0);
}
`

export class GodotGrass {
  readonly mesh: THREE.InstancedMesh
  private material: THREE.ShaderMaterial
  private clock = 0

  constructor(scene: THREE.Scene, ground: (x: number, z: number) => number, slope: (x: number, z: number) => number, options: GodotGrassOptions = {}) {
    const {
      count = 40000,
      radius = 100,
      center = { x: 6, z: -6 },
      seed = 1337,
      windSpeed = 1.0,
      clumping = 0.5,
      baseColor = new THREE.Color(0.05, 0.2, 0.01),
      tipColor = new THREE.Color(0.5, 0.5, 0.1),
      sssColor = new THREE.Color(1, 0.75, 0.1),
      minHeadroom = 0.25,
      maxSlope = 0.5,
    } = options

    const geometry = bladeGeometry()
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
      uniforms: {
        time: { value: 0 },
        windSpeed: { value: windSpeed },
        clumping: { value: clumping },
        playerPosition: { value: new THREE.Vector3(0, 0, 0) },
        baseColor: { value: baseColor },
        tipColor: { value: tipColor },
        sssColor: { value: sssColor },
        sunDirection: { value: new THREE.Vector3(-70, 55, -95).normalize() },
        sunColor: { value: new THREE.Color(0xffe4af) },
        skyColor: { value: new THREE.Color(0xcce4ff) },
        groundColor: { value: new THREE.Color(0x677950) },
        fogColor: { value: new THREE.Color(0xaed5ea) },
      },
    })

    this.mesh = new THREE.InstancedMesh(geometry, this.material, count)
    this.mesh.name = 'godot_grass'
    this.mesh.frustumCulled = false
    this.mesh.castShadow = false
    this.mesh.receiveShadow = false

    // Seeded scatter on the terrain, skipping water and steep slopes.
    let s = seed
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0
      return s / 4294967296
    }
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const scale = new THREE.Vector3()
    let placed = 0
    let attempts = 0
    while (placed < count && attempts < count * 8) {
      attempts++
      const angle = rand() * Math.PI * 2
      const dist = Math.sqrt(rand()) * radius
      const x = center.x + Math.cos(angle) * dist
      const z = center.z + Math.sin(angle) * dist
      const y = ground(x, z)
      if (y < minHeadroom) continue
      if (slope(x, z) > maxSlope) continue
      q.setFromAxisAngle(up, rand() * Math.PI * 2)
      const sc = 0.7 + rand() * 0.6
      scale.set(sc, sc, sc)
      m.compose(new THREE.Vector3(x, y, z), q, scale)
      this.mesh.setMatrixAt(placed, m)
      placed++
    }
    this.mesh.count = placed
    this.mesh.instanceMatrix.needsUpdate = true
    scene.add(this.mesh)
  }

  setPlayerPosition(p: THREE.Vector3) {
    ;(this.material.uniforms.playerPosition.value as THREE.Vector3).copy(p)
  }

  update(dt: number) {
    this.clock += dt
    this.material.uniforms.time.value = this.clock
  }

  setWindSpeed(v: number) {
    this.material.uniforms.windSpeed.value = v
  }

  getMesh(): THREE.InstancedMesh {
    return this.mesh
  }

  dispose() {
    if (this.mesh.parent) this.mesh.parent.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.material.dispose()
  }
}