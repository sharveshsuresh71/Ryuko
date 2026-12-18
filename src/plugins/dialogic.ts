// @ts-nocheck
import * as THREE from 'three'
// ============================================================================ // DIALOGIC - Dialogue System (ported from Godot plugin) // Create dialogs, characters and scenes for conversations // ============================================================================
export interface DialogueLine {
speaker: string
text: string
duration?: number
sound?: string }
export interface DialogueTree {
id: string
lines: DialogueLine[]
choices?: DialogueChoice[]
onComplete?: () => void }
export interface DialogueChoice {
text: string
nextTreeId: string
condition?: () => boolean }
export class DialogueSystem {
private currentTree: DialogueTree | null = null
private lineIndex = 0
private isActive = false
private onLineChange?: (line: DialogueLine) => void
private onChoice?: (choices: DialogueChoice[]) => void
private onComplete?: () => void
private choiceUI: HTMLElement | null = null
private dialogueUI: HTMLElement | null = null
constructor() {
this.createDialogueUI()
}
private createDialogueUI() {
// Dialogue text box
this.dialogueUI = document.createElement('div')
this.dialogueUI.style.cssText = `       position: fixed;       bottom: 50px;       left: 50px;       right: 50px;       background: rgba(0, 0, 0, 0.8);       color: white;       padding: 20px;       border-radius: 10px;       border: 2px solid #8b4513;       font-family: 'MS Gothic', monospace;       font-size: 18px;       display: none;       pointer-events: none;       z-index: 1000;     `
document.body.appendChild(this.dialogueUI)
// Choice buttons container
this.choiceUI = document.createElement('div')
this.choiceUI.style.cssText = `       position: fixed;       bottom: 20px;       left: 50%;       transform: translateX(-50%);       display: flex;       flex-direction: column;       gap: 10px;       display: none;       z-index: 1001;     `
document.body.appendChild(this.choiceUI)
}
startTree(tree: DialogueTree, onLineChange?: (line: DialogueLine) => void, onChoice?: (choices: DialogueChoice[]) => void, onComplete?: () => void) {
this.currentTree = tree
this.lineIndex = 0
this.isActive = true
this.onLineChange = onLineChange
this.onChoice = onChoice
this.onComplete = onComplete
this.showLine(tree.lines[0])
}
private showLine(line: DialogueLine) {
if (!this.dialogueUI) return
this.dialogueUI.style.display = 'block'
this.dialogueUI.innerHTML = `<strong>${line.speaker}:</strong> ${line.text}`
if (this.choiceUI) this.choiceUI!.style.display = 'none'
if (this.onLineChange) this.onLineChange(line)
// Auto-advance after duration
if (line.duration && line.duration > 0) {
setTimeout(() => {
if (this.isActive) this.nextLine()
}, line.duration * 1000)
}
}
nextLine() {
if (!this.currentTree || !this.isActive) return
this.lineIndex++
if (this.lineIndex < this.currentTree.lines.length) {
this.showLine(this.currentTree.lines[this.lineIndex])
} else if (this.currentTree.choices && this.currentTree.choices.length > 0) {
this.showChoices(this.currentTree.choices)
} else {
this.endDialogue()
}
}
private showChoices(choices: DialogueChoice[]) {
if (!this.choiceUI || !this.dialogueUI) return
this.dialogueUI.style.display = 'none'
this.choiceUI.style.display = 'flex'
this.choiceUI.innerHTML = ''
const validChoices = choices.filter(c => !c.condition || c.condition())
validChoices.forEach(choice => {
const btn = document.createElement('button')
btn.textContent = choice.text
btn.style.cssText = `         padding: 12px 24px;         background: rgba(139, 69, 19, 0.8);         color: white;         border: 1px solid #d2b48c;         border-radius: 5px;         cursor: pointer;         font-family: 'MS Gothic', monospace;         font-size: 16px;         width: 200px;         text-align: left;       `
btn.onmouseenter = () => {
btn.style.background = 'rgba(160, 82, 45, 0.9)'
}
btn.onmouseleave = () => {
btn.style.background = 'rgba(139, 69, 19, 0.8)'
}
btn.onclick = () => {
this.choiceUI!.style.display = 'none'
const nextTree = this.getTreeById(choice.nextTreeId)
if (nextTree) {
this.startTree(nextTree, this.onLineChange, this.onChoice, this.onComplete)
} else {
this.endDialogue()
}
}
this.choiceUI!.appendChild(btn)
})
if (this.onChoice) this.onChoice(validChoices)
}
private getTreeById(id: string): DialogueTree | null {
// This would be looked up from a registry
return null
}
endDialogue() {
this.isActive = false
this.currentTree = null
this.lineIndex = 0
if (this.dialogueUI) this.dialogueUI.style.display = 'none'
if (this.choiceUI) this.choiceUI!.style.display = 'none'
if (this.onComplete) this.onComplete()
}
skip() {
if (!this.isActive) return
this.lineIndex = this.currentTree!.lines.length - 1
this.nextLine()
}
isDialogueActive(): boolean {
return this.isActive
} }
export const dialogueSystem = new DialogueSystem()
