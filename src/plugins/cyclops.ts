import * as THREE from 'three'
// ============================================================================ // CYCLOPS - Eye Tracking & Gaze System (ported from cyclops) // Eye tracking, gaze detection, attention system // ============================================================================
export interface GazeData {
position: THREE.Vector3
direction: THREE.Vector3
timestamp: number
confidence: number }
export interface EyeTrackingConfig {
sensitivity?: number
smoothFactor?: number
maxGazeDistance?: number
calibrationMode?: boolean }
export interface AttentionObject {
id: string
position: THREE.Vector3
radius: number
weight: number
onGazeEnter?: () => void
onGazeExit?: () => void
onGazeStay?: (duration: number) => void }
export class CyclopsEyeTracker {
private camera: THREE.Camera
private config: Required<EyeTrackingConfig>
private gazeData: GazeData | null = null
private gazeHistory: GazeData[] = []
private maxHistorySize = 30
private calibrationOffset: THREE.Vector3 = new THREE.Vector3(0, 0, 0)
private isCalibrating = false
private calibrationSamples: THREE.Vector3[] = []
private gazeEnterTime: Map<string, number> = new Map()
private currentGazeTarget: string | null = null
private attentionObjects: Map<string, AttentionObject> = new Map()
private onGazeData?: (data: GazeData) => void
private onGazeTargetChange?: (targetId: string | null, duration: number) => void
constructor(camera: THREE.Camera, config: EyeTrackingConfig = {}) {
this.camera = camera
this.config = {
sensitivity: config.sensitivity ?? 1.0,
smoothFactor: config.smoothFactor ?? 0.1,
maxGazeDistance: config.maxGazeDistance ?? 100,
calibrationMode: config.calibrationMode ?? false,
}
}
/**    * Get current gaze data    */
getGazeData(): GazeData | null {
return this.gazeData
}
/**    * Start calibration    */
startCalibration() {
this.isCalibrating = true
this.calibrationSamples = []
}
/**    * Add calibration sample    */
addCalibrationSample(screenX: number, screenY: number) {
if (!this.isCalibrating) return
this.calibrationSamples.push(new THREE.Vector3(screenX, screenY, 0))
}
/**    * Complete calibration    */
completeCalibration() {
if (this.calibrationSamples.length === 0) return
// Compute average offset
const avg = new THREE.Vector3(0, 0, 0)
this.calibrationSamples.forEach(s => avg.add(s))
avg.divideScalar(this.calibrationSamples.length)
this.calibrationOffset.copy(avg)
this.isCalibrating = false
console.log('Cyclops: Calibration complete')
}
/**    * Cancel calibration    */
cancelCalibration() {
this.isCalibrating = false
this.calibrationSamples = []
}
/**    * Update gaze tracking (called each frame)    */
update() {
// Get camera forward direction
const direction = new THREE.Vector3()
this.camera.getWorldDirection(direction)
// Get camera position
const position = this.camera.position.clone()
// Apply calibration offset
position.add(this.calibrationOffset)
// Create gaze data
const gazeData: GazeData = {
position: position.clone(),
direction: direction.clone(),
timestamp: Date.now(),
confidence: this.config.sensitivity,
}
// Apply smoothing
if (this.gazeData) {
const smooth = this.config.smoothFactor
gazeData.position.lerpVectors(this.gazeData.position, gazeData.position, 1 - smooth)
gazeData.direction.lerpVectors(this.gazeData.direction, gazeData.direction, 1 - smooth)
}
this.gazeData = gazeData
// Add to history
this.gazeHistory.push(gazeData)
if (this.gazeHistory.length > this.maxHistorySize) {
this.gazeHistory.shift()
}
// Check attention objects
this.checkAttentionObjects()
// Notify callback
if (this.onGazeData) this.onGazeData(gazeData)
}
/**    * Check attention objects for gaze    */
private checkAttentionObjects() {
if (!this.gazeData) return
const { position, direction } = this.gazeData
let closestTarget: string | null = null
let closestDistance = this.config.maxGazeDistance
this.attentionObjects.forEach((obj, id) => {
// Vector from camera to object
const toObj = new THREE.Vector3().subVectors(obj.position, position)
const dist = toObj.length()
// Check if within radius
if (dist <= obj.radius) {
// Check if looking at object (dot product)
const toObjDir = toObj.clone().normalize()
const dot = direction.dot(toObjDir)
if (dot > 0.5) { // Within ~60 degree cone
if (dist < closestDistance) {
closestDistance = dist
closestTarget = id
}
}
}
})
// Handle gaze enter/exit/stay
if (closestTarget && closestTarget !== this.currentGazeTarget) {
// Gaze entered new object
if (this.currentGazeTarget) {
const prevObj = this.attentionObjects.get(this.currentGazeTarget)
if (prevObj?.onGazeExit) prevObj.onGazeExit()
}
this.currentGazeTarget = closestTarget
this.gazeEnterTime.set(closestTarget, Date.now())
const obj = this.attentionObjects.get(closestTarget)
if (obj?.onGazeEnter) obj.onGazeEnter()
if (this.onGazeTargetChange) this.onGazeTargetChange(closestTarget, 0)
} else if (!closestTarget && this.currentGazeTarget) {
// Gaze exited object
const prevObj = this.attentionObjects.get(this.currentGazeTarget)
if (prevObj?.onGazeExit) prevObj.onGazeExit()
if (this.onGazeTargetChange) this.onGazeTargetChange(null, 0)
this.currentGazeTarget = null
this.gazeEnterTime.delete(this.currentGazeTarget || '')
} else if (closestTarget && this.currentGazeTarget === closestTarget) {
// Gaze staying on object
const enterTime = this.gazeEnterTime.get(closestTarget)
if (enterTime !== undefined) {
const duration = (Date.now() - enterTime) / 1000
const obj = this.attentionObjects.get(closestTarget)
if (obj?.onGazeStay) obj.onGazeStay(duration)
if (this.onGazeTargetChange) this.onGazeTargetChange(closestTarget, duration)
}
}
}
/**    * Add an attention object    */
addAttentionObject(obj: AttentionObject) {
this.attentionObjects.set(obj.id, obj)
}
/**    * Remove an attention object    */
removeAttentionObject(id: string) {
this.attentionObjects.delete(id)
if (this.currentGazeTarget === id) {
this.currentGazeTarget = null
this.gazeEnterTime.delete(id)
}
}
/**    * Get current gaze target    */
getGazeTarget(): string | null {
return this.currentGazeTarget
}
/**    * Get gaze duration for current target    */
getGazeDuration(): number {
if (!this.currentGazeTarget) return 0
const enterTime = this.gazeEnterTime.get(this.currentGazeTarget)
if (enterTime === undefined) return 0
return (Date.now() - enterTime) / 1000
}
/**    * Get gaze history    */
getGazeHistory(): GazeData[] {
return this.gazeHistory
}
/**    * Set gaze data callback    */
setOnGazeData(callback: (data: GazeData) => void) {
this.onGazeData = callback
}
/**    * Set gaze target change callback    */
setOnGazeTargetChange(callback: (targetId: string | null, duration: number) => void) {
this.onGazeTargetChange = callback
}
/**    * Set sensitivity    */
setSensitivity(sensitivity: number) {
this.config.sensitivity = sensitivity
}
/**    * Set smooth factor    */
setSmoothFactor(factor: number) {
this.config.smoothFactor = factor
}
dispose() {
this.attentionObjects.clear()
this.gazeHistory = []
this.gazeData = null
} }
export const cyclops = new CyclopsEyeTracker(new THREE.PerspectiveCamera())
