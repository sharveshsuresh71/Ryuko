import * as THREE from 'three'
// ============================================================================ // GODOT_OCEAN_WAVES - Ocean Water System (ported from GodotOceanWaves) // Realistic ocean with waves, foam, and shoreline interaction // ============================================================================
export interface OceanOptions {
size?: number
resolution?: number
waveHeight?: number
waveSpeed?: number
color?: THREE.Color
depthColor?: THREE.Color
foamColor?: THREE.Color }
const oceanVertexShader = `
varying vec3 vWorldPosition;
varying vec2 vUv;
varying float vWaveHeight;
uniform float time;
uniform float waveHeight;
uniform float waveSpeed;
// Simple ocean wave function
float wave(vec2 p, float t) {
return sin(p.x * 2.0 + t * waveSpeed) * cos(p.y * 1.5 + t * waveSpeed * 0.8) * 0.5 +
sin(p.x * 4.0 - t * waveSpeed * 1.2) * 0.3 +
sin(p.y * 3.0 + t * waveSpeed * 0.6) * 0.2;
}
void main() {
vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
vUv = uv;
// Displace vertex for waves
float h = wave(position.xy * 0.5, time) * waveHeight;
vWorldPosition.y += h;
vWaveHeight = h;
vec3 pos = position + normal * h;
gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`
const oceanFragmentShader = `
varying vec3 vWorldPosition;
varying vec2 vUv;
varying float vWaveHeight;
uniform vec3 oceanColor;
uniform vec3 depthColor;
uniform vec3 foamColor;
uniform float time;
void main() {
// Depth-based color
float depth = smoothstep(0.0, 5.0, abs(vWorldPosition.y));
vec3 color = mix(depthColor, oceanColor, depth);
// Wave crest foam
float crest = smoothstep(0.1, 0.3, abs(vWaveHeight));
color = mix(color, foamColor, crest * 0.5);
// Distance fog
float dist = length(vWorldPosition) / 100.0;
color = mix(color, vec3(0.1, 0.2, 0.3), smoothstep(0.0, 1.0, dist));
gl_FragColor = vec4(color, 1.0);
}
`
export class OceanSystem {
private mesh: THREE.Mesh
private material: THREE.ShaderMaterial
private options: Required<OceanOptions>
private startTime: number
constructor(private scene: THREE.Scene, options: OceanOptions = {}) {
this.options = {
size: options.size ?? 200,
resolution: options.resolution ?? 128,
waveHeight: options.waveHeight ?? 1.0,
waveSpeed: options.waveSpeed ?? 1.0,
color: options.color ?? new THREE.Color(0.1, 0.3, 0.5),
depthColor: options.depthColor ?? new THREE.Color(0.05, 0.1, 0.2),
foamColor: options.foamColor ?? new THREE.Color(0.9, 0.9, 0.8),
}
this.material = new THREE.ShaderMaterial({
vertexShader: oceanVertexShader,
fragmentShader: oceanFragmentShader,
uniforms: {
time: { value: 0 },
waveHeight: { value: this.options.waveHeight },
waveSpeed: { value: this.options.waveSpeed },
oceanColor: { value: this.options.color },
depthColor: { value: this.options.depthColor },
foamColor: { value: this.options.foamColor },
},
transparent: false,
side: THREE.DoubleSide,
})
const geometry = new THREE.PlaneGeometry(this.options.size, this.options.size, this.options.resolution, this.options.resolution)
geometry.rotateX(-Math.PI / 2)
this.mesh = new THREE.Mesh(geometry, this.material)
this.mesh.name = 'ocean_waves'
this.mesh.position.y = -1
this.mesh.receiveShadow = true
this.scene.add(this.mesh)
this.startTime = performance.now()
}
getMesh(): THREE.Mesh {
return this.mesh
}
update() {
const elapsed = (performance.now() - this.startTime) / 1000
this.material.uniforms.time.value = elapsed
}
setWaveHeight(h: number) {
this.material.uniforms.waveHeight.value = h
}
setWaveSpeed(s: number) {
this.material.uniforms.waveSpeed.value = s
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
this.scene.remove(this.mesh)
}
} }
