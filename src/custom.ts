import * as THREE from 'three'
import type { edit } from './live'

// src/game.ts exports one factory. Sketch owns the clock, renderer, controls,
// live reload and test runs. Export default null to reopen the lake.
// Read input inside update. A live run sleeps in memory during a test, so
// use on() for extra window events. signal is for disposing async work.
export type Game = (world: {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  canvas: HTMLCanvasElement
  hud: HTMLDivElement
  keys: ReadonlySet<string>
  pressed: ReadonlySet<string>
  // x/y are Three.js normalized screen coordinates. dx/dy are accumulated
  // mouse deltas for this frame, positive right/down. Native look is relative.
  pointer: Readonly<{x:number;y:number;dx:number;dy:number}>
  on<K extends keyof WindowEventMap>(type:K, handler:(event:WindowEventMap[K]) => void):void
  signal: AbortSignal
}) => {
  update(dt:number):void
  state?():Record<string,unknown>
  snapshot?():unknown
  restore?(snapshot:unknown):void
  dispose?():void
}

// Only dispose resources from the game's own scene. The bridge, helper
// objects, companion, camera and canvas all outlive the game.
function clearScene(scene:THREE.Scene) {
  const assets = new Set<{dispose():void}>()
  if (scene.background instanceof THREE.Texture) assets.add(scene.background)
  if (scene.environment) assets.add(scene.environment)
  scene.traverse(node => {
    if (node instanceof THREE.InstancedMesh) assets.add(node)
    if (node instanceof THREE.SkinnedMesh && node.skeleton) assets.add(node.skeleton)
    if (node instanceof THREE.Light) assets.add(node)
    if ('geometry' in node && node.geometry instanceof THREE.BufferGeometry) assets.add(node.geometry)
    if (!('material' in node)) return
    for (const material of [node.material].flat()) {
      if (!(material instanceof THREE.Material)) continue
      assets.add(material)
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) assets.add(value)
      if (material instanceof THREE.ShaderMaterial) {
        for (const {value} of Object.values(material.uniforms)) if (value instanceof THREE.Texture) assets.add(value)
      }
    }
  })
  scene.clear()
  for (const asset of assets) {
    try { asset.dispose() } catch (error) { console.warn(error) }
  }
}

function createRun(game:Game, canvas:HTMLCanvasElement, aspect:number) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xaed5ea)
  const camera = new THREE.PerspectiveCamera(55,aspect,.05,2000)
  camera.position.set(0,2.8,9)
  camera.lookAt(0,1,0)
  const events = new AbortController()
  const keys = new Set<string>(), pressed = new Set<string>()
  const pointer = {x:0,y:0,dx:0,dy:0}
  const hud = document.createElement('div')
  hud.dataset.gameHud = ''
  hud.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:2'

  function on<K extends keyof WindowEventMap>(type:K, handler:(event:WindowEventMap[K]) => void) {
    window.addEventListener(type, e => { if (hud.isConnected && !hud.hidden) handler(e) }, {signal:events.signal})
  }
  let api: ReturnType<Game> | undefined
  function dispose() {
    events.abort()
    hud.remove()
    scene.removeFromParent()
    try { api?.dispose?.() } catch (error) { console.warn(error) }
    clearScene(scene)
  }
  try {
    api = game({scene,camera,canvas,hud,keys,pressed,pointer,on,signal:events.signal})
    if (typeof api?.update !== 'function') throw new Error('src/game.ts must return { update(dt) { … } }')
    if (!scene.getObjectByProperty('isLight',true)) {
      const key = new THREE.DirectionalLight(0xffe5bd,2.3)
      key.position.set(4,8,3)
      scene.add(new THREE.HemisphereLight(0xe4f4ff,0xb0a197,1.8),key)
    }
    // Initialize the run. On hot edits, commit checks the restored run
    // with a positive step before discarding the previous game.
    api.update(0)
    return {api,scene,camera,hud,keys,pressed,pointer,dispose,failed:false}
  } catch (error) {
    dispose()
    throw error
  }
}

export function createGame(game:Game, view:ReturnType<typeof edit>['view']) {
  const {scene,camera,canvas} = view
  // A normal editor camera owns W/E/R and pointer gestures for its gizmos.
  const gameCamera = () => !view.bridge || view.bridge.getActiveCamera() === camera
  const fresh = () => createRun(game,canvas,camera.aspect)
  let live = fresh()
  let active = live
  const root = new THREE.Group()
  root.name = 'Game'
  scene.add(root)
  const events = new AbortController(), {signal} = events
  function present() {
    const hidden = !gameCamera()
    if (active.hud.hidden !== hidden) {
      active.hud.hidden = hidden
      if (hidden) clearKeys()
    }
    const source = active.scene, eye = active.camera
    scene.background = source.background
    scene.environment = source.environment
    scene.fog = source.fog
    eye.getWorldPosition(camera.position)
    eye.getWorldQuaternion(camera.quaternion)
    camera.up.copy(eye.up)
    if (camera.fov !== eye.fov || camera.zoom !== eye.zoom ||
        camera.near !== eye.near || camera.far !== eye.far) {
      camera.fov = eye.fov
      camera.zoom = eye.zoom
      camera.near = eye.near
      camera.far = eye.far
      camera.updateProjectionMatrix()
    }
  }
  function clearFrame() {
    active.pressed.clear()
    active.pointer.dx = active.pointer.dy = 0
  }
  function clearKeys() {
    active.keys.clear()
    clearFrame()
  }
  function show(next:typeof live) {
    clearKeys()
    active.scene.removeFromParent()
    active.hud.remove()
    active = next
    root.add(active.scene)
    canvas.parentElement!.append(active.hud)
    present()
  }
  try { show(live) }
  catch (error) {
    // If the game's camera fails during presentation, this factory has
    // no slot yet. Release its window listeners and scene here.
    live.dispose()
    root.removeFromParent()
    throw error
  }

  // Leave the live run in memory, detached from rendering and input.
  // Even the smallest game needs no serialization code for a test run.
  function setMode(test:boolean) {
    if (test === (active !== live)) return
    const previous = active
    show(test ? fresh() : live)
    if (!test) previous.dispose()
    if (view.parts.get('game')?.value === controls) view.bridge?.refreshSceneTree()
  }
  function restart() {
    const previous = active
    show(fresh())
    if (previous === live) live = active
    previous.dispose()
    if (view.parts.get('game')?.value === controls) view.bridge?.refreshSceneTree()
  }

  function key(code:string, down:boolean) {
    if (!down) return active.keys.delete(code)
    if (active.keys.has(code)) return
    active.keys.add(code)
    active.pressed.add(code)
  }
  function move(dx:number,dy:number) {
    const sensitivity = Number(canvas.parentElement?.dataset.sensitivity) || 1
    active.pointer.dx += dx * sensitivity
    active.pointer.dy += dy * sensitivity
  }
  function point(event:PointerEvent) {
    if (document.pointerLockElement === canvas) {
      active.pointer.x = active.pointer.y = 0
      return
    }
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    active.pointer.x = (event.clientX - rect.left) * 2 / rect.width - 1
    active.pointer.y = 1 - (event.clientY - rect.top) * 2 / rect.height
  }

  // In a native overlay GPUI owns the page. In Play or an export the same
  // actions arrive as DOM events. Treat a native completed click as a pulse.
  window.addEventListener('summer:walk', e => {
    const data = (e as CustomEvent).detail
    if (!data || data.captured === false) return clearKeys()
    if (data.captured === true) active.pointer.x = active.pointer.y = 0
    if (Number.isFinite(data.dx) && Number.isFinite(data.dy)) move(data.dx,data.dy)
    if (typeof data.code !== 'string' || typeof data.down !== 'boolean') return
    if (data.code === 'KeyN') return
    if (data.code === 'MouseLeft' && data.down) active.pressed.add('MouseLeft')
    else key(data.code, data.down)
  }, {signal})
  window.addEventListener('keydown', e => {
    if (!gameCamera() || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return
    const target = e.target === window ? document.activeElement : e.target
    if (target !== canvas && target !== document.body && target !== document.documentElement) return
    if (e.code === 'Tab' || e.code === 'Escape') return clearKeys()
    if (e.repeat || e.code === 'KeyN') return
    key(e.code, true)
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
  }, {signal})
  window.addEventListener('keyup', e => key(e.code, false), {signal})
  window.addEventListener('pointerdown', e => {
    if (e.target !== canvas || e.button !== 0 || !gameCamera()) return
    point(e)
    key('MouseLeft', true)
  }, {signal,capture:true})
  window.addEventListener('pointermove', e => {
    if (e.target !== canvas || !gameCamera()) return
    point(e)
    move(e.movementX,e.movementY)
  }, {signal,capture:true})
  window.addEventListener('pointerup', e => {
    if (e.button === 0) key('MouseLeft', false)
  }, {signal,capture:true})
  window.addEventListener('pointercancel', clearKeys, {signal,capture:true})
  window.addEventListener('blur', clearKeys, {signal})
  window.addEventListener('focusin', e => { if (e.target !== canvas) clearKeys() }, {signal})
  window.addEventListener('summer:restart', restart, {signal})
  window.addEventListener('summer:settings', e => {
    if ((e as CustomEvent).detail?.typing) clearKeys()
  }, {signal})
  window.addEventListener('summer:scene', e => {
    if (!(e as CustomEvent).detail) clearKeys()
  }, {signal})
  document.addEventListener('visibilitychange', clearKeys, {signal})

  const controls = {
    collision:false,
    testing: () => active !== live,
    setMode,
    restart,
    update(dt:number) {
      if (active.pressed.has('KeyR')) restart()
      if (active.camera.aspect !== camera.aspect) {
        active.camera.aspect = camera.aspect
        active.camera.updateProjectionMatrix()
      }
      // Report a runtime error once. Keep the renderer, restart and HMR
      // responsive instead of flooding the bridge on every animation frame.
      try {
        if (!active.failed) active.api.update(dt)
      } catch (error) {
        active.failed = true
        throw error
      } finally {
        clearFrame()
      }
      present()
    },
    state:()=>active.api.state?.() ?? {},
    snapshot:()=>({
      live:live.api.snapshot?.(), test:active !== live,
      run:active !== live ? active.api.snapshot?.() : undefined,
      held:[...active.keys], x:active.pointer.x, y:active.pointer.y,
    }),
    restore(saved:{live:unknown,test:boolean,run:unknown,held:string[],x:number,y:number}) {
      if (saved.live !== undefined) live.api.restore?.(saved.live)
      if (saved.test) {
        show(fresh())
        if (saved.run !== undefined) active.api.restore?.(saved.run)
      }
      for (const code of saved.held ?? []) active.keys.add(code)
      active.pointer.x = saved.x ?? 0
      active.pointer.y = saved.y ?? 0
    },
    dispose() {
      events.abort()
      if (active !== live) active.dispose()
      live.dispose()
      root.removeFromParent()
    },
  }
  return controls
}
