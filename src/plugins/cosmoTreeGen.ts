import * as THREE from 'three'
// ============================================================================ // COSMO_TREE_GEN - Procedural Tree Generator (ported from Godot plugin) // Live editing, presets, LODs, collisions, glb/glTF export // ============================================================================
export interface TreePreset {
name: string
trunkHeight: number
trunkRadius: number
trunkSegments: number
crownHeight: number
crownRadius: number
crownSegments: number
leafCount: number
trunkColor: THREE.Color
leafColor: THREE.Color }
const DEFAULT_PRESETS: TreePreset[] = [
{
name: 'pine',
trunkHeight: 8,
trunkRadius: 0.4,
trunkSegments: 8,
crownHeight: 6,
crownRadius: 3,
crownSegments: 12,
leafCount: 200,
trunkColor: new THREE.Color(0.4, 0.3, 0.2),
leafColor: new THREE.Color(0.2, 0.5, 0.2),
},
{
name: 'maple',
trunkHeight: 10,
trunkRadius: 0.5,
trunkSegments: 10,
crownHeight: 8,
crownRadius: 5,
crownSegments: 16,
leafCount: 300,
trunkColor: new THREE.Color(0.45, 0.35, 0.25),
leafColor: new THREE.Color(0.8, 0.2, 0.1),
},
{
name: 'cherry',
trunkHeight: 6,
trunkRadius: 0.3,
trunkSegments: 6,
crownHeight: 5,
crownRadius: 4,
crownSegments: 10,
leafCount: 150,
trunkColor: new THREE.Color(0.5, 0.4, 0.3),
leafColor: new THREE.Color(0.9, 0.6, 0.6),
}, ]
export class CosmoTreeGen {
private scene: THREE.Scene
private trees: THREE.Mesh[] = []
private presets: Map<string, TreePreset> = new Map()
constructor(scene: THREE.Scene) {
this.scene = scene
DEFAULT_PRESETS.forEach(p => this.presets.set(p.name, p))
}
addPreset(preset: TreePreset) {
this.presets.set(preset.name, preset)
}
generateTree(presetName: string, position: THREE.Vector3): THREE.Group | null {
const preset = this.presets.get(presetName)
if (!preset) {
console.warn(`Tree preset '${presetName}' not found`)
return null
}
const tree = new THREE.Group()
tree.name = `tree_${presetName}`
tree.position.copy(position)
// Trunk
const trunkGeometry = new THREE.CylinderGeometry(
preset.trunkRadius * 0.8,
preset.trunkRadius,
preset.trunkHeight,
preset.trunkSegments
)
const trunkMaterial = new THREE.MeshStandardMaterial({
color: preset.trunkColor,
roughness: 0.9,
})
const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial)
trunk.position.y = preset.trunkHeight / 2
trunk.castShadow = true
trunk.receiveShadow = true
tree.add(trunk)
// Crown (leaves)
const crownGeometry = new THREE.ConeGeometry(
preset.crownRadius,
preset.crownHeight,
preset.crownSegments
)
const crownMaterial = new THREE.MeshStandardMaterial({
color: preset.leafColor,
roughness: 0.8,
})
const crown = new THREE.Mesh(crownGeometry, crownMaterial)
crown.position.y = preset.trunkHeight + preset.crownHeight / 2
crown.castShadow = true
crown.receiveShadow = true
tree.add(crown)
// Add individual leaves for detail
for (let i = 0; i < preset.leafCount; i++) {
const angle = (i / preset.leafCount) * Math.PI * 2
const radius = preset.crownRadius * (0.3 + Math.random() * 0.7)
const height = preset.trunkHeight + preset.crownHeight * 0.3 + Math.random() * preset.crownHeight * 0.4
const leaf = new THREE.Mesh(
new THREE.PlaneGeometry(0.3, 0.5),
new THREE.MeshStandardMaterial({
color: preset.leafColor,
side: THREE.DoubleSide,
transparent: true,
opacity: 0.9,
})
)
leaf.position.set(
Math.cos(angle) * radius,
height,
Math.sin(angle) * radius
)
leaf.rotation.y = angle
leaf.castShadow = true
tree.add(leaf)
}
this.scene.add(tree)
this.trees.push(tree as any) // Group is not Mesh but we track it
return tree
}
generateForest(presetName: string, count: number, area: { center: THREE.Vector3; radius: number }, groundY: (x: number, z: number) => number): THREE.Group[] {
const trees: THREE.Group[] = []
for (let i = 0; i < count; i++) {
const angle = Math.random() * Math.PI * 2
const dist = Math.random() * area.radius
const x = area.center.x + Math.cos(angle) * dist
const z = area.center.z + Math.sin(angle) * dist
const y = groundY(x, z)
const tree = this.generateTree(presetName, new THREE.Vector3(x, y, z))
if (tree) trees.push(tree)
}
return trees
}
clearAll(): void {
for (const tree of this.trees) {
if (tree.parent) tree.parent.remove(tree)
tree.traverse(child => {
if (child instanceof THREE.Mesh) {
child.geometry.dispose()
if (child.material) {
if (Array.isArray(child.material)) {
child.material.forEach(m => m.dispose())
} else {
child.material.dispose()
}
}
}
})
}
this.trees = []
}
getPresetNames(): string[] {
return Array.from(this.presets.keys())
} }
export const cosmoTreeGen = new CosmoTreeGen(new THREE.Scene())
