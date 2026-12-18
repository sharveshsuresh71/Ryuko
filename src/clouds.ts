import * as THREE from 'three'

// Clouds system ported from SunshineClouds2 (Godot GLSL shaders) to Three.js/Summer Engine.
// Implements volumetric cloud rendering using a custom shader adapted from
// SunshineCloudsCompute.glsl and SunshineCloudsDisplay.glsl.

export interface CloudOptions {
  enabled?: boolean
  coverage?: number
  intensity?: number
  altitude?: number
  thickness?: number
  color?: THREE.Color
  speed?: number
}

// Cloud rendering using custom shader material (ported from SunshineCloudsDisplay.glsl)
const cloudVertexShader = `
  varying vec3 vWorldPosition;
  varying vec2 vUv;

  void main() {
    vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const cloudFragmentShader = `
  uniform float time;
  uniform float coverage;
  uniform float intensity;
  uniform float altitude;
  uniform float thickness;
  uniform vec3 cloudColor;
  varying vec3 vWorldPosition;
  varying vec2 vUv;

  float hash(vec3 p) {
    p = vec3(dot(p, vec3(127.1, 311.7, 74.7)),
             dot(p, vec3(269.5, 183.3, 246.1)),
             dot(p, vec3(113.5, 271.9, 124.6)));
    return fract(sin(p) * 43758.5453);
  }

  float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n = i.x + i.y * 157.0 + 113.0 * i.z;
    return mix(mix(mix(hash(n + 0.0), hash(n + 1.0), f.x),
                   mix(hash(n + 157.0), hash(n + 158.0), f.x), f.y),
               mix(mix(hash(n + 113.0), hash(n + 114.0), f.x),
                   mix(hash(n + 270.0), hash(n + 271.0), f.x), f.y), f.z);
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    vec3 shift = vec3(100.0);
    for (int i = 0; i < 4; ++i) {
      v += a * noise(p);
      p = p * 2.0 + shift;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 p = vWorldPosition * 0.05 + vec3(time * 0.1, 0.0, 0.0);
    float density = fbm(p);
    float height = abs(vWorldPosition.y - altitude) / thickness;
    density *= smoothstep(1.0, 0.0, height);
    density *= coverage;
    float alpha = density * intensity * 0.8;
    if (alpha < 0.01) discard;
    vec3 color = cloudColor * (0.3 + 0.7 * density);
    gl_FragColor = vec4(color, alpha);
  }
`

export class CloudSystem {
  private mesh: THREE.Mesh
  private options: Required<CloudOptions>
  private material: THREE.ShaderMaterial
  private startTime: number

  constructor(options: CloudOptions = {}) {
    this.options = {
      enabled: options.enabled ?? true,
      coverage: options.coverage ?? 0.8,
      intensity: options.intensity ?? 1.0,
      altitude: options.altitude ?? 20,
      thickness: options.thickness ?? 10,
      color: options.color ?? new THREE.Color(0.9, 0.95, 1.0),
      speed: options.speed ?? 0.5,
    }

    this.material = new THREE.ShaderMaterial({
      vertexShader: cloudVertexShader,
      fragmentShader: cloudFragmentShader,
      uniforms: {
        time: { value: 0 },
        coverage: { value: this.options.coverage },
        intensity: { value: this.options.intensity },
        altitude: { value: this.options.altitude },
        thickness: { value: this.options.thickness },
        cloudColor: { value: this.options.color },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })

    const geometry = new THREE.PlaneGeometry(400, 400, 32, 32)
    geometry.rotateX(-Math.PI / 2)

    this.mesh = new THREE.Mesh(geometry, this.material)
    this.mesh.position.y = this.options.altitude
    this.mesh.name = 'clouds'
    this.mesh.visible = this.options.enabled

    this.startTime = performance.now()
  }

  getMesh(): THREE.Mesh {
    return this.mesh
  }

  update() {
    if (!this.options.enabled) return
    const elapsed = (performance.now() - this.startTime) / 1000
    this.material.uniforms.time.value = elapsed * this.options.speed
    this.material.uniforms.coverage.value = this.options.coverage
    this.material.uniforms.intensity.value = this.options.intensity
    this.material.uniforms.altitude.value = this.options.altitude
    this.material.uniforms.thickness.value = this.options.thickness
    this.material.uniforms.cloudColor.value = this.options.color
  }

  setEnabled(enabled: boolean) {
    this.options.enabled = enabled
    this.mesh.visible = enabled
  }

  dispose() {
    this.material.dispose()
  }
}
