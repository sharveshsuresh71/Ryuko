import * as THREE from 'three'
import { createBuilding, refinish } from './buildings'
import type { Finishes } from './materials'
import type { construction } from './construction'

const kinds = ['house','bridge','tower'] as const
const styles = ['cottage','brick','timber','stone','industrial'] as const
const swatches = ['plaster','brick','planks','fieldstone','metal']
type Selection = {id:string, group:THREE.Group, style?:string, finishes?:Finishes}
type Kind = typeof kinds[number]
type Placement = { kind:Kind, style:typeof styles[number], x:number, z:number, yaw:number }
type Site = ReturnType<typeof construction>

// Tiny elevations follow the actual kit silhouettes, including the arched deck and lantern spire.
const icons = [
  '<path fill="#f5dfae" d="M4 16 18 5l14 11v14H4z"/><path fill="#c75940" d="M1 16 18 2l17 14-3 2L18 7 4 18z"/><path fill="#5f4339" d="M15 21h6v9h-6zM7 20h5v5H7zM24 20h5v5h-5z"/>',
  '<path fill="#94d9eb" d="M1 28q4 2 8 0t8 0 8 0 9 0v2H1z"/><path stroke="#edbe87" stroke-width="4" fill="none" d="M2 25q16-14 32 0"/><path stroke="#d09266" stroke-width="2.5" fill="none" d="M3 25V13m30 12V13M3 16q15-13 30 0M18 8v10"/>',
  '<path fill="#dfcca6" d="M9 31h18L24 9H12z"/><path fill="#bc5540" d="M18 1 7 12h22z"/><path fill="#60483b" d="M9 20h18v2H9zM15 25h6v6h-6z"/><path fill="#ffe495" d="M13 14h4v4h-4zM19 14h4v4h-4z"/>',
]

function picker() {
  const hud = document.createElement('div')
  hud.dataset.handPicker = ''
  hud.hidden = true
  hud.innerHTML = `
    <style>
      #app[data-hand] [data-summer-controls] footer { display:none }
      [data-hand-picker] { position:absolute; inset:0; z-index:5; pointer-events:none;
        color:white; font:500 12px/18px -apple-system,BlinkMacSystemFont,sans-serif }
      [data-hand-picker][hidden] { display:none !important }
      [data-hand-picker] :is(header,footer) { position:absolute; left:50%; transform:translateX(-50%);
        display:flex; align-items:center; white-space:nowrap; background:#100f0b95; border-radius:18px;
        backdrop-filter:blur(14px) saturate(150%); -webkit-backdrop-filter:blur(14px) saturate(150%);
        box-shadow:inset 0 0 0 1px #ffffff25, 0 4px 16px #0001 }
      [data-hand-picker] header { top:14px; gap:3px; padding:4px }
      [data-hand-picker] span { display:flex; align-items:center; gap:6px }
      [data-hand-picker] header span { padding:4px 8px; border-radius:14px; text-transform:capitalize }
      [data-hand-picker] header span[aria-current=true] { background:#fff2; box-shadow:inset 0 0 0 1px #ffffff48 }
      [data-hand-picker] header span[aria-current=false] { opacity:.72 }
      [data-hand-picker] header i { width:31px; height:31px; border-radius:9px;
        background-size:cover; box-shadow:inset 0 0 0 1px #fff3 }
      [data-hand-picker]:not([data-finishing]) .swatches,
      [data-hand-picker][data-finishing] :is(.builds,.turn),
      [data-hand-picker] .swatches span[aria-current=false] em { display:none }
      @media (max-width:420px) {
        [data-hand-picker] .swatches span { flex-direction:column; padding:3px 5px; gap:2px }
      }
      [data-hand-picker] kbd { background:#ffffff1a; padding:0 4px; border-radius:5px;
        box-shadow:inset 0 0 0 1px #ffffff33; font:600 11px/18px -apple-system,sans-serif }
      [data-hand-picker] footer { bottom:10px; padding:5px 13px; gap:14px }
      [data-hand-picker] output { text-transform:capitalize }
      @media (max-width:470px) { [data-hand-picker] em { display:none } [data-hand-picker] footer { gap:8px } }
      [data-hand-picker] em { font-style:normal }
    </style>
    <header class="builds" aria-label="Build by hand">${kinds.map((kind,i) =>
      `<span><kbd>${i+1}</kbd><svg width="32" height="32" viewBox="0 0 36 36" aria-hidden="true">${icons[i]}</svg><em>${kind}</em></span>`).join('')}
    </header>
    <header class="swatches" aria-label="Compare finishes">${styles.map((style,i) =>
      `<span aria-label="${style}"><kbd>${i+1}</kbd><i style="background-image:url('./summer/materials/${swatches[i]}_albedo.png')"></i><em>${style}</em></span>`).join('')}
    </header>
    <footer aria-label="Build controls">
      <span role="status"></span><span class="turn"><kbd>R</kbd>Turn</span>
      <span><kbd>F</kbd><output></output></span><span><kbd>Esc</kbd>Cancel</span>
    </footer>`
  return hud
}

export function createHand(scene:THREE.Scene, camera:THREE.PerspectiveCamera,
  canvas:HTMLCanvasElement, site:Site, onPlace:(item:Placement)=>void,
  onFinish:(id:string,style:typeof styles[number])=>void) {
  if (!import.meta.hot) return {update(_playing:boolean) {}, dispose() {}}
  const mount = canvas.parentElement!
  const hud = picker()
  mount.append(hud)
  const labels = hud.querySelectorAll('.builds span')
  const samples = hud.querySelectorAll('.swatches span')
  let selected:Selection | undefined
  let sample = 0
  const styleName = hud.querySelector('output')!
  const action = hud.querySelector('footer span')!
  const events = new AbortController()
  let active = false, playing = false, pick = 0, turn = 0, finish = 0
  let ghost:THREE.Group | undefined
  let displayed:Placement | undefined
  let last:ReturnType<Site['target']>
  let shape = ''
  const materials = new Set<THREE.MeshStandardMaterial>()
  const point = new THREE.Vector3()

  function release() {
    ghost?.removeFromParent()
    ghost?.traverse(child => {
      if (child instanceof THREE.Mesh) child.geometry.dispose()
    })
    for (const material of materials) material.dispose()
    materials.clear()
    ghost = undefined
    shape = ''
  }

  let status = ''
  function hint(text:string) {
    if (status === text) return
    action.innerHTML = status = text
  }

  function preview() {
    const target = last = site.target()
    const kind = kinds[pick]
    const style = styles[finish]
    const spot = kind === 'bridge' ? target?.bridge : target?.sites[0]
    displayed = undefined
    if (ghost) ghost.visible = false
    if (!spot) {
      hint(kind === 'bridge' ? 'Aim along an open shoreline' : 'Look for open ground')
      return
    }
    const [x,z,facing] = spot
    const yaw = facing + turn*Math.PI/2
    if (kind === 'bridge' && (Math.hypot(camera.position.x-x,camera.position.z-z)<5.6 ||
      site.ids().some(id => {
        const other = site.object(id)
        return other && Math.hypot(other.position.x-x,other.position.z-z)<(other.name==='bridge'?11:9.6)
      }))) {
      hint('Aim farther across the water')
      return
    }
    const {y,depth,drop} = site.foundation(kind,x,z,yaw)
    const next = [kind,style,Math.round(depth*10),Math.round(drop*10)].join('/')
    if (!ghost || shape !== next) {
      release()
      shape = next
      ghost = createBuilding(kind,undefined,style,undefined,depth,drop)
      ghost.name = 'Placement preview'
      ghost.traverse(child => {
        if (!(child instanceof THREE.Mesh)) return
        child.castShadow = child.receiveShadow = false
        materials.add(child.material)
      })
      // The original World Builder's cobalt glass. All geometry and texture
      // coordinates are the same as the final object. Never add a collider.
      for (const m of materials) {
        m.transparent = true
        m.depthWrite = false
        m.color.setRGB(.58,.70,1)
        m.emissive.setRGB(.012,.06,.30)
      }
      scene.add(ghost)
    }
    ghost.position.set(x,y,z)
    ghost.rotation.y = yaw
    displayed = {kind, style, x,z,yaw}
  }

  // The choice stays attached to the same object as the creator walks around.
  // An incoming edit always wins over a local preview, including on cancel.
  function unchanged(item:Selection) {
    const {id,group,style,finishes} = item
    return site.object(id) === group && group.userData.style === style && group.userData.finishes === finishes
  }
  function compare() {
    const id = site.target()?.focus?.id
    if (!id) return
    const group = site.object(id)
    if (!group || !kinds.some(kind => kind === group.name)) return
    const {style,finishes} = group.userData
    selected = {id,group,style,finishes}
    sample = (styles.indexOf(style ?? 'cottage')+1)%styles.length
    setActive(true)
  }

  function refresh() {
    if (selected) {
      if (!unchanged(selected)) return setActive(false)
      samples.forEach((el,i) => el.setAttribute('aria-current',String(i===sample)))
      styleName.textContent = styles[sample]
      hint('<kbd>Click</kbd>Apply')
      refinish(selected.group,styles[sample])
      return
    }
    labels.forEach((el,i) => el.setAttribute('aria-current',String(i===pick)))
    styleName.textContent = styles[finish]
    preview()
  }
  function setActive(on:boolean) {
    if (on === active) return
    active = on
    hud.hidden = !on
    mount.toggleAttribute('data-hand',on)
    hud.toggleAttribute('data-finishing',on && !!selected)
    if (on) refresh()
    else {
      if (selected && unchanged(selected)) refinish(selected.group,selected.style,selected.finishes)
      selected = undefined
      release()
      displayed = undefined
      last = undefined
    }
    window.dispatchEvent(new CustomEvent('summer:hand',{detail:{active}}))
  }
  function update(isPlaying:boolean) {
    playing = isPlaying
    if (!active) return
    if (playing) return setActive(false)
    if (selected) {
      if (!unchanged(selected)) setActive(false)
      return
    }
    if (last !== site.target()) preview()
    if (!displayed || !ghost) return
    // Near the eyes, let the person see through to where the feet land.
    const near = displayed.kind === 'bridge' ? 10 : displayed.kind === 'tower' ? 9 : 5.5
    const range = camera.position.distanceTo(ghost.position)/near
    const fade = .28 + .72*THREE.MathUtils.smoothstep(range,1.1,2.6)
    for (const m of materials) m.opacity = .72*fade
    // Never commit a preview after a rapid turn has sent it off-screen.
    point.copy(ghost.position)
    point.y += displayed.kind === 'bridge' ? .6 : 1.6
    point.project(camera)
    ghost.visible = Math.abs(point.x)<1 && Math.abs(point.y)<1 && Math.abs(point.z)<1
    hint(ghost.visible ? '<kbd>Click</kbd>Place' : 'Look toward the ground')
  }

  window.addEventListener('summer:walk',event => {
    const input = (event as CustomEvent).detail
    if (input?.captured === false) return setActive(false)
    if (!input?.down || playing || mount.hasAttribute('data-direction')) return
    const code = input.code
    if (code === 'KeyB') return setActive(!active)
    if (!active) {
      if (code === 'KeyF') compare()
      return
    }
    if (code === 'Escape' || code === 'Tab') return setActive(false)
    if (selected) {
      if (!unchanged(selected)) return setActive(false)
      if (code === 'MouseLeft') {
        const item = selected
        selected = undefined
        setActive(false)
        onFinish(item.id,styles[sample])
        // Keep the preview on screen until the authoritative level arrives.
        // Revert if a failed save left the previous level intact.
        window.setTimeout(() => {
          if (!events.signal.aborted && selected?.group !== item.group && unchanged(item))
            refinish(item.group,item.style,item.finishes)
        },2500)
        return
      }
      if (code === 'KeyF') sample = (sample+1)%styles.length
      else if (/^Digit[1-5]$/.test(code)) sample = Number(code.at(-1))-1
      else return
      return refresh()
    }
    if (code === 'MouseLeft') {
      // Commit the exact pose the creator saw, even if the view moved since.
      if (displayed && ghost?.visible) {
        const item = displayed
        setActive(false)
        onPlace(item)
      }
      return
    }
    if (code === 'KeyF') finish = (finish+1)%styles.length
    else if (code === 'KeyR') turn = (turn+1)%4
    else if (/^Digit[123]$/.test(code)) { pick = Number(code.at(-1))-1; turn = 0 }
    else return
    refresh()
  },{signal:events.signal})
  window.addEventListener('blur',()=>setActive(false),{signal:events.signal})
  return { update, dispose() { events.abort(); setActive(false); hud.remove() } }
}
