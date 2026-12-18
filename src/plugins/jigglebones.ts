import * as THREE from 'three'
// ============================================================================ // JIGGLEBONES - Automatic Bone Physics (ported from Godot plugin) // Bones that automatically jiggle and wobble when they move // ============================================================================
export interface JiggleBoneSettings {
stiffness: number
damping: number
gravity: number
maxAngle: number
axis: 'x' | 'y' | 'z' }
export class JiggleBone {
private bone: THREE.Bone
private settings: JiggleBoneSettings
private currentAngle: number = 0
private currentVelocity: number = 0
private restPosition: THREE.Vector3
constructor(bone: THREE.Bone, settings: JiggleBoneSettings) {
this.bone = bone
this.settings = settings
this.restPosition = bone.position.clone()
}
update(dt: number, parentVelocity: THREE.Vector3) {
const { stiffness, damping, gravity, maxAngle } = this.settings
// Calculate target angle based on parent movement
const speed = parentVelocity.length()
const targetAngle = Math.min(speed * 0.5, maxAngle)
// Spring physics
const angleDiff = targetAngle - this.currentAngle
const acceleration = angleDiff * stiffness - this.currentVelocity * damping
this.currentVelocity += acceleration * dt
this.currentAngle += this.currentVelocity * dt
// Clamp angle
this.currentAngle = Math.max(-maxAngle, Math.min(maxAngle, this.currentAngle))
// Apply gravity (constant downward pull)
const gravityAngle = Math.min(gravity * dt * 0.5, maxAngle * 0.3)
// Apply rotation to bone based on axis
const boneAxis = this.settings.axis === 'x' ? 'x' : this.settings.axis === 'y' ? 'y' : 'z'
// Reset to rest then apply jiggle
this.bone.position.copy(this.restPosition)
// Apply rotation around the specified axis
const euler = new THREE.Euler()
if (boneAxis === 'x') euler.set(this.currentAngle + gravityAngle, 0, 0)
else if (boneAxis === 'y') euler.set(0, this.currentAngle + gravityAngle, 0)
else euler.set(0, 0, this.currentAngle + gravityAngle)
this.bone.quaternion.setFromEuler(euler)
this.bone.position.add(new THREE.Vector3(0, -gravityAngle * 0.1, 0))
}
reset() {
this.currentAngle = 0
this.currentVelocity = 0
this.bone.position.copy(this.restPosition)
this.bone.quaternion.identity()
} }
export class JiggleBoneSystem {
private bones: JiggleBone[] = []
private tempVec = new THREE.Vector3()
addBone(bone: THREE.Bone, settings: JiggleBoneSettings) {
const jb = new JiggleBone(bone, settings)
this.bones.push(jb)
return jb
}
update(dt: number, rootVelocity: THREE.Vector3) {
this.tempVec.copy(rootVelocity)
for (const bone of this.bones) {
bone.update(dt, this.tempVec)
}
}
resetAll() {
for (const bone of this.bones) {
bone.reset()
}
}
getBoneCount(): number {
return this.bones.length
} }
export const jiggleBoneSystem = new JiggleBoneSystem()
