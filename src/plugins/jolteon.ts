// @ts-nocheck
import * as THREE from 'three'
// ============================================================================ // JOLTEON - Fast Entity System (ported from Jolteon) // High-performance entity component system for games // ============================================================================
export type ComponentType = string
export type EntityId = number
export interface Component {
type: ComponentType
[key: string]: any }
export interface Entity {
id: EntityId
active: boolean
components: Map<ComponentType, Component> }
export class JolteonECS {
private entities: Map<EntityId, Entity> = new Map()
private components: Map<ComponentType, Map<EntityId, Component>> = new Map()
private systems: Array<{
name: string
componentTypes: ComponentType[]
update: (entities: Entity[], dt: number) => void
}> = []
private entityCounter = 0
private nextEntityId = 1
/**    * Create a new entity    */
createEntity(): Entity {
const id = this.nextEntityId++
const entity: Entity = {
id,
active: true,
components: new Map(),
}
this.entities.set(id, entity)
return entity
}
/**    * Destroy an entity    */
destroyEntity(entityId: EntityId): boolean {
const entity = this.entities.get(entityId)
if (!entity) return false
// Remove all components
for (const [type, compMap] of this.components) {
compMap.delete(entityId)
}
this.entities.delete(entityId)
return true
}
/**    * Get an entity by ID    */
getEntity(entityId: EntityId): Entity | undefined {
return this.entities.get(entityId)
}
/**    * Get all entities    */
getAllEntities(): Entity[] {
return Array.from(this.entities.values())
}
/**    * Get all active entities    */
getActiveEntities(): Entity[] {
return Array.from(this.entities.values()).filter(e => e.active)
}
/**    * Add a component to an entity    */
addComponent(entityId: EntityId, type: ComponentType, component: Component): boolean {
const entity = this.entities.get(entityId)
if (!entity) return false
entity.components.set(type, component)
if (!this.components.has(type)) {
this.components.set(type, new Map())
}
this.components.get(type)!.set(entityId, component)
return true
}
/**    * Remove a component from an entity    */
removeComponent(entityId: EntityId, type: ComponentType): boolean {
const entity = this.entities.get(entityId)
if (!entity) return false
entity.components.delete(type)
this.components.get(type)?.delete(entityId)
return true
}
/**    * Get a component from an entity    */
getComponent(entityId: EntityId, type: ComponentType): Component | undefined {
const entity = this.entities.get(entityId)
if (!entity) return undefined
return entity.components.get(type)
}
/**    * Check if entity has a component    */
hasComponent(entityId: EntityId, type: ComponentType): boolean {
const entity = this.entities.get(entityId)
if (!entity) return false
return entity.components.has(type)
}
/**    * Get all entities with a specific component type    */
getEntitiesWithComponent(type: ComponentType): Entity[] {
const compMap = this.components.get(type)
if (!compMap) return []
const entities: Entity[] = []
for (const entityId of compMap.keys()) {
const entity = this.entities.get(entityId)
if (entity) entities.push(entity)
}
return entities
}
/**    * Get all entities with multiple component types    */
getEntitiesWithComponents(types: ComponentType[]): Entity[] {
if (types.length === 0) return []
// Start with the first type's entities
let result = this.getEntitiesWithComponent(types[0])
// Filter by remaining types
for (let i = 1; i < types.length; i++) {
result = result.filter(e => this.hasComponent(e.id, types[i]))
}
return result
}
/**    * Register a system    */
registerSystem(
name: string,
componentTypes: ComponentType[],
update: (entities: Entity[], dt: number) => void
) {
this.systems.push({ name, componentTypes, update })
}
/**    * Remove a system    */
removeSystem(name: string): boolean {
const idx = this.systems.findIndex(s => s.name === name)
if (idx < 0) return false
this.systems.splice(idx, 1)
return true
}
/**    * Update all systems    */
update(dt: number) {
for (const system of this.systems) {
const entities = this.getEntitiesWithComponents(system.componentTypes)
system.update(entities, dt)
}
}
/**    * Get entity count    */
getEntityCount(): number {
return this.entities.size
}
/**    * Get system count    */
getSystemCount(): number {
return this.systems.length
}
/**    * Clear all entities and systems    */
clear() {
this.entities.clear()
this.components.clear()
this.systems = []
this.nextEntityId = 1
} }
export const jolteonECS = new JolteonECS()
// Common component types
export const COMPONENT_TYPES = {
TRANSFORM: 'transform',
MESH: 'mesh',
COLLIDER: 'collider',
RIGIDBODY: 'rigidbody',
HEALTH: 'health',
DAMAGE: 'damage',
PLAYER: 'player',
ENEMY: 'enemy',
ANIMATION: 'animation',
AUDIO: 'audio',
LIGHT: 'light',
CAMERA: 'camera', } as const
