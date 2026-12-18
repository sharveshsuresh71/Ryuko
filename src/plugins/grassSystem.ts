import * as THREE from 'three'
// ============================================================================ // GODOT_GRASS - Grass System (ported from GodotGrass) // Procedural grass tufts with wind animation // ============================================================================
export interface GrassOptions {
count?: number
area?: { center: THREE.Vector3; radius: number }
height?: number
width?: number
color?: THREE.Color
windSpeed?: number
windStrength?: number }
const grassVertexShader = `
varying vec3 vWorldPosition;
varying vec2 vUv;
varying float vWind;
uniform float time;
uniform float windSpeed;
uniform float windStrength;
void main() {
vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
vUv = uv;
// Wind animation based on position and time
float wind = sin(position.x * 0.5 + time * windSpeed) * 0.5 +
cos(position.z * 0.5 + time * windSpeed * 0.8) * 0.5;
vWind = wind * windStrength;
// Bend grass based on wind
vec3 pos = position;
pos.x += sin(time * windSpeed + position.z) * windStrength * 0.1 * (1.0 - position.y / 1.0);
pos.z += cos(time * windSpeed + position.x) * windStrength * 0.05 * (1.0 - position.y / 1.0);
gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`
const grassFragmentShader = `
varying vec3 vWorldPosition;
varying vec2 vUv;
varying float vWind;
uniform vec3 grassColor;
uniform float time;
void main() {
// Grass color with variation
vec3 color = grassColor;
color += vec3(0.1) * sin(vUv.x * 10.0 + time) * 0.3;
color += vec3(-0.1) * cos(vUv.y * 10.0 - time) * 0.3;
// Tip color lighter
float tip = smoothstep(0.7, 1.0, vUv.y);
color = mix(color, color * 1.3, tip);
gl_FragColor = vec4(color, 1.0);
// Alpha test for grass blades
if (gl_FragColor.a < 0.01) discard;
}
`
export class GrassSystem {
private instances: THREE.InstancedMesh | null = null
private options: Required<GrassOptions>
private startTime: number
constructor(private scene: THREE.Scene, options: GrassOptions = {}) {
this.options = {
count: options.count ?? 500,
area: options.area ?? { center: new THREE.Vector3(0, 0, 0), radius: 30 },
height: options.height ?? 0.8,
width: options.width ?? 0.1,
color: options.color ?? new THREE.Color(0.4, 0.6, 0.3),
windSpeed: options.windSpeed ?? 2.0,
windStrength: options.windStrength ?? 0.5,
}
this.createGrass()
this.startTime = performance.now()
}
private createGrass() {
const { count, height, width } = this.options
// Single grass blade geometry
const bladeGeometry = new THREE.PlaneGeometry(width, height, 1, 4)
bladeGeometry.translate(0, height / 2, 0)
bladeGeometry.rotateX(-Math.PI / 2)
const bladeMaterial = new THREE.ShaderMaterial({
vertexShader: grassVertexShader,
fragmentShader: grassFragmentShader,
uniforms: {
time: { value: 0 },
windSpeed: { value: this.options.windSpeed },
windStrength: { value: this.options.windStrength },
grassColor: { value: this.options.color },
},
transparent: true,
side: THREE.DoubleSide,
alphaTest: 0.1,
})
this.instances = new THREE.InstancedMesh(bladeGeometry, bladeMaterial, count)
this.instances.name = 'grass_system'
this.instances.castShadow = false
this.instances.receiveShadow = true
const dummy = new THREE.Object3D()
const { center, radius } = this.options.area
for (let i = 0; i < count; i++) {
const angle = Math.random() * Math.PI * 2
const dist = Math.random() * radius
const x = center.x + Math.cos(angle) * dist
const z = center.z + Math.sin(angle) * dist
const scale = 0.7 + Math.random() * 0.6
dummy.position.set(x, 0, z)
dummy.scale.set(scale, scale, scale)
dummy.rotation.y = Math.random() * Math.PI * 2
dummy.updateMatrix()
this.instances.setMatrixAt(i, dummy.matrix)
}
this.instances.instanceMatrix.needsUpdate = true
this.scene.add(this.instances)
}
getMesh(): THREE.InstancedMesh | null {
return this.instances
}
update() {
if (!this.instances || !(this.instances.material instanceof THREE.ShaderMaterial)) return
const elapsed = (performance.now() - this.startTime) / 1000
this.instances.material.uniforms.time.value = elapsed
}
setWindStrength(s: number) {
if (this.instances && this.instances.material instanceof THREE.ShaderMaterial) {
this.instances.material.uniforms.windStrength.value = s
}
}
dispose() {
if (this.instances) {
this.instances.geometry.dispose()
if (this.instances.material) {
if (Array.isArray(this.instances.material)) {
this.instances.material.forEach(m => m.dispose())
} else {
this.instances.material.dispose()
}
}
this.scene.remove(this.instances)
}
} }
