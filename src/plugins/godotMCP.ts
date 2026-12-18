// @ts-nocheck
import * as THREE from 'three'
// ============================================================================ // GODOT_MCP - Model Context Protocol Bridge (ported from godot-mcp) // Allows AI agents to inspect and edit the game scene through MCP // ============================================================================
export interface MCPNode {
id: string
name: string
type: string
position: THREE.Vector3
rotation: THREE.Euler
scale: THREE.Vector3
visible: boolean
parentId: string | null
children: string[]
properties: Map<string, any> }
export interface MCPCommand {
id: string
type: 'get_scene' | 'get_node' | 'set_node_property' | 'create_node' | 'delete_node' | 'move_node' | 'rotate_node' | 'scale_node' | 'get_properties' | 'set_properties'
params: any
timestamp: number }
export interface MCPResponse {
id: string
success: boolean
data: any
error?: string }
export class GodotMCP {
private scene: THREE.Scene
private nodes: Map<string, MCPNode> = new Map()
private commandQueue: MCPCommand[] = []
private responseHandlers: Map<string, (response: MCPResponse) => void> = new Map()
private commandCounter = 0
private isConnected = false
private host: string = '127.0.0.1'
private port: number = 8787
private onCommand?: (command: MCPCommand) => void
private onConnect?: () => void
private onDisconnect?: () => void
constructor(scene: THREE.Scene, host: string = '127.0.0.1', port: number = 8787) {
this.scene = scene
this.host = host
this.port = port
}
/**    * Connect to MCP server    */
connect(): Promise<void> {
return new Promise((resolve, reject) => {
// In browser, use WebSocket
try {
const ws = new WebSocket(`ws://${this.host}:${this.port}`)
ws.onopen = () => {
this.isConnected = true
console.log(`GodotMCP: Connected to ${this.host}:${this.port}`)
if (this.onConnect) this.onConnect()
resolve()
}
ws.onclose = () => {
this.isConnected = false
console.log('GodotMCP: Disconnected')
if (this.onDisconnect) this.onDisconnect()
}
ws.onmessage = (event) => {
try {
const response: MCPResponse = JSON.parse(event.data as string)
this.handleResponse(response)
} catch (e) {
console.error('GodotMCP: Failed to parse response', e)
}
}
ws.onerror = (error) => {
console.error('GodotMCP: WebSocket error', error)
reject(error)
}
// Store reference for sending
;(this as any).ws = ws
} catch (e) {
reject(e)
}
})
}
/**    * Disconnect from MCP server    */
disconnect() {
const ws = (this as any).ws as WebSocket | undefined
if (ws) {
ws.close()
}
this.isConnected = false
}
/**    * Check if connected    */
isConnectedNow(): boolean {
return this.isConnected
}
/**    * Send a command to the MCP server    */
sendCommand(command: Omit<MCPCommand, 'id' | 'timestamp'>): Promise<MCPResponse> {
return new Promise((resolve, reject) => {
const id = `cmd_${++this.commandCounter}`
const fullCommand: MCPCommand = {
...command,
id,
timestamp: Date.now(),
}
this.responseHandlers.set(id, resolve)
this.commandQueue.push(fullCommand)
if (this.onCommand) this.onCommand(fullCommand)
// Send via WebSocket if connected
const ws = (this as any).ws as WebSocket | undefined
if (ws && ws.readyState === WebSocket.OPEN) {
ws.send(JSON.stringify(fullCommand))
} else {
// Queue for later
console.warn('GodotMCP: Not connected, command queued')
}
})
}
private handleResponse(response: MCPResponse) {
const handler = this.responseHandlers.get(response.id)
if (handler) {
handler(response)
this.responseHandlers.delete(response.id)
}
}
/**    * Get the entire scene as nodes    */
async getScene(): Promise<MCPNode[]> {
const response = await this.sendCommand({ type: 'get_scene', params: {} })
return response.success ? response.data : []
}
/**    * Get a specific node    */
async getNode(nodeId: string): Promise<MCPNode | null> {
const response = await this.sendCommand({ type: 'get_node', params: { nodeId } })
return response.success ? response.data : null
}
/**    * Set a node property    */
async setNodeProperty(nodeId: string, property: string, value: any): Promise<boolean> {
const response = await this.sendCommand({
type: 'set_node_property',
params: { nodeId, property, value },
})
return response.success
}
/**    * Create a new node    */
async createNode(params: {
name: string
type: string
position?: THREE.Vector3
rotation?: THREE.Euler
scale?: THREE.Vector3
parentId?: string
}): Promise<MCPNode | null> {
const response = await this.sendCommand({
type: 'create_node',
params: {
...params,
position: params.position?.toArray(),
rotation: params.rotation?.toArray(),
scale: params.scale?.toArray(),
},
})
return response.success ? response.data : null
}
/**    * Delete a node    */
async deleteNode(nodeId: string): Promise<boolean> {
const response = await this.sendCommand({
type: 'delete_node',
params: { nodeId },
})
return response.success
}
/**    * Move a node    */
async moveNode(nodeId: string, position: THREE.Vector3): Promise<boolean> {
const response = await this.sendCommand({
type: 'move_node',
params: { nodeId, position: position.toArray() },
})
return response.success
}
/**    * Rotate a node    */
async rotateNode(nodeId: string, rotation: THREE.Euler): Promise<boolean> {
const response = await this.sendCommand({
type: 'rotate_node',
params: { nodeId, rotation: rotation.toArray() },
})
return response.success
}
/**    * Scale a node    */
async scaleNode(nodeId: string, scale: THREE.Vector3): Promise<boolean> {
const response = await this.sendCommand({
type: 'scale_node',
params: { nodeId, scale: scale.toArray() },
})
return response.success
}
/**    * Get node properties    */
async getProperties(nodeId: string): Promise<Map<string, any> | null> {
const response = await this.sendCommand({
type: 'get_properties',
params: { nodeId },
})
return response.success ? new Map(Object.entries(response.data)) : null
}
/**    * Set node properties    */
async setProperties(nodeId: string, properties: Map<string, any>): Promise<boolean> {
const response = await this.sendCommand({
type: 'set_properties',
params: { nodeId, properties: Object.fromEntries(properties) },
})
return response.success
}
/**    * Scan the Three.js scene and create MCP nodes    */
scanScene() {
this.nodes.clear()
this.scene.traverse((object) => {
if (object === this.scene) return
const node: MCPNode = {
id: object.uuid,
name: object.name || object.type,
type: object.type,
position: object.position.clone(),
rotation: object.rotation.clone(),
scale: object.scale.clone(),
visible: object.visible,
parentId: object.parent ? object.parent.uuid : null,
children: object.children.map(c => c.uuid),
properties: new Map(),
}
// Store custom properties
if (object.userData) {
for (const [key, value] of Object.entries(object.userData)) {
node.properties.set(key, value)
}
}
this.nodes.set(object.uuid, node)
})
return this.nodes
}
/**    * Get all nodes    */
getNodes(): Map<string, MCPNode> {
return this.nodes
}
/**    * Get a node by ID    */
getNodeById(id: string): MCPNode | undefined {
return this.nodes.get(id)
}
/**    * Set command callback    */
setOnCommand(callback: (command: MCPCommand) => void) {
this.onCommand = callback
}
/**    * Set connect callback    */
setOnConnect(callback: () => void) {
this.onConnect = callback
}
/**    * Set disconnect callback    */
setOnDisconnect(callback: () => void) {
this.onDisconnect = callback
} }
export const godotMCP = new GodotMCP(new THREE.Scene())
