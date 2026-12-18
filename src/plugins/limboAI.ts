// @ts-nocheck
import * as THREE from 'three'
// ============================================================================ // LIMBO_AI - AI Behavior Trees (ported from limboai) // Behavior tree system for NPC AI // ============================================================================
export enum NodeStatus {
SUCCESS = 'SUCCESS',
FAILURE = 'FAILURE',
RUNNING = 'RUNNING', }
export interface BTNode {
name: string
tick(dt: number): NodeStatus
reset(): void }
export class SelectorNode implements BTNode {
name: string
children: BTNode[] = []
currentChild = 0
constructor(name: string) {
this.name = name
}
addChild(child: BTNode) {
this.children.push(child)
}
tick(dt: number): NodeStatus {
while (this.currentChild < this.children.length) {
const status = this.children[this.currentChild].tick(dt)
if (status === NodeStatus.RUNNING) return NodeStatus.RUNNING
if (status === NodeStatus.SUCCESS) {
this.currentChild = 0
return NodeStatus.SUCCESS
}
this.currentChild++
}
this.currentChild = 0
return NodeStatus.FAILURE
}
reset() {
this.currentChild = 0
this.children.forEach(c => c.reset())
} }
export class SequenceNode implements BTNode {
name: string
children: BTNode[] = []
currentChild = 0
constructor(name: string) {
this.name = name
}
addChild(child: BTNode) {
this.children.push(child)
}
tick(dt: number): NodeStatus {
while (this.currentChild < this.children.length) {
const status = this.children[this.currentChild].tick(dt)
if (status === NodeStatus.RUNNING) return NodeStatus.RUNNING
if (status === NodeStatus.FAILURE) {
this.currentChild = 0
return NodeStatus.FAILURE
}
this.currentChild++
}
this.currentChild = 0
return NodeStatus.SUCCESS
}
reset() {
this.currentChild = 0
this.children.forEach(c => c.reset())
} }
export class InverterNode implements BTNode {
name: string
child: BTNode | null = null
constructor(name: string) {
this.name = name
}
setChild(child: BTNode) {
this.child = child
}
tick(dt: number): NodeStatus {
if (!this.child) return NodeStatus.FAILURE
const status = this.child.tick(dt)
if (status === NodeStatus.SUCCESS) return NodeStatus.FAILURE
if (status === NodeStatus.FAILURE) return NodeStatus.SUCCESS
return status
}
reset() {
if (this.child) this.child.reset()
} }
export class ConditionNode implements BTNode {
name: string
condition: () => boolean
constructor(name: string, condition: () => boolean) {
this.name = name
this.condition = condition
}
tick(dt: number): NodeStatus {
return this.condition() ? NodeStatus.SUCCESS : NodeStatus.FAILURE
}
reset() {} }
export class ActionNode implements BTNode {
name: string
action: (dt: number) => NodeStatus
running = false
constructor(name: string, action: (dt: number) => NodeStatus) {
this.name = name
this.action = action
}
tick(dt: number): NodeStatus {
if (!this.running) {
this.running = true
}
const status = this.action(dt)
if (status !== NodeStatus.RUNNING) {
this.running = false
}
return status
}
reset() {
this.running = false
} }
export class WaitNode implements BTNode {
name: string
waitTime: number
elapsed = 0
constructor(name: string, waitTime: number) {
this.name = name
this.waitTime = waitTime
}
tick(dt: number): NodeStatus {
this.elapsed += dt
if (this.elapsed >= this.waitTime) {
this.elapsed = 0
return NodeStatus.SUCCESS
}
return NodeStatus.RUNNING
}
reset() {
this.elapsed = 0
} }
export class BehaviorTree {
root: BTNode | null = null
running = false
constructor(root: BTNode | null = null) {
this.root = root
}
setRoot(root: BTNode) {
this.root = root
}
tick(dt: number): NodeStatus {
if (!this.root) return NodeStatus.FAILURE
this.running = true
return this.root.tick(dt)
}
reset() {
if (this.root) this.root.reset()
this.running = false
}
isRunning(): boolean {
return this.running
} }
export class AIEntity {
entityId: string
mesh: THREE.Object3D
tree: BehaviorTree
blackboard: Map<string, any> = new Map()
updateEnabled = true
constructor(entityId: string, mesh: THREE.Object3D, tree: BehaviorTree) {
this.entityId = entityId
this.mesh = mesh
this.tree = tree
}
update(dt: number) {
if (!this.updateEnabled) return
this.tree.tick(dt)
}
setBlackboard(key: string, value: any) {
this.blackboard.set(key, value)
}
getBlackboard(key: string): any {
return this.blackboard.get(key)
}
reset() {
this.tree.reset()
this.blackboard.clear()
} }
export class AISystem {
private entities: AIEntity[] = []
addEntity(entity: AIEntity) {
this.entities.push(entity)
}
removeEntity(entityId: string) {
const idx = this.entities.findIndex(e => e.entityId === entityId)
if (idx >= 0) {
this.entities[idx].reset()
this.entities.splice(idx, 1)
}
}
update(dt: number) {
this.entities.forEach(e => e.update(dt))
}
getEntity(entityId: string): AIEntity | undefined {
return this.entities.find(e => e.entityId === entityId)
}
resetAll() {
this.entities.forEach(e => e.reset())
}
getEntityCount(): number {
return this.entities.length
} }
export const aiSystem = new AISystem()
