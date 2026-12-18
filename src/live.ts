import * as THREE from 'three'
import { attachSummerBridge, type SummerBridgeHandle, type SummerBridgeOptions } from '@summer/bridge'
import type { createPlayer } from './player'
import { collisionLayer } from './colliders'

type Part = { dispose(): void; blocks?(x:number,z:number,feetY?:number,eyeHeight?:number):boolean; collision?:boolean }
type Slot = { create: unknown, args: unknown[], value: Part, nodes: THREE.Object3D[] }

// The viewport owns one renderer, one editor connection and one clock for its lifetime.
// Editing the game replaces only factories or inputs that actually changed.
function viewport() {
  const mount = document.querySelector<HTMLElement>('#app')!
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
  const canvas = renderer.domElement
  canvas.style.touchAction = 'none'
  mount.appendChild(canvas)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(68, 1, .08, 1200)
  function resize() {
    const w = Math.max(1, mount.clientWidth)
    const h = Math.max(1, mount.clientHeight)
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5, Math.sqrt(3_000_000 / (w*h))))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  resize()
  new ResizeObserver(resize).observe(mount)
  const options: SummerBridgeOptions = { scene, camera, renderer }
  return {
    scene, camera, renderer, canvas, options,
    bridge: undefined as SummerBridgeHandle | undefined,
    player: undefined as ReturnType<typeof createPlayer> | undefined,
    nativeCapture: false,
    parts: new Map<string, Slot>(), frame: 0, time: 0, levelVersion: 0,
    build: undefined as ((group:THREE.Object3D) => void) | undefined,
    // Stable callbacks let the build tool survive unrelated code changes.
    place: (item:object) => import.meta.hot?.send('summer:hand-edit',{op:'place',...item}),
    finish: (id:string,style:string) => import.meta.hot?.send('summer:hand-edit',{op:'finish',id,style}),
    turnStart: undefined as number | undefined,
    ground: (_x:number,_z:number,_headY?:number) => 0,
    support: (x:number,z:number,headY?:number):number => view.ground(x,z,headY),
    collisions: (_x:number, _z:number, _feetY?:number, _eyeHeight?:number) => false,
    solids: collisionLayer(scene,[]),
    blocks(x:number,z:number,feetY?:number,eyeHeight?:number):boolean {
      if (view.collisions(x,z,feetY,eyeHeight)) return true
      for (const [name,slot] of view.parts) {
        if (!environment.has(name) && slot.value.blocks?.(x,z,feetY,eyeHeight)) return true
      }
      return view.solids(view.time,x,z,feetY ?? view.ground(x,z),eyeHeight ?? 1.62,
        feetY === undefined ? undefined : view.player?.position)
    },
  }
}

const view: ReturnType<typeof viewport> = import.meta.hot?.data.view ?? viewport()
if (import.meta.hot) {
  import.meta.hot.data.view = view
  // Vite drops a module's old listeners before it evaluates its replacement.
  // Keep subscriptions off the frequently edited main module. Use only the
  // last committed callbacks, including while a draft fails on evaluation.
  const hot = import.meta.hot
  hot.on('summer:turn-started', () => { view.turnStart = performance.now() })
  hot.on('summer:finished', () => { view.turnStart = undefined })
  const restart = () => view.player?.reset()
  // The native host sends capture only on lock/unlock. Track it even when
  // a custom game owns the controls and there is no lake player.
  const walk = (event:Event) => {
    const captured = (event as CustomEvent).detail?.captured
    if (typeof captured === 'boolean') view.nativeCapture = captured
  }
  window.addEventListener('summer:walk', walk)
  window.addEventListener('summer:restart', restart, true)
  hot.dispose(() => {
    window.removeEventListener('summer:walk', walk)
    window.removeEventListener('summer:restart', restart, true)
  })
  hot.on('summer:asset-updated', ({paths}: {paths:string[]}) => updateTextures(paths))
  const reload = async () => {
    const path = view.options.activeScene
    if (path) await view.options.loadScene?.(path)
  }
  hot.on('summer:level-updated', () => { void reload().catch(console.error) })
}

// Match a live object by part name first. Large scenery uses the aimed
// patch of ground instead of a bounding box around the entire valley.
const environment = new Set(['mountains','valley','water','grass','summer','gameCompanion','player','site','pulse','hand','sound','swing','direction'])
const interactive = new Set(['boat','rowing','rowingChallenge'])
function subjects(name:string, slot:Slot) {
  if (environment.has(name)) return []
  return slot.nodes.filter(node => node.visible && (node instanceof THREE.Group || node instanceof THREE.Mesh))
}

// One faulty disposer must not leave a half-swapped world. A replacement
// player transfers capture to its successor, including during rollback.
function release(slot: Slot, key: string, keepLock = true) {
  try {
    if (key === 'player') (slot.value as ReturnType<typeof createPlayer>).dispose(keepLock)
    else slot.value.dispose()
  } catch (error) { console.warn(error) }
  for (const node of slot.nodes) if (node.parent === view.scene) node.removeFromParent()
}

export function edit() {
  const next = new Map<string, Slot>()
  const changed: THREE.Object3D[] = []
  let committed = false
  const previous = new Set(view.scene.children)
  const {ground, collisions, time} = view
  const {background, fog, environment:lighting} = view.scene
  const pose = view.player?.snapshot()
  const {enabled, type, autoUpdate, needsUpdate} = view.renderer.shadowMap
  const camera = view.camera.clone()
  const mount = view.canvas.parentElement!
  const ui = new Set(Array.from(mount.children))
  // A factory may throw after scene.add(), before returning dispose().
  // Module evaluation is synchronous. Roll back that draft before paint.
  queueMicrotask(() => {
    if (committed) return
    for (const [key,slot] of [...next].reverse()) {
      if (view.parts.get(key) !== slot) release(slot,key)
    }
    Object.assign(view, {ground, collisions, time})
    Object.assign(view.scene, {background, fog, environment:lighting})
    Object.assign(view.renderer.shadowMap, {enabled, type, autoUpdate, needsUpdate})
    if (pose) view.player?.restore(pose)
    view.camera.copy(camera,false)
    for (const node of [...view.scene.children]) if (!previous.has(node)) node.removeFromParent()
    for (const node of Array.from(mount.children)) if (!ui.has(node)) node.remove()
  })
  function part<A extends unknown[], T extends Part>(name:string, create:(...args:A) => T, ...args:A):T {
    if (next.has(name)) throw new Error('Duplicate part: ' + name)
    const old = view.parts.get(name)
    const same = old?.create === create && old.args.length === args.length &&
      args.every((arg,i) => Object.is(arg, old.args[i]))
    const count = view.scene.children.length
    const slot = same ? old : { create, args, value:create(...args), nodes:view.scene.children.slice(count) }
    if (!same) {
      const roots = subjects(name, slot)
      for (const node of roots) node.userData.summerPart = name
      if (view.bridge) changed.push(...roots)
    }
    next.set(name,slot)
    return slot.value as T
  }
  function commit(player: ReturnType<typeof createPlayer> | undefined, callbacks: Pick<SummerBridgeOptions,
    'activeScene' | 'getState' | 'loadScene' | 'setMode'>, build:(group:THREE.Object3D) => void,
    update?:(dt:number, playing:boolean) => void) {
    for (const [key,slot] of next) {
      const old = view.parts.get(key)
      if (!old || old === slot || key === 'player') continue
      const source = old.value as Part & {snapshot?():unknown}
      const target = slot.value as Part & {restore?(state:unknown):void}
      if (source.snapshot && target.restore) target.restore(source.snapshot())
    }
    if (player && view.player !== player) {
      if (pose) player.restore(pose)
      else if (view.nativeCapture) player.restore({...player.snapshot(), nativeCapture:true})
    }
    // A game can skip update(0) or fail only after restoring progress.
    // Advance the replacement one simulation step before retiring the
    // working scene. Never advance a reused game just because code changed.
    const game = next.get('game')
    const step = game && game !== view.parts.get('game') ? 1/60 : 0
    if (view.bridge) update?.(step, view.bridge.getMode() === 'play')
    // Rebuild from the committed slots only. Explicit part collision wins,
    // and mounted vehicles and objective markers handle their own interaction.
    const roots = []
    for (const [name,slot] of next) {
      if (environment.has(name) || interactive.has(name) || slot.value.blocks || slot.value.collision === false) continue
      // Pathfinders that query view.blocks must not collide with themselves.
      const playerOnly = slot.args.includes(view.blocks)
      for (const node of slot.nodes) roots.push({node,playerOnly})
    }
    const solids = collisionLayer(view.scene,roots)
    committed = true
    for (const [key,slot] of [...view.parts].reverse()) {
      if (next.get(key) !== slot) release(slot,key,!!player)
    }
    view.player = player
    view.parts = next
    view.solids = solids
    view.build = build
    view.renderer.shadowMap.needsUpdate = true
    Object.assign(view.options, callbacks)
    if (view.bridge) view.bridge.refreshSceneTree()
    else view.bridge = attachSummerBridge(view.options)
    for (const node of changed) if (node.parent) build(node)
    if (previous.size) edited('code')
    cancelAnimationFrame(view.frame)
    return view.bridge
  }
  function subject(paths:string[]) {
    for (const path of paths) {
      const key = path.slice(4,-3).toLowerCase().replace(/s$/, '')
      for (const [name,slot] of view.parts) {
        if (name.toLowerCase().replace(/s$/, '') !== key) continue
        const node = subjects(name,slot)[0]
        if (node) return node
      }
    }
  }
  // A queued frame can outlive its module during hot replacement.
  // Compare the committed map so a failed draft never stops the live game.
  return { view, part, commit, subject, current: () => view.parts === next }
}

// Local timing only. The first changed frame and the end of the agent
// turn are distinct events. HMR retains the start across module swaps.
export function edited(kind:'code' | 'level' | 'texture') {
  if (!import.meta.hot || view.turnStart === undefined) return
  const started = view.turnStart
  view.turnStart = undefined
  requestAnimationFrame(() => {
    import.meta.hot?.send('summer:edit-frame', {kind, ms:Math.round(performance.now()-started)})
  })
}

// Keep the same materials, UVs and animation. A single image is often
// shared across many meshes or used only by a shader (building finishes).
const revisions = new WeakMap<THREE.Texture, number>()
export function updateTextures(paths:string[]) {
  const urls = new Set(paths.map(path => new URL(path.replace(/^public\//,''), document.baseURI).pathname))
  const pending = new Map<string, Map<THREE.Texture, Set<THREE.Object3D>>>()
  const seen = new Map<THREE.Material, THREE.Texture[]>()
  for (const root of view.scene.children) root.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return
    for (const material of [node.material].flat()) {
      if (!(material instanceof THREE.Material)) continue
      let maps = seen.get(material)
      if (!maps) {
        const values:unknown[] = Object.values(material)
        if (material instanceof THREE.ShaderMaterial) {
          for (const uniform of Object.values(material.uniforms)) values.push(uniform.value)
        }
        if ('summerTextures' in material && Array.isArray(material.summerTextures)) {
          values.push(...material.summerTextures)
        }
        maps = values.filter((map):map is THREE.Texture => map instanceof THREE.Texture)
        seen.set(material,maps)
      }
      for (const map of maps) {
        if (!(map.image instanceof HTMLImageElement) || !map.image.src) continue
        const url = new URL(map.image.src)
        if (url.origin !== location.origin || !urls.has(url.pathname)) continue
        const group = pending.get(url.pathname) ?? new Map<THREE.Texture, Set<THREE.Object3D>>()
        pending.set(url.pathname,group)
        const owners = group.get(map) ?? new Set<THREE.Object3D>()
        if (root.userData.summerPart) owners.add(root)
        group.set(map,owners)
      }
    }
  })
  const announced = new Set<THREE.Object3D>()
  for (const [path, group] of pending) {
    const versions = new Map<THREE.Texture, number>()
    for (const map of group.keys()) {
      const next = (revisions.get(map) ?? 0) + 1
      revisions.set(map,next)
      versions.set(map,next)
    }
    const image = new Image()
    image.onload = () => {
      for (const [map,owners] of group) {
        if (revisions.get(map) !== versions.get(map)) continue
        map.image = image
        map.needsUpdate = true
        edited('texture')
        for (const owner of owners) {
          if (!owner.parent || announced.has(owner)) continue
          announced.add(owner)
          view.build?.(owner)
        }
      }
    }
    const url = new URL(path,document.baseURI)
    url.searchParams.set('t',String(Date.now()))
    image.src = url.href
  }
}
