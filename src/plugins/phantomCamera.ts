import * as THREE from 'three'
// ============================================================================ // PHANTOM_CAMERA - Cinematic Camera System (ported from Godot plugin) // Camera shake, dead zone tracking, smoothing, noise // ============================================================================
export interface PhantomCameraOptions {
enabled?: boolean
shakeIntensity?: number
shakeDuration?: number
deadZone?: { x: number; y: number }
smoothing?: number
offset?: THREE.Vector3
follow?: boolean }
export class CameraNoise {
private time = 0
private seed: number
private amplitude: number
private frequency: number
constructor(amplitude = 0.1, frequency = 10, seed = 1337) {
this.amplitude = amplitude
this.frequency = frequency
this.seed = seed
}
private hash(n: number): number {
n = (n << 13) ^ n
return (n * (n * n * 15731 + 789221) + 1376312589) & 0x7fffffff
}
private noise(x: number): number {
const x0 = Math.floor(x)
const x1 = x0 + 1
const v0 = this.hash(x0 + this.seed)
const v1 = this.hash(x1 + this.seed)
const t = x - x0
return v0 * (1 - t) + v1 * t
}
update(dt: number): { x: number; y: number; z: number } {
this.time += dt * this.frequency
return {
x: this.noise(this.time) * this.amplitude,
y: this.noise(this.time + 100) * this.amplitude,
z: this.noise(this.time + 200) * this.amplitude,
}
}
setAmplitude(amp: number) { this.amplitude = amp } }
export class CameraShake {
private intensity = 0
private decay = 5
private duration = 0
private elapsed = 0
private seed = 1337
private next(): number {
this.seed = (this.seed * 16807) % 2147483647
return (this.seed - 1) / 2147483646
}
trigger(intensity: number, duration: number, decay: number = 5) {
this.intensity = intensity
this.duration = duration
this.decay = decay
this.elapsed = 0
}
update(dt: number): { x: number; y: number; z: number } {
if (this.intensity <= 0) return { x: 0, y: 0, z: 0 }
this.elapsed += dt
const t = this.elapsed / this.duration
if (t >= 1) {
this.intensity = 0
return { x: 0, y: 0, z: 0 }
}
const falloff = 1 - t
const currentIntensity = this.intensity * falloff * Math.exp(-this.decay * t)
return {
x: (this.next() - 0.5) * 2 * currentIntensity,
y: (this.next() - 0.5) * 2 * currentIntensity,
z: (this.next() - 0.5) * 2 * currentIntensity,
}
} }
export class DeadZoneCamera {
private camera: THREE.Camera
private target: THREE.Object3D
private deadZone: { x: number; y: number }
private smoothing: number
private offset: THREE.Vector3
constructor(
camera: THREE.Camera,
target: THREE.Object3D,
options: { deadZone?: { x: number; y: number }; smoothing?: number; offset?: THREE.Vector3 } = {}
) {
this.camera = camera
this.target = target
this.deadZone = options.deadZone ?? { x: 0.5, y: 0.3 }
this.smoothing = options.smoothing ?? 5
this.offset = options.offset ?? new THREE.Vector3(0, 1.5, 3)
}
update(dt: number) {
if (!this.camera || !this.target) return
const targetPos = this.target.position.clone()
targetPos.y += this.offset.y
const targetQuat = this.target.quaternion.clone()
const rotatedOffset = this.offset.clone().applyQuaternion(targetQuat)
const desiredPos = targetPos.clone().add(rotatedOffset)
const camPos = this.camera.position.clone()
const diff = desiredPos.clone().sub(camPos)
const dx = Math.abs(diff.x)
const dz = Math.abs(diff.z)
if (dx > this.deadZone.x || dz > this.deadZone.y) {
const t = 1 - Math.exp(-this.smoothing * dt)
this.camera.position.lerp(desiredPos, t)
}
const lookTarget = this.target.position.clone()
lookTarget.y += 1.0
this.camera.lookAt(lookTarget)
}
setDeadZone(x: number, y: number) {
this.deadZone = { x, y }
} }
export class PhantomCamera {
private camera: THREE.Camera
private target: THREE.Object3D | null = null
private noise: CameraNoise
private deadZone: DeadZoneCamera | null = null
private shake: CameraShake
private options: Required<PhantomCameraOptions>
private basePosition: THREE.Vector3
constructor(camera: THREE.Camera, options: PhantomCameraOptions = {}) {
this.camera = camera
this.basePosition = camera.position.clone()
this.options = {
enabled: options.enabled ?? true,
shakeIntensity: options.shakeIntensity ?? 0.2,
shakeDuration: options.shakeDuration ?? 0.5,
deadZone: options.deadZone ?? { x: 0.5, y: 0.3 },
smoothing: options.smoothing ?? 5,
offset: options.offset ?? new THREE.Vector3(0, 1.5, 3),
follow: options.follow ?? false,
}
this.noise = new CameraNoise(0.02, 15)
this.shake = new CameraShake()
}
setTarget(target: THREE.Object3D) {
this.target = target
this.deadZone = new DeadZoneCamera(this.camera, target, {
deadZone: this.options.deadZone,
smoothing: this.options.smoothing,
offset: this.options.offset,
})
}
shakeCamera(intensity?: number, duration?: number) {
this.shake.trigger(intensity ?? this.options.shakeIntensity, duration ?? this.options.shakeDuration)
}
update(dt: number) {
if (!this.options.enabled) return
// Dead-zone follow is opt-in: when disabled the host controller owns the camera
// transform and this system only contributes additive shake.
if (this.options.follow && this.deadZone && this.target) {
this.deadZone.update(dt)
} else if (this.options.follow) {
const n = this.noise.update(dt)
this.camera.position.x += n.x
this.camera.position.y += n.y
this.camera.position.z += n.z
if (this.target) {
this.camera.lookAt(this.target.position)
}
}
const s = this.shake.update(dt)
this.camera.position.x += s.x
this.camera.position.y += s.y
this.camera.position.z += s.z
}
setEnabled(enabled: boolean) {
this.options.enabled = enabled
}
setNoise(amplitude: number, frequency: number) {
this.noise = new CameraNoise(amplitude, frequency)
}
reset() {
this.camera.position.copy(this.basePosition)
this.shake = new CameraShake()
this.noise = new CameraNoise(0.02, 15)
} }
