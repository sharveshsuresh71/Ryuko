// @ts-nocheck
import * as THREE from 'three'
// ============================================================================ // BONEYARD - Skeletal Animation & Bone Tools (ported from boneyard) // Bone manipulation, skeleton tools, animation retargeting // ============================================================================
export interface BoneInfo {
name: string
parent: string | null
position: THREE.Vector3
rotation: THREE.Quaternion
scale: THREE.Vector3
children: string[] }
export interface SkeletonInfo {
name: string
bones: BoneInfo[]
rootBone: string }
export class BoneTool {
private skeleton: THREE.Skeleton | null = null
private bones: Map<string, THREE.Bone> = new Map()
constructor(skeleton: THREE.Skeleton) {
this.skeleton = skeleton
this.indexBones()
}
private indexBones() {
if (!this.skeleton) return
this.bones.clear()
this.skeleton.bones.forEach(bone => {
this.bones.set(bone.name, bone)
})
}
/**    * Get a bone by name    */
getBone(name: string): THREE.Bone | undefined {
return this.bones.get(name)
}
/**    * Get all bones    */
getAllBones(): THREE.Bone[] {
return Array.from(this.bones.values())
}
/**    * Get bone info    */
getBoneInfo(name: string): BoneInfo | undefined {
const bone = this.bones.get(name)
if (!bone) return undefined
const parent = bone.parent as THREE.Bone
const parentName = parent ? parent.name : null
return {
name: bone.name,
parent: parentName,
position: bone.position.clone(),
rotation: bone.quaternion.clone(),
scale: bone.scale.clone(),
children: bone.children.map(c => (c as THREE.Bone).name),
}
}
/**    * Get all bone info    */
getAllBoneInfo(): BoneInfo[] {
return this.getAllBones().map(b => this.getBoneInfo(b.name)!)
}
/**    * Set bone position (local)    */
setBonePosition(name: string, position: THREE.Vector3): boolean {
const bone = this.bones.get(name)
if (!bone) return false
bone.position.copy(position)
return true
}
/**    * Set bone rotation (local)    */
setBoneRotation(name: string, rotation: THREE.Quaternion): boolean {
const bone = this.bones.get(name)
if (!bone) return false
bone.quaternion.copy(rotation)
return true
}
/**    * Set bone scale (local)    */
setBoneScale(name: string, scale: THREE.Vector3): boolean {
const bone = this.bones.get(name)
if (!bone) return false
bone.scale.copy(scale)
return true
}
/**    * Set bone transform from world position    */
setBoneWorldPosition(name: string, worldPos: THREE.Vector3): boolean {
const bone = this.bones.get(name)
if (!bone) return false
// Convert world position to local
const parent = bone.parent as THREE.Bone
const parentWorldPos = parent ? new THREE.Vector3().setFromMatrixPosition(parent.matrixWorld) : new THREE.Vector3(0, 0, 0)
const localPos = worldPos.clone().sub(parentWorldPos)
// Apply parent rotation inverse
if (parent) {
const invRot = new THREE.Quaternion().copy(parent.quaternion).invert()
localPos.applyQuaternion(invRot)
}
bone.position.copy(localPos)
return true
}
/**    * Look at a target from bone    */
boneLookAt(name: string, target: THREE.Vector3): boolean {
const bone = this.bones.get(name)
if (!bone) return false
// Get world position of bone
const worldPos = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld)
// Look at target
bone.lookAt(target)
return true
}
/**    * Get skeleton info    */
getSkeletonInfo(): SkeletonInfo | null {
if (!this.skeleton) return null
const bones: BoneInfo[] = []
let rootBone = ''
this.skeleton.bones.forEach(bone => {
const info = this.getBoneInfo(bone.name)
if (info) bones.push(info)
if (!bone.parent || !(bone.parent as THREE.Bone)) {
rootBone = bone.name
}
})
return {
name: (this.skeleton as any).name || 'unnamed',
bones,
rootBone,
}
}
/**    * Retarget animation from one skeleton to another    */
retargetAnimation(sourceSkeleton: THREE.Skeleton, targetSkeleton: THREE.Skeleton): void {
// Simple bone name matching retargeting
const sourceBones = new Map<string, THREE.Bone>()
sourceSkeleton.bones.forEach(b => sourceBones.set(b.name, b))
targetSkeleton.bones.forEach(targetBone => {
const sourceBone = sourceBones.get(targetBone.name)
if (sourceBone) {
// Copy rest pose
targetBone.position.copy(sourceBone.position)
targetBone.quaternion.copy(sourceBone.quaternion)
targetBone.scale.copy(sourceBone.scale)
}
})
}
/**    * Get bone chain from root to leaf    */
getBoneChain(startBone: string, endBone: string): THREE.Bone[] {
const chain: THREE.Bone[] = []
let current = this.bones.get(endBone)
while (current) {
chain.unshift(current)
if (current.name === startBone) break
current = current.parent as THREE.Bone
}
return chain
}
/**    * Apply inverse kinematics (simple 2-bone IK)    */
solveIK2Bone(startBoneName: string, midBoneName: string, endBoneName: string, target: THREE.Vector3): boolean {
const startBone = this.bones.get(startBoneName)
const midBone = this.bones.get(midBoneName)
const endBone = this.bones.get(endBoneName)
if (!startBone || !midBone || !endBone) return false
// Get world positions
const startWorld = new THREE.Vector3().setFromMatrixPosition(startBone.matrixWorld)
const midWorld = new THREE.Vector3().setFromMatrixPosition(midBone.matrixWorld)
const endWorld = new THREE.Vector3().setFromMatrixPosition(endBone.matrixWorld)
const startToTarget = new THREE.Vector3().subVectors(target, startWorld)
const startToEnd = new THREE.Vector3().subVectors(endWorld, startWorld)
const startToMid = new THREE.Vector3().subVectors(midWorld, startWorld)
const startToTargetLen = startToTarget.length()
const startToMidLen = startToMid.length()
const midToEndLen = endWorld.distanceTo(midWorld)
// Check if target is reachable
if (startToTargetLen > startToMidLen + midToEndLen) {
// Target too far, stretch arm
const dir = startToTarget.clone().normalize()
midBone.position.copy(startToMid.clone().normalize().multiplyScalar(startToMidLen))
endBone.position.copy(startToMid.clone().normalize().multiplyScalar(startToMidLen + midToEndLen))
return true
}
// Law of cosines to find angles
const a = startToMidLen
const b = midToEndLen
const c = startToTargetLen
const cosA = (b * b + c * c - a * a) / (2 * b * c)
const cosB = (a * a + c * c - b * b) / (2 * a * c)
const angleA = Math.acos(Math.max(-1, Math.min(1, cosA)))
const angleB = Math.acos(Math.max(-1, Math.min(1, cosB)))
// Rotate start bone
const startToTargetDir = startToTarget.clone().normalize()
const startToMidDir = startToMid.clone().normalize()
const currentAngle = startToTargetDir.angleTo(startToMidDir)
// Apply rotation to start bone around axis perpendicular to plane
const axis = new THREE.Vector3().crossVectors(startToMidDir, startToTargetDir)
if (axis.length() > 0.001) {
axis.normalize()
startBone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axis, angleA))
}
// Update matrices
startBone.updateMatrixWorld()
midBone.updateMatrixWorld()
endBone.updateMatrixWorld()
return true
}
dispose() {
this.bones.clear()
this.skeleton = null
} }
export const boneyard = new BoneTool(new THREE.Skeleton([]))
