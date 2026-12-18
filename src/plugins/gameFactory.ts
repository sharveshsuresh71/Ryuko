// @ts-nocheck
import * as THREE from 'three'
// ============================================================================ // GAME_FACTORY_3A - Game Factory Pipeline (ported from GameFactory-3A) // Game asset pipeline, project management, build automation // ============================================================================
export interface GameAsset {
id: string
name: string
type: 'model' | 'texture' | 'audio' | 'script' | 'scene'
path: string
size: number
lastModified: number
dependencies: string[] }
export interface BuildConfig {
projectName: string
version: string
targetPlatform: 'windows' | 'mac' | 'linux' | 'web' | 'android' | 'ios'
outputPath: string
compression: boolean
stripDebug: boolean }
export class GameFactory {
private assets: Map<string, GameAsset> = new Map()
private buildQueue: GameAsset[] = []
private isBuilding = false
private onAssetAdded?: (asset: GameAsset) => void
private onBuildComplete?: (success: boolean, message: string) => void
private assetCounter = 0
/**    * Register a game asset    */
addAsset(asset: Omit<GameAsset, 'id'>): GameAsset {
const fullAsset: GameAsset = {
...asset,
id: `asset_${++this.assetCounter}`,
}
this.assets.set(fullAsset.id, fullAsset)
if (this.onAssetAdded) this.onAssetAdded(fullAsset)
return fullAsset
}
/**    * Remove an asset    */
removeAsset(assetId: string): boolean {
const asset = this.assets.get(assetId)
if (!asset) return false
// Check if other assets depend on this one
const dependents = Array.from(this.assets.values()).filter(a =>
a.dependencies.includes(assetId)
)
if (dependents.length > 0) {
console.warn(`GameFactory: Cannot remove ${asset.name}, ${dependents.length} assets depend on it`)
return false
}
this.assets.delete(assetId)
return true
}
/**    * Get an asset by ID    */
getAsset(assetId: string): GameAsset | undefined {
return this.assets.get(assetId)
}
/**    * Get all assets    */
getAllAssets(): GameAsset[] {
return Array.from(this.assets.values())
}
/**    * Get assets by type    */
getAssetsByType(type: GameAsset['type']): GameAsset[] {
return Array.from(this.assets.values()).filter(a => a.type === type)
}
/**    * Add dependency between assets    */
addDependency(assetId: string, dependencyId: string): boolean {
const asset = this.assets.get(assetId)
const dependency = this.assets.get(dependencyId)
if (!asset || !dependency) return false
if (!asset.dependencies.includes(dependencyId)) {
asset.dependencies.push(dependencyId)
}
return true
}
/**    * Create a build configuration    */
createBuildConfig(config: Partial<BuildConfig>): BuildConfig {
return {
projectName: config.projectName || 'Ryuko',
version: config.version || '1.0.0',
targetPlatform: config.targetPlatform || 'web',
outputPath: config.outputPath || './build',
compression: config.compression ?? true,
stripDebug: config.stripDebug ?? true,
}
}
/**    * Build the project (simulated)    */
async build(config: BuildConfig): Promise<{ success: boolean; message: string; outputPath: string }> {
if (this.isBuilding) {
return { success: false, message: 'Build already in progress', outputPath: '' }
}
this.isBuilding = true
try {
// Simulate build process
console.log(`GameFactory: Starting build for ${config.projectName} v${config.version}`)
console.log(`Target platform: ${config.targetPlatform}`)
console.log(`Output path: ${config.outputPath}`)
console.log(`Compression: ${config.compression}`)
console.log(`Strip debug: ${config.stripDebug}`)
// Simulate build steps
const steps = [
'Analyzing dependencies...',
'Compiling shaders...',
'Processing assets...',
'Bundling code...',
'Optimizing...',
'Writing output...',
]
for (let i = 0; i < steps.length; i++) {
console.log(`  [${i + 1}/${steps.length}] ${steps[i]}`)
await new Promise(resolve => setTimeout(resolve, 200))
}
const outputPath = `${config.outputPath}/${config.projectName}_v${config.version}_${config.targetPlatform}`
console.log(`GameFactory: Build complete! Output: ${outputPath}`)
if (this.onBuildComplete) {
this.onBuildComplete(true, `Build successful: ${outputPath}`)
}
return { success: true, message: `Build successful: ${outputPath}`, outputPath }
} catch (error) {
console.error('GameFactory: Build failed', error)
if (this.onBuildComplete) {
this.onBuildComplete(false, `Build failed: ${error}`)
}
return { success: false, message: `Build failed: ${error}`, outputPath: '' }
} finally {
this.isBuilding = false
}
}
/**    * Check if build is in progress    */
isBuildingNow(): boolean {
return this.isBuilding
}
/**    * Get asset count    */
getAssetCount(): number {
return this.assets.size
}
/**    * Set asset added callback    */
onAssetAdd(callback: (asset: GameAsset) => void) {
this.onAssetAdded = callback
}
/**    * Set build complete callback    */
setOnBuildComplete(callback: (success: boolean, message: string) => void) {
this.onBuildComplete = callback
}
/**    * Export asset manifest    */
exportManifest(): string {
const manifest = {
projectName: 'Ryuko',
version: '1.0.0',
assets: Array.from(this.assets.values()),
exportedAt: new Date().toISOString(),
}
return JSON.stringify(manifest, null, 2)
}
/**    * Import asset manifest    */
importManifest(json: string): number {
try {
const data = JSON.parse(json)
let count = 0
data.assets.forEach((asset: GameAsset) => {
this.assets.set(asset.id, asset)
count++
})
return count
} catch (e) {
console.error('GameFactory: Failed to import manifest', e)
return 0
}
} }
export const gameFactory = new GameFactory()
