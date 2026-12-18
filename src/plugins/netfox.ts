import * as THREE from 'three'
// ============================================================================ // NETFOX - Multiplayer Networking (ported from Godot plugin) // Shared internals for multiplayer games // ============================================================================
export interface PlayerState {
id: string
position: THREE.Vector3
rotation: number
health: number
animState: string }
export interface NetworkMessage {
type: 'spawn' | 'move' | 'attack' | 'hit' | 'death' | 'sync'
playerId: string
data: any
timestamp: number }
export class NetfoxNetwork {
private ws: WebSocket | null = null
private players: Map<string, PlayerState> = new Map()
private localPlayerId: string = ''
private onPlayerSpawn?: (player: PlayerState) => void
private onPlayerMove?: (player: PlayerState) => void
private onPlayerDespawn?: (playerId: string) => void
private onMessage?: (msg: NetworkMessage) => void
private sendQueue: NetworkMessage[] = []
private sendInterval = 50 // ms
private lastSend = 0
constructor(private serverUrl: string) {}
connect(): Promise<void> {
return new Promise((resolve, reject) => {
this.ws = new WebSocket(this.serverUrl)
this.ws.binaryType = 'arraybuffer'
this.ws.onopen = () => {
console.log('Netfox: Connected to server')
this.localPlayerId = 'player_' + Date.now()
resolve()
}
this.ws.onclose = () => {
console.log('Netfox: Disconnected from server')
this.ws = null
}
this.ws.onmessage = (event) => {
try {
const msg: NetworkMessage = JSON.parse(event.data as string)
this.handleMessage(msg)
} catch (e) {
console.error('Netfox: Failed to parse message', e)
}
}
this.ws.onerror = (error) => {
console.error('Netfox: WebSocket error', error)
reject(error)
}
})
}
private handleMessage(msg: NetworkMessage) {
switch (msg.type) {
case 'spawn':
this.players.set(msg.playerId, {
id: msg.playerId,
position: new THREE.Vector3(msg.data.x, msg.data.y, msg.data.z),
rotation: msg.data.rotation,
health: msg.data.health,
animState: msg.data.animState,
})
if (this.onPlayerSpawn) this.onPlayerSpawn(this.players.get(msg.playerId)!)
break
case 'move':
if (this.players.has(msg.playerId)) {
const p = this.players.get(msg.playerId)!
p.position.set(msg.data.x, msg.data.y, msg.data.z)
p.rotation = msg.data.rotation
p.animState = msg.data.animState
if (this.onPlayerMove) this.onPlayerMove(p)
}
break
case 'hit':
if (this.players.has(msg.playerId)) {
const p = this.players.get(msg.playerId)!
p.health = msg.data.health
if (p.health <= 0) {
this.players.delete(msg.playerId)
if (this.onPlayerDespawn) this.onPlayerDespawn(msg.playerId)
}
}
break
case 'death':
this.players.delete(msg.playerId)
if (this.onPlayerDespawn) this.onPlayerDespawn(msg.playerId)
break
case 'sync':
if (this.onMessage) this.onMessage(msg)
break
}
}
sendSpawn(position: THREE.Vector3, health: number = 100) {
this.queueMessage({
type: 'spawn',
playerId: this.localPlayerId,
data: { x: position.x, y: position.y, z: position.z, health, animState: 'idle' },
timestamp: Date.now(),
})
}
sendMove(position: THREE.Vector3, rotation: number, animState: string) {
this.queueMessage({
type: 'move',
playerId: this.localPlayerId,
data: { x: position.x, y: position.y, z: position.z, rotation, animState },
timestamp: Date.now(),
})
}
sendAttack(damage: number, targetId: string) {
this.queueMessage({
type: 'attack',
playerId: this.localPlayerId,
data: { damage, targetId },
timestamp: Date.now(),
})
}
sendHit(targetId: string, damage: number, health: number) {
this.queueMessage({
type: 'hit',
playerId: targetId,
data: { damage, health },
timestamp: Date.now(),
})
}
sendDeath() {
this.queueMessage({
type: 'death',
playerId: this.localPlayerId,
data: {},
timestamp: Date.now(),
})
}
private queueMessage(msg: NetworkMessage) {
this.sendQueue.push(msg)
}
flush(dt: number) {
if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return
this.lastSend += dt * 1000
if (this.lastSend < this.sendInterval) return
this.lastSend = 0
while (this.sendQueue.length > 0) {
const msg = this.sendQueue.shift()
if (msg) {
this.ws.send(JSON.stringify(msg))
}
}
}
getPlayer(playerId: string): PlayerState | undefined {
return this.players.get(playerId)
}
getAllPlayers(): PlayerState[] {
return Array.from(this.players.values())
}
getLocalPlayerId(): string {
return this.localPlayerId
}
isConnected(): boolean {
return this.ws !== null && this.ws.readyState === WebSocket.OPEN
}
disconnect() {
if (this.ws) {
this.ws.close()
this.ws = null
}
} }
export const netfox = new NetfoxNetwork('ws://localhost:8080')
