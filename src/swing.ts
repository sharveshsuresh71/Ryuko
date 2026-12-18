import { profile } from './profile'
import * as THREE from 'three'
import type { createPlayer } from './player'

type Player = ReturnType<typeof createPlayer>
type Phase = 'available' | 'ready' | 'tethered' | 'coasting' | 'missed' | 'finished'
const {sin, cos, PI, hypot} = Math
const altitude = 30

// Nothing is mounted for a world without this mechanic.
export function createSwing(scene:THREE.Scene, camera:THREE.PerspectiveCamera, canvas:HTMLCanvasElement, player:Player) {
  let run: ReturnType<typeof course> | undefined
  return {
    collision:false,
    update(dt:number, playing:boolean, enabled:unknown) {
      if (enabled !== true) {
        run?.dispose()
        run = undefined
        return
      }
      run ??= course(scene,camera,canvas,player)
      run.update(dt,playing)
    },
    state: () => run?.state() ?? null,
    save: () => run?.save(),
    resume(saved:NonNullable<ReturnType<ReturnType<typeof course>['save']>>) {
      run ??= course(scene,camera,canvas,player)
      run.resume(saved)
    },
    dispose() { run?.dispose() },
  }
}

function course(scene:THREE.Scene,camera:THREE.PerspectiveCamera,canvas:HTMLCanvasElement,player:Player) {
  const root = new THREE.Group()
  root.name = 'Sky relay'
  root.userData.collision = false
  const points = [0,3,-3,-1,6,0].map((x,i)=>new THREE.Vector3(x,altitude,30-i*21))
  const last = points.length-1
  const rock = new THREE.MeshStandardMaterial({color:0x69556c, flatShading:true})
  const moss = new THREE.MeshStandardMaterial({color:0x85b275, flatShading:true})
  const gold = new THREE.MeshBasicMaterial({color:0xffcd58})
  const ivory = new THREE.MeshBasicMaterial({color:0xfffadc})
  const teal = new THREE.MeshBasicMaterial({color:0x59edfc})
  const shard = new THREE.OctahedronGeometry(1)
  const rim = new THREE.TorusGeometry(1,.018,5,40)
  const lip = new THREE.CylinderGeometry(1,1.04,.42,12)
  const body = new THREE.CylinderGeometry(1,.5,2.6,12)
  const pad = new THREE.Group()
  const radii = [4.9,4.8,4.45,4,3.7,3.35]
  for (const [i,p] of points.entries()) {
    const island = new THREE.Group()
    const r = radii[i]
    island.position.copy(p)
    const soil = new THREE.Mesh(body,rock), turf = new THREE.Mesh(lip,moss)
    turf.position.y = -.21
    turf.scale.set(r,1,r)
    soil.position.y = -1.72
    soil.scale.set(r*1.04,1,r*1.04)
    const edge = new THREE.Mesh(rim,i===last ? gold : ivory)
    edge.scale.setScalar(r*.89)
    edge.rotation.x = PI/2
    island.add(soil,turf,edge)
    for (let j=0; j<8; j++) {
      const a = j*PI/4
      const stone = new THREE.Mesh(shard,j%4 === 0 ? teal : rock)
      stone.position.set(cos(a)*r*.45,-2.5,sin(a)*r*.45)
      stone.scale.set(1.24,2+.8*sin(i*19+j*4),1.24)
      island.add(stone)
    }
    root.add(island)
  }
  const pin = new THREE.Mesh(shard,gold), halo = new THREE.Mesh(rim,ivory)
  pin.scale.set(.48,.95,.48)
  halo.scale.setScalar(1.08)
  pad.add(pin,halo)
  const target = new THREE.Mesh(rim,teal)
  target.rotation.x = PI/2
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(.044,.024,1,6),teal)
  const up = new THREE.Vector3(0,1,0)
  const hand = new THREE.Vector3()
  root.add(pad,target,cord)
  scene.add(root)
  const mount = canvas.parentElement!
  const hud = document.createElement('div')
  hud.style.cssText = 'position:absolute;top:5%;left:50%;transform:translateX(-50%);color:#fff;white-space:nowrap;text-align:center;background:#0e1823ae;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);padding:9px 16px;border-radius:24px;font:550 14px/1.25 -apple-system,system-ui,sans-serif;font-variant-numeric:tabular-nums;pointer-events:none'
  mount.append(hud)
  const events = new AbortController()
  const options = {signal:events.signal}
  let phase:Phase = 'available', playing = false, index = 0, elapsed = 0
  let saved:ReturnType<Player['snapshot']> | undefined
  let age = 0, q = false, best = 0, record = false
  const bestKey = 'summer.swing.relay.v1'
  try { best = Number(profile.getItem(bestKey)) || 0 } catch { /* session only */ }
  const pos = points[0].clone(), start = pos.clone(), along = pos.clone()
  let horizontal = 0, vertical = 0, vx = 0, vy = 0, scale = 1
  const blocked = () => player.riding() || mount.hasAttribute('data-rowing') ||
    mount.hasAttribute('data-hand') || mount.hasAttribute('data-direction')
  const clock = (s:number)=>s.toFixed(2)+'s'
  function leave() {
    if (saved) {
      const current = player.snapshot()
      player.restore({...saved,nativeCapture:current.nativeCapture,keys:[],playing:current.playing})
      saved = undefined
    }
    phase = 'available'
    q = false
    mount.removeAttribute('data-swing')
    cord.visible = false
  }
  function checkpoint() {
    phase = index === last ? 'finished' : 'ready'
    age = 0
    if (index === last) {
      record = !best || elapsed < best
      if (record) {
        best = elapsed
        try { profile.setItem(bestKey,String(best)) } catch { /* session only */ }
      }
      return
    }
    start.copy(pos)
    along.subVectors(points[index+1],start)
    scale = along.length()/21.5
    along.normalize()
    pad.position.copy(start).addScaledVector(along,9*scale)
    pad.position.y += 7 + 1.25
    target.position.copy(points[index+1])
    target.position.y += .1
  }
  function ready() {
    saved ??= player.snapshot()
    index = 0
    elapsed = 0
    q = false
    pos.copy(points[0])
    mount.setAttribute('data-swing','')
    checkpoint()
    const state = player.snapshot()
    const yaw = Math.atan2(-along.x,-along.z)
    player.restore({...state,yaw,targetYaw:yaw,pitch:-.12,targetPitch:-.12})
  }
  function key(code:string,down:boolean) {
    if (code==='KeyQ' && !down) { q = false; return }
    if (!down || (!player.captured() && !playing) || blocked()) return
    if (code==='KeyR' && saved) { ready(); return }
    if (code!=='KeyQ' || q) return
    if (phase==='available') ready()
    q = true
    if (phase!=='ready') return
    phase = 'tethered'
    horizontal = vertical = vy = age = 0
    vx = 7
  }
  window.addEventListener('summer:walk',e=>{
    const data = (e as CustomEvent).detail
    if (data?.captured===false) q = false
    if (data?.code==='KeyB' && data.down && !playing) leave()
    if (data?.code) key(data.code,data.down)
  },options)
  window.addEventListener('keydown',e=>{
    if (!e.repeat && !e.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey && !e.defaultPrevented &&
        !(e.target instanceof HTMLElement && e.target.matches('input,textarea,[contenteditable=true]'))) key(e.code,true)
  },options)
  window.addEventListener('keyup',e=>key(e.code,false),options)
  window.addEventListener('blur',()=>{q=false},options)
  window.addEventListener('summer:restart',()=>{
    saved = undefined
    leave()
    if (playing) ready()
  },options)

  // The horizontal axis is normalized to the actual distance to the next
  // island. The rope can pull but cannot push. Letting go converts the
  // magical recoil into a last upward kick and leaves the rest ballistic.
  function step(dt:number) {
    age += dt
    if (phase==='missed') {
      if (age>.53) { pos.copy(points[index]); checkpoint() }
      return
    }
    if (phase!=='tethered' && phase!=='coasting') return
    if (phase==='tethered' && !q) {
      phase = 'coasting'
      vy += 4.6
      vx += 1.2
    }
    const dx = 9-horizontal, dy = 7-vertical, length = hypot(dx,dy) || .001
    const speed = (dx*vx+dy*vy)/length
    const pull = phase==='tethered' && length>9.4 ? Math.max(0,65*(length-9.4)-5*speed) : 0
    vx += dt*pull*dx/length
    vy += dt*(pull*dy/length-16)
    horizontal += vx*dt
    const old = vertical
    vertical += vy*dt
    pos.copy(start).addScaledVector(along,horizontal*scale)
    pos.y += vertical
    if (phase==='coasting' && old>=0 && vertical<=0 && Math.abs(21.5-horizontal)*scale < radii[index+1]*.92) {
      pos.y = altitude
      index++
      checkpoint()
    } else if (vertical < -7 || age>3.35 || horizontal>27) {
      phase = 'missed'
      age = 0
    }
  }
  function update(dt:number, play:boolean) {
    if (playing!==play) {
      playing = play
      leave()
      if (play && !blocked()) ready()
    }
    if (saved && blocked()) leave()
    const visible = playing || player.captured()
    const active = !!saved && visible
    if (active) {
      if (phase!=='finished' && (index>0 || phase!=='ready')) elapsed += dt
      const steps = Math.ceil(dt*120)
      for (let i=0;i<steps;i++) step(dt/steps)
    }
    if (saved) {
      const state = player.snapshot()
      player.restore({...state,position:pos.toArray(),eye:1.62,stepOffset:0,bob:0,
        vx:0,vy:0,vz:0,flight:false,lift:0,jump:0})
    }
    const release = phase==='tethered' && age>=1.09 && age<1.87
    pin.rotation.y += dt*2
    pad.visible = target.visible = !!saved && phase!=='finished'
    target.scale.setScalar((radii[index+1] ?? 1)*(.62+.06*sin(6*age)))
    cord.visible = phase==='tethered'
    if (cord.visible) {
      hand.set(.28,-.22,-.44).applyQuaternion(camera.quaternion).add(camera.position)
      cord.position.lerpVectors(hand,pad.position,.5)
      hand.subVectors(pad.position,hand)
      cord.scale.y = hand.length()
      cord.quaternion.setFromUnitVectors(up,hand.normalize())
      cord.material = release ? gold : teal
    }
    hud.hidden = !visible || blocked()
    if (hud.hidden) return
    const tip = phase==='available' ? 'Hold Q to swing across the sky islands'
      : phase==='finished' ? (record ? 'Personal best  ' : 'Finished  ') + clock(elapsed) + '   ·   R to retry'
      : phase==='missed' ? 'Missed   ·   Back to the last island'
      : phase==='tethered' ? (release ? 'Release Q now' : age<1.09 ? 'Hold Q…' : 'Too late')
      : phase==='coasting' ? 'Coasting' : 'Hold Q to swing'
    hud.style.color = release ? '#ffe388' : '#fff'
    const label = saved && phase!=='finished' ? index+' / '+last+'   ·   '+tip+'   ·   '+clock(elapsed) : tip
    if (hud.textContent!==label) hud.textContent = label
  }
  function save() {
    if (!saved) return
    return {home:saved, phase,index,elapsed,age,record, horizontal,vertical,vx,vy,
      start:start.clone(), position:pos.clone()}
  }
  function resume(run:NonNullable<ReturnType<typeof save>>) {
    saved = run.home
    index = run.index
    // Restore the launch point and the next island before continuing a
    // flight. Never write a second record for a completed run.
    if (index < last) {
      pos.copy(run.start)
      checkpoint()
    }
    pos.copy(run.position)
    ;({phase,elapsed,age,record,horizontal,vertical,vx,vy} = run)
    q = false
    mount.setAttribute('data-swing','')
    update(0,false)
  }
  return {
    save, resume,
    state:()=>({phase,index,total:last,elapsed,best}),
    update,
    dispose() {
      events.abort()
      leave()
      hud.remove()
      root.removeFromParent()
      for (const resource of [rock,moss,gold,ivory,teal,shard,rim,lip,body,cord.geometry]) resource.dispose()
    },
  }
}
