// @ts-nocheck
import * as THREE from 'three'
// ============================================================================ // SKILLS - Gamedev Agent Skills (ported from skills repository) // Skill library for game development tasks // ============================================================================
export interface Skill {
id: string
name: string
description: string
category: string
level: number
unlocked: boolean
xp: number
xpToNext: number }
export interface SkillTree {
id: string
name: string
description: string
skills: Skill[]
dependencies: Map<string, string[]> // skillId -> prerequisite skillIds
}
export class SkillsSystem {
private skillTrees: Map<string, SkillTree> = new Map()
private playerSkills: Map<string, Skill> = new Map()
private playerXP: number = 0
private playerLevel: number = 1
private totalXP: number = 0
private onSkillUnlocked?: (skill: Skill) => void
private onLevelUp?: (level: number) => void
private onXPGain?: (amount: number) => void
constructor() {
this.createDefaultTrees()
}
private createDefaultTrees() {
// Gameplay Skills Tree
const gameplayTree: SkillTree = {
id: 'gameplay',
name: 'Gameplay Skills',
description: 'Core gameplay mechanics and systems',
skills: [
{ id: 'combat_basics', name: 'Combat Basics', description: 'Basic sword combat and blocking', category: 'combat', level: 1, unlocked: true, xp: 0, xpToNext: 100 },
{ id: 'advanced_combat', name: 'Advanced Combat', description: 'Advanced sword techniques and combos', category: 'combat', level: 2, unlocked: false, xp: 0, xpToNext: 250 },
{ id: 'dodge_mastery', name: 'Dodge Mastery', description: 'Enhanced dodging and invulnerability frames', category: 'combat', level: 2, unlocked: false, xp: 0, xpToNext: 200 },
{ id: 'parry_skill', name: 'Parry', description: 'Perfect block timing for parry counterattacks', category: 'combat', level: 3, unlocked: false, xp: 0, xpToNext: 400 },
{ id: 'stealth', name: 'Stealth', description: 'Move silently and avoid detection', category: 'stealth', level: 2, unlocked: false, xp: 0, xpToNext: 300 },
],
dependencies: new Map([
['advanced_combat', ['combat_basics']],
['dodge_mastery', ['combat_basics']],
['parry_skill', ['advanced_combat']],
['stealth', ['combat_basics']],
]),
}
// Magic Skills Tree
const magicTree: SkillTree = {
id: 'magic',
name: 'Magic Skills',
description: 'Elemental and arcane magic abilities',
skills: [
{ id: 'fireball', name: 'Fireball', description: 'Launch a projectile of fire', category: 'magic', level: 1, unlocked: false, xp: 0, xpToNext: 150 },
{ id: 'ice_shard', name: 'Ice Shard', description: 'Launch freezing shards of ice', category: 'magic', level: 2, unlocked: false, xp: 0, xpToNext: 200 },
{ id: 'lightning_bolt', name: 'Lightning Bolt', description: 'Call down lightning from above', category: 'magic', level: 3, unlocked: false, xp: 0, xpToNext: 350 },
{ id: 'heal', name: 'Heal', description: 'Restore health over time', category: 'magic', level: 2, unlocked: false, xp: 0, xpToNext: 250 },
{ id: 'teleport', name: 'Teleport', description: 'Short-range teleportation', category: 'magic', level: 4, unlocked: false, xp: 0, xpToNext: 500 },
],
dependencies: new Map([
['ice_shard', ['fireball']],
['lightning_bolt', ['fireball', 'ice_shard']],
['heal', ['fireball']],
['teleport', ['lightning_bolt']],
]),
}
// Crafting Skills Tree
const craftingTree: SkillTree = {
id: 'crafting',
name: 'Crafting Skills',
description: 'Weapon, armor, and item crafting',
skills: [
{ id: 'weapon_crafting', name: 'Weapon Crafting', description: 'Craft basic weapons', category: 'crafting', level: 1, unlocked: false, xp: 0, xpToNext: 100 },
{ id: 'armor_crafting', name: 'Armor Crafting', description: 'Craft protective armor', category: 'crafting', level: 2, unlocked: false, xp: 0, xpToNext: 200 },
{ id: 'enchanting', name: 'Enchanting', description: 'Add magical properties to items', category: 'crafting', level: 3, unlocked: false, xp: 0, xpToNext: 350 },
{ id: 'legendary_crafting', name: 'Legendary Crafting', description: 'Craft legendary items', category: 'crafting', level: 5, unlocked: false, xp: 0, xpToNext: 800 },
],
dependencies: new Map([
['armor_crafting', ['weapon_crafting']],
['enchanting', ['weapon_crafting', 'armor_crafting']],
['legendary_crafting', ['enchanting']],
]),
}
this.skillTrees.set('gameplay', gameplayTree)
this.skillTrees.set('magic', magicTree)
this.skillTrees.set('crafting', craftingTree)
// Auto-unlock first skills
this.unlockSkill('combat_basics')
}
/**    * Get a skill tree by ID    */
getTree(treeId: string): SkillTree | undefined {
return this.skillTrees.get(treeId)
}
/**    * Get all skill trees    */
getAllTrees(): SkillTree[] {
return Array.from(this.skillTrees.values())
}
/**    * Get a specific skill    */
getSkill(skillId: string): Skill | undefined {
return this.playerSkills.get(skillId)
}
/**    * Check if a skill is unlocked    */
isSkillUnlocked(skillId: string): boolean {
const skill = this.playerSkills.get(skillId)
return skill ? skill.unlocked : false
}
/**    * Check if skill prerequisites are met    */
canUnlockSkill(skillId: string): boolean {
const skill = this.getSkill(skillId)
if (!skill || skill.unlocked) return false
// Find which tree this skill belongs to
for (const tree of this.skillTrees.values()) {
const deps = tree.dependencies.get(skillId)
if (deps) {
// Check all dependencies are unlocked
return deps.every(depId => this.isSkillUnlocked(depId))
}
// If not in dependencies, it's a root skill
return true
}
return false
}
/**    * Unlock a skill if prerequisites are met    */
unlockSkill(skillId: string): boolean {
if (this.isSkillUnlocked(skillId)) return false
if (!this.canUnlockSkill(skillId)) return false
// Find the skill in any tree
for (const tree of this.skillTrees.values()) {
const skill = tree.skills.find(s => s.id === skillId)
if (skill) {
skill.unlocked = true
this.playerSkills.set(skillId, skill)
if (this.onSkillUnlocked) this.onSkillUnlocked(skill)
return true
}
}
return false
}
/**    * Add XP to player    */
addXP(amount: number) {
this.totalXP += amount
this.playerXP += amount
if (this.onXPGain) this.onXPGain(amount)
// Check for level up
const xpNeeded = this.playerLevel * 100
while (this.playerXP >= xpNeeded) {
this.playerLevel++
this.playerXP -= xpNeeded
if (this.onLevelUp) this.onLevelUp(this.playerLevel)
}
}
/**    * Get player level    */
getLevel(): number {
return this.playerLevel
}
/**    * Get player XP    */
getXP(): number {
return this.playerXP
}
/**    * Get total XP earned    */
getTotalXP(): number {
return this.totalXP
}
/**    * Get XP needed for next level    */
getXPToNextLevel(): number {
return this.playerLevel * 100 - this.playerXP
}
/**    * Set skill unlocked callback    */
onSkillUnlock(callback: (skill: Skill) => void) {
this.onSkillUnlocked = callback
}
/**    * Set level up callback    */
setOnLevelUp(callback: (level: number) => void) {
this.onLevelUp = callback
}
/**    * Set XP gain callback    */
setOnXPGain(callback: (amount: number) => void) {
this.onXPGain = callback
}
/**    * Save skills to JSON    */
save(): string {
const data = {
playerLevel: this.playerLevel,
playerXP: this.playerXP,
totalXP: this.totalXP,
skills: Array.from(this.playerSkills.entries()).map(([id, skill]) => ({ ...skill, id })),
}
return JSON.stringify(data, null, 2)
}
/**    * Load skills from JSON    */
load(json: string) {
try {
const data = JSON.parse(json)
this.playerLevel = data.playerLevel || 1
this.playerXP = data.playerXP || 0
this.totalXP = data.totalXP || 0
data.skills.forEach((s: any) => {
this.playerSkills.set(s.id, s)
})
} catch (e) {
console.error('SkillsSystem: Failed to load save data', e)
}
}
/**    * Get skill progress percentage    */
getSkillProgress(skillId: string): number {
const skill = this.playerSkills.get(skillId)
if (!skill) return 0
return (skill.xp / skill.xpToNext) * 100
} }
export const skillsSystem = new SkillsSystem()
