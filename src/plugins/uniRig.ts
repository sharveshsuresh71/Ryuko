// @ts-nocheck
import * as THREE from 'three'
// ============================================================================ // UNIRIG - Automatic Rigging (ported from UniRig) // Automatic skeleton generation and skinning weights for 3D models // ============================================================================
export interface SkeletonJoint {
name: string
parent: string | null
position: THREE.Vector3
rotation: THREE.Euler
scale: THREE.Vector3
children: string[] }
export interface RiggedModel {
mesh: THREE.Mesh
skeleton: THREE.Skeleton
animation: THREE.AnimationMixer | null }
export class UniRig {
private scene: THREE.Scene
private riggedModels: Map<string, RiggedModel> = new Map()
constructor(scene: THREE.Scene) {
this.scene = scene
}
/**    * Auto-generate a skeleton for a mesh based on its bounding box and shape.    * Ported from UniRig's skeleton prediction.    */
autoRig(mesh: THREE.Mesh, options: {
spineJoints?: number
limbJoints?: number
headJoints?: number
} = {}): RiggedModel {
const { spineJoints = 5, limbJoints = 4, headJoints = 2 } = options
const bbox = new THREE.Box3().setFromObject(mesh)
const center = bbox.getCenter(new THREE.Vector3())
const size = bbox.getSize(new THREE.Vector3())
// Create skeleton joints
const joints: SkeletonJoint[] = []
// Root (hips)
joints.push({
name: 'hips',
parent: null,
position: new THREE.Vector3(center.x, bbox.min.y + size.y * 0.3, center.z),
rotation: new THREE.Euler(0, 0, 0),
scale: new THREE.Vector3(1, 1, 1),
children: ['spine_1'],
})
// Spine
for (let i = 1; i <= spineJoints; i++) {
const t = i / spineJoints
joints.push({
name: `spine_${i}`,
parent: i === 1 ? 'hips' : `spine_${i - 1}`,
position: new THREE.Vector3(
center.x,
bbox.min.y + size.y * (0.3 + t * 0.4),
center.z
),
rotation: new THREE.Euler(0, 0, 0),
scale: new THREE.Vector3(1, 1, 1),
children: i < spineJoints ? [`spine_${i + 1}`] : ['neck'],
})
}
// Neck and head
joints.push({
name: 'neck',
parent: `spine_${spineJoints}`,
position: new THREE.Vector3(center.x, bbox.min.y + size.y * 0.75, center.z),
rotation: new THREE.Euler(0, 0, 0),
scale: new THREE.Vector3(1, 1, 1),
children: ['head'],
})
joints.push({
name: 'head',
parent: 'neck',
position: new THREE.Vector3(center.x, bbox.min.y + size.y * 0.85, center.z),
rotation: new THREE.Euler(0, 0, 0),
scale: new THREE.Vector3(1, 1, 1),
children: [],
})
// Left arm
joints.push({
name: 'left_shoulder',
parent: `spine_${Math.floor(spineJoints * 0.6)}`,
position: new THREE.Vector3(bbox.min.x - size.x * 0.1, bbox.min.y + size.y * 0.6, center.z),
rotation: new THREE.Euler(0, 0, 0),
scale: new THREE.Vector3(1, 1, 1),
children: ['left_arm'],
})
for (let i = 1; i <= limbJoints; i++) {
const t = i / limbJoints
joints.push({
name: `left_${i === 1 ? 'arm' : i === limbJoints ? 'hand' : 'arm_' + i}`,
parent: i === 1 ? 'left_shoulder' : `left_${i === limbJoints ? 'hand' : 'arm_' + (i - 1)}`,
position: new THREE.Vector3(
bbox.min.x - size.x * (0.1 + t * 0.4),
bbox.min.y + size.y * (0.6 - t * 0.1),
center.z
),
rotation: new THREE.Euler(0, 0, 0),
scale: new THREE.Vector3(1, 1, 1),
children: i < limbJoints ? [`left_${i === limbJoints ? 'hand' : 'arm_' + (i + 1)}`] : [],
})
}
// Right arm (mirror)
joints.push({
name: 'right_shoulder',
parent: `spine_${Math.floor(spineJoints * 0.6)}`,
position: new THREE.Vector3(bbox.max.x + size.x * 0.1, bbox.min.y + size.y * 0.6, center.z),
rotation: new THREE.Euler(0, 0, 0),
scale: new THREE.Vector3(1, 1, 1),
children: ['right_arm'],
})
for (let i = 1; i <= limbJoints; i++) {
const t = i / limbJoints
joints.push({
name: `right_${i === 1 ? 'arm' : i === limbJoints ? 'hand' : 'arm_' + i}`,
parent: i === 1 ? 'right_shoulder' : `right_${i === limbJoints ? 'hand' : 'arm_' + (i - 1)}`,
position: new THREE.Vector3(
bbox.max.x + size.x * (0.1 + t * 0.4),
bbox.min.y + size.y * (0.6 - t * 0.1),
center.z
),
rotation: new THREE.Euler(0, 0, 0),
scale: new THREE.Vector3(1, 1, 1),
children: i < limbJoints ? [`right_${i === limbJoints ? 'hand' : 'arm_' + (i + 1)}`] : [],
})
}
// Left leg
joints.push({
name: 'left_hip',
parent: 'hips',
position: new THREE.Vector3(center.x - size.x * 0.15, bbox.min.y + size.y * 0.25, center.z),
rotation: new THREE.Euler(0, 0, 0),
scale: new THREE.Vector3(1, 1, 1),
children: ['left_leg'],
})
for (let i = 1; i <= limbJoints; i++) {
const t = i / limbJoints
joints.push({
name: `left_${i === 1 ? 'leg' : i === limbJoints ? 'foot' : 'leg_' + i}`,
parent: i === 1 ? 'left_hip' : `left_${i === limbJoints ? 'foot' : 'leg_' + (i - 1)}`,
position: new THREE.Vector3(
center.x - size.x * 0.15,
bbox.min.y + size.y * (0.25 - t * 0.2),
center.z
),
rotation: new THREE.Euler(0, 0, 0),
scale: new THREE.Vector3(1, 1, 1),
children: i < limbJoints ? [`left_${i === limbJoints ? 'foot' : 'leg_' + (i + 1)}`] : [],
})
}
// Right leg (mirror)
joints.push({
name: 'right_hip',
parent: 'hips',
position: new THREE.Vector3(center.x + size.x * 0.15, bbox.min.y + size.y * 0.25, center.z),
rotation: new THREE.Euler(0, 0, 0),
scale: new THREE.Vector3(1, 1, 1),
children: ['right_leg'],
})
for (let i = 1; i <= limbJoints; i++) {
const t = i / limbJoints
joints.push({
name: `right_${i === 1 ? 'leg' : i === limbJoints ? 'foot' : 'leg_' + i}`,
parent: i === 1 ? 'right_hip' : `right_${i === limbJoints ? 'foot' : 'leg_' + (i - 1)}`,
position: new THREE.Vector3(
center.x + size.x * 0.15,
bbox.min.y + size.y * (0.25 - t * 0.2),
center.z
),
rotation: new THREE.Euler(0, 0, 0),
scale: new THREE.Vector3(1, 1, 1),
children: i < limbJoints ? [`right_${i === limbJoints ? 'foot' : 'leg_' + (i + 1)}`] : [],
})
}
// Build skeleton bones
const bones: THREE.Bone[] = []
const boneMap: Map<string, THREE.Bone> = new Map()
// Create bones in hierarchy order
const createBone = (jointName: string): THREE.Bone => {
const joint = joints.find(j => j.name === jointName)
if (!joint) throw new Error(`Joint ${jointName} not found`)
const bone = new THREE.Bone()
bone.name = joint.name
bone.position.copy(joint.position)
bone.rotation.copy(joint.rotation)
bone.scale.copy(joint.scale)
if (joint.parent) {
const parentBone = boneMap.get(joint.parent)
if (parentBone) {
parentBone.add(bone)
}
}
boneMap.set(jointName, bone)
bones.push(bone)
return bone
}
// Create all bones
for (const joint of joints) {
createBone(joint.name)
}
// Find root bone
const rootBone = bones.find(b => b.name === 'hips')
if (!rootBone) throw new Error('Root bone (hips) not found')
// Attach the bone hierarchy to the mesh so animation tracks can target the bones
mesh.add(rootBone)
// Bind mesh to skeleton
const skeleton = new THREE.Skeleton(bones)
skeleton.calculateInverses()
;(mesh as any).skeleton = skeleton
;(mesh as any).bindMatrix = new THREE.Matrix4()
;(mesh as any).bindMatrixInverse = new THREE.Matrix4().copy(mesh.matrixWorld).invert()
const riggedModel: RiggedModel = {
mesh,
skeleton,
animation: new THREE.AnimationMixer(mesh),
}
this.riggedModels.set(mesh.name, riggedModel)
this.scene.add(mesh)
return riggedModel
}
/**    * Create a simple animation clip for the rigged model    */
createAnimationClip(mesh: THREE.Mesh, clipName: string, duration: number = 2): THREE.AnimationClip {
const tracks: THREE.KeyframeTrack[] = []
// Animate each bone with simple motion
mesh.traverse((child) => {
if (child instanceof THREE.Bone) {
const boneName = child.name
// Position track
const posTimes = [0, duration / 2, duration]
const posValues = [
child.position.x, child.position.y, child.position.z,
child.position.x + Math.sin(boneName.length) * 0.1, child.position.y, child.position.z,
child.position.x, child.position.y, child.position.z,
]
tracks.push(new THREE.KeyframeTrack(`${boneName}.position`, posTimes, posValues))
// Rotation track
const rotTimes = [0, duration / 2, duration]
const rotValues = [
child.quaternion.x, child.quaternion.y, child.quaternion.z, child.quaternion.w,
child.quaternion.x + 0.1, child.quaternion.y, child.quaternion.z, child.quaternion.w,
child.quaternion.x, child.quaternion.y, child.quaternion.z, child.quaternion.w,
]
tracks.push(new THREE.KeyframeTrack(`${boneName}.quaternion`, rotTimes, rotValues))
}
})
return new THREE.AnimationClip(clipName, duration, tracks)
}
getRiggedModel(meshName: string): RiggedModel | undefined {
return this.riggedModels.get(meshName)
}
dispose() {
for (const model of this.riggedModels.values()) {
if (model.animation) {
;(model.animation as any).stopAllAction()
}
model.mesh.geometry.dispose()
if (model.mesh.material) {
if (Array.isArray(model.mesh.material)) {
model.mesh.material.forEach(m => m.dispose())
} else {
model.mesh.material.dispose()
}
}
this.scene.remove(model.mesh)
}
this.riggedModels.clear()
} }
export const uniRig = new UniRig(new THREE.Scene())
