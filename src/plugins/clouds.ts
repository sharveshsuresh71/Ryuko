import * as THREE from 'three'
// ============================================================================ // SUNSHINE_CLOUDS2 - Volumetric Clouds (ported from Godot plugin) // Compositor-based 3D volumetric cloud system // ============================================================================
export interface CloudOptions {
enabled?: boolean
coverage?: number
intensity?: number
altitude?: number
thickness?: number
color?: THREE.Color
speed?: number }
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
p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
p *= 17.0;
return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 p) {
vec3 i = floor(p);
vec3 f = fract(p);
f = f * f * (3.0 - 2.0 * f);
return mix(mix(mix(hash(i + vec3(0.0, 0.0, 0.0)), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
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
this.mesh.name = 'sunshine_clouds'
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
} }
