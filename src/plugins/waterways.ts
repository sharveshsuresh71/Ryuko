// @ts-nocheck
import * as THREE from 'three'
// ============================================================================ // WATERWAYS - River Generation (ported from Godot plugin) // River meshes with flow and foam maps based on bezier curves // ============================================================================
export interface RiverPoint {
x: number
z: number
width: number
height: number }
export interface WaterwayOptions {
color?: THREE.Color
flowSpeed?: number
foamIntensity?: number }
const waterVertexShader = `
varying vec3 vWorldPosition;
varying vec2 vUv;
varying float vFlow;
uniform float time;
uniform float flowSpeed;
void main() {
vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
vUv = uv;
vFlow = uv.x * flowSpeed + time;
gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`
const waterFragmentShader = `
varying vec3 vWorldPosition;
varying vec2 vUv;
varying float vFlow;
uniform vec3 waterColor;
uniform float foamIntensity;
uniform float time;
float hash(vec2 p) {
p = fract(p * vec2(123.34, 456.21));
p += dot(p, p + 45.32);
return fract(p.x * p.y);
}
float noise(vec2 p) {
vec2 i = floor(p);
vec2 f = fract(p);
f = f * f * (3.0 - 2.0 * f);
float a = hash(i);
float b = hash(i + vec2(1.0, 0.0));
float c = hash(i + vec2(0.0, 1.0));
float d = hash(i + vec2(1.0, 1.0));
return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
float flow = vFlow * 2.0;
float foam = noise(vec2(vFlow * 0.5, time * 0.5)) * foamIntensity;
float depth = smoothstep(0.0, 1.0, vUv.y);
vec3 color = mix(waterColor, vec3(0.1, 0.3, 0.5), depth);
color += vec3(foam * 0.3);
color += vec3(0.05) * sin(flow * 10.0 + vUv.y * 20.0);
float alpha = 0.85 + foam * 0.15;
gl_FragColor = vec4(color, alpha);
}
`
export class WaterwaySystem {
private mesh: THREE.Mesh | null = null
private options: Required<WaterwayOptions>
constructor(options: WaterwayOptions = {}) {
this.options = {
color: options.color ?? new THREE.Color(0.1, 0.3, 0.5),
flowSpeed: options.flowSpeed ?? 1.0,
foamIntensity: options.foamIntensity ?? 0.5,
}
}
createRiver(points: THREE.Vector3[], width: number = 4, segments: number = 32): THREE.Mesh | null {
if (points.length < 2) return null
const shape = new THREE.Shape()
const halfWidth = width / 2
// Create a ribbon shape along the river path
for (let i = 0; i <= segments; i++) {
const t = i / segments
const p1 = points[Math.floor(t * (points.length - 1))]
const p2 = points[Math.min(Math.floor(t * (points.length - 1)) + 1, points.length - 1)]
const dir = new THREE.Vector3().subVectors(p2, p1).normalize()
const perp = new THREE.Vector3(-dir.z, 0, dir.x)
const left = p1.clone().add(perp.multiplyScalar(halfWidth))
const right = p1.clone().add(perp.multiplyScalar(-halfWidth))
if (i === 0) {
shape.moveTo(left.x, left.z)
}
shape.lineTo(left.x, left.z)
}
// Close shape
for (let i = segments; i >= 0; i--) {
const t = i / segments
const p1 = points[Math.floor(t * (points.length - 1))]
const p2 = points[Math.min(Math.floor(t * (points.length - 1)) + 1, points.length - 1)]
const dir = new THREE.Vector3().subVectors(p2, p1).normalize()
const perp = new THREE.Vector3(-dir.z, 0, dir.x)
const right = p1.clone().add(perp.multiplyScalar(-halfWidth))
shape.lineTo(right.x, right.z)
}
const extrudeSettings = {
depth: 0.1,
bevelEnabled: false,
}
const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings)
geometry.rotateX(-Math.PI / 2)
const material = new THREE.ShaderMaterial({
vertexShader: waterVertexShader,
fragmentShader: waterFragmentShader,
uniforms: {
time: { value: 0 },
flowSpeed: { value: this.options.flowSpeed },
waterColor: { value: this.options.color },
foamIntensity: { value: this.options.foamIntensity },
},
transparent: true,
side: THREE.DoubleSide,
})
const mesh = new THREE.Mesh(geometry, material)
mesh.name = 'waterway_river'
mesh.castShadow = false
mesh.receiveShadow = true
this.mesh = mesh
return mesh
}
getMesh(): THREE.Mesh | null {
return this.mesh
}
update(dt: number) {
if (!this.mesh || !(this.mesh.material instanceof THREE.ShaderMaterial)) return
this.mesh.material.uniforms.time.value += dt * this.options.flowSpeed
}
dispose() {
if (this.mesh) {
this.mesh.geometry.dispose()
if (this.mesh.material) {
if (Array.isArray(this.mesh.material)) {
this.mesh.material.forEach(m => m.dispose())
} else {
this.mesh.material.dispose()
}
}
}
} }
