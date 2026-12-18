// @ts-nocheck
import * as THREE from 'three'
// ============================================================================ // IMGUI_GODOT - Dear ImGui Debug UI (ported from Godot plugin) // Debug overlay for game parameters, FPS, player stats // ============================================================================
export interface DebugValue {
label: string
value: number | string | boolean
min?: number
max?: number
step?: number
onChange?: (val: number | string | boolean) => void }
export class ImGuiDebug {
private container!: HTMLElement
private values: Map<string, DebugValue> = new Map()
private visible: boolean = true
private fpsElement!: HTMLElement
private frameCount = 0
private lastTime = 0
private fps = 0
constructor() {
this.createUI()
this.startFPSCounter()
}
private createUI() {
this.container = document.createElement('div')
this.container.style.cssText =
'position: fixed;' +
'top: 10px;' +
'left: 10px;' +
'background: rgba(0, 0, 0, 0.8);' +
'color: #0f0;' +
'padding: 15px;' +
'border-radius: 8px;' +
'font-family: "Courier New", monospace;' +
'font-size: 14px;' +
'z-index: 9999;' +
'max-width: 300px;' +
'display: ' + (this.visible ? 'block' : 'none') + ';'
document.body.appendChild(this.container)
this.fpsElement = document.createElement('div')
this.fpsElement.style.cssText =
'color: #ff0;' +
'margin-bottom: 10px;' +
'border-bottom: 1px solid #333;' +
'padding-bottom: 5px;'
this.container.appendChild(this.fpsElement)
}
private startFPSCounter() {
const update = () => {
const now = performance.now()
this.frameCount++
if (now - this.lastTime >= 1000) {
this.fps = this.frameCount
this.frameCount = 0
this.lastTime = now
this.fpsElement.textContent = 'FPS: ' + this.fps
}
requestAnimationFrame(update)
}
requestAnimationFrame(update)
}
addValue(label: string, value: number | string | boolean, options: {
min?: number
max?: number
step?: number
onChange?: (val: number | string | boolean) => void
} = {}) {
this.values.set(label, { label, value, ...options })
this.render()
}
setValue(label: string, value: number | string | boolean) {
const val = this.values.get(label)
if (val) {
val.value = value
if (val.onChange) val.onChange(value)
this.render()
}
}
getValue(label: string): number | string | boolean | undefined {
return this.values.get(label)?.value
}
removeValue(label: string) {
this.values.delete(label)
this.render()
}
private render() {
if (!this.container) return
let html = '<div id="imgui_fps" style="color:#ff0;margin-bottom:5px;border-bottom:1px solid #333;padding-bottom:5px;">FPS: ' + this.fps + '</div>'
for (const [label, val] of this.values) {
let inputHtml = ''
if (typeof val.value === 'number' && val.min !== undefined && val.max !== undefined) {
const valStr = val.value as number
inputHtml = '<input type="range" min="' + val.min + '" max="' + val.max + '" step="' + (val.step ?? 0.1) + '" value="' + valStr + '" ' +
'style="width:100px;margin-left:10px;accent-color:#0f0;" id="imgui_range_' + label.replace(/\s/g, '_') + '">'
} else if (typeof val.value === 'boolean') {
const valBool = val.value as boolean
inputHtml = '<button onclick="window.imguiDebug.toggleBool(\'' + label + '\')" ' +
'style="background:' + (valBool ? '#0f0' : '#333') + ';color:#000;padding:2px 6px;border-radius:3px;font-size:12px;">' +
(valBool ? 'ON' : 'OFF') + '</button>'
} else {
inputHtml = '<span style="margin-left:10px;color:#ff0;">' + val.value + '</span>'
}
html += '<div style="margin:4px 0;display:flex;justify-content:space-between;align-items:center;">' +
label + inputHtml + '</div>'
}
html += '<div style="margin-top:10px;padding-top:5px;border-top:1px solid #333;font-size:11px;color:#666;">Press F3 to toggle</div>'
this.container.innerHTML = html
// Re-attach the FPS element (the previous one was detached by innerHTML)
this.fpsElement = this.container.querySelector('#imgui_fps') as HTMLElement
// Wire up range inputs
for (const [label, val] of this.values) {
if (typeof val.value === 'number' && val.min !== undefined && val.max !== undefined) {
const inputId = 'imgui_range_' + label.replace(/\s/g, '_')
const inputEl = document.getElementById(inputId)
if (inputEl) {
inputEl.oninput = (e) => {
const target = e.target as HTMLInputElement
val.value = parseFloat(target.value)
if (val.onChange) val.onChange(val.value)
}
}
}
}
}
toggle() {
this.visible = !this.visible
this.container.style.display = this.visible ? 'block' : 'none'
}
setVisible(visible: boolean) {
this.visible = visible
this.container.style.display = visible ? 'block' : 'none'
}
toggleBool(label: string) {
const val = this.values.get(label)
if (val && typeof val.value === 'boolean') {
val.value = !val.value
if (val.onChange) val.onChange(val.value)
this.render()
}
}
dispose() {
if (this.container && this.container.parentNode) {
this.container.parentNode.removeChild(this.container)
}
} }
export const imguiDebug = new ImGuiDebug()
// Expose globally for HTML button callbacks
if (typeof window !== 'undefined') {
  ;(window as any).imguiDebug = imguiDebug
}
