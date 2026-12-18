import { profile } from './profile'
import * as THREE from 'three'
import type { createPlayer } from './player'

type Layout = 'sprint' | 'slalom' | 'circuit'
type Rules = { layout: Layout; count:number; seconds:number; radius:number }
type Height = (x:number,z:number) => number
type Blocked = (x:number,z:number) => boolean
const { sin, cos, PI, hypot } = Math
const { clamp } = THREE.MathUtils

function rulesFor(value:unknown): Rules {
  const v = (typeof value === 'object' && value ? value : {}) as Partial<Rules>
  const number = (x:unknown, lo:number, hi:number, fallback:number) =>
    typeof x === 'number' && Number.isFinite(x) ? clamp(x,lo,hi) : fallback
  return {
    layout:v.layout === 'slalom' || v.layout === 'circuit' ? v.layout : 'sprint',
    count:Math.round(number(v.count,3,16,7)),
    seconds:number(v.seconds,0,120,0),
    radius:number(v.radius,.7,2.5,1.4),
  }
}

// Fit the whole run to the edited valley. Check the path between gates too.
// Prefer a run directly in front of the creator. Retain it across retries
// and mode changes so that editing a nearby object never moves a gate.
function findRun(rules:Rules, ground:Height, blocks:Blocked, water:number,
  position:THREE.Vector3, facing:THREE.Vector3) {
  const { count, layout, radius } = rules
  const route = Array.from({length:count+1}, () => new THREE.Vector3())
  const valid = (x:number,z:number) => x*x+z*z<10000 && ground(x,z)>water+.14 && !blocks(x,z)
  const origins = [[0,0],[0,7],[-7,4],[9,8],[-3,17],[19,3],[-19,13],[0,26]]
  function tryRun(x:number,z:number, heading:number, spacing:number) {
    if (!valid(x,z)) return false
    route[0].set(x,ground(x,z),z)
    for (let i=1; i<=count; i++) {
      const a = layout === 'circuit' ? (i-1)*2*PI/count :
        layout === 'slalom' ? (i === 1 ? 0 : i%2 ? -.58 : .58) : .37*sin((i-1)*1.2)
      const u = sin(heading+a), v = cos(heading+a)
      const from = route[i-1]
      const d = i === 1 && layout !== 'circuit' ? 4 : spacing
      const to = route[i].set(from.x+d*u,0,from.z+d*v)
      if (!valid(to.x,to.z)) return false
      to.y = ground(to.x,to.z)
      for (const side of [-radius,radius]) {
        const edgeX = to.x+v*side, edgeZ = to.z-u*side
        if (!valid(edgeX,edgeZ) || Math.abs(ground(edgeX,edgeZ)-to.y)>.8) return false
      }
      let last = from.y
      for (let s=.21; s<d; s+=.21) {
        const px = from.x+s*u, pz = from.z+s*v
        const y = ground(px,pz)
        if (Math.abs(y-last)>.31 || y<=water+.14 || blocks(px,pz)) return false
        last = y
      }
    }
    return true
  }
  const forward = Math.atan2(facing.x,facing.z)
  for (const offset of [0, 1,-1, 2,-2, 3,-3, 4,-4, 5,-5, 6,-6, 7,-7, 8]) {
    for (const spacing of [5.6,4.3,3.5]) {
      if (tryRun(position.x,position.z,forward+offset*PI/8,spacing)) return route
    }
  }
  origins.sort(([x,z],[u,v]) => hypot(x-position.x,z-position.z)-hypot(u-position.x,v-position.z))
  for (const spacing of [5.6,4.3,3.5]) {
    for (const [x,z] of origins) {
      for (let i=0; i<16; i++) {
        if (tryRun(x,z,PI*.5 + i*PI/8,spacing)) return route
      }
    }
  }
  return []
}

// Crossing the first ring starts the clock in either mode. Only Playtest
// puts the player at the starting line. Building and chatting are always live.
export function createPulse(
  scene:THREE.Scene, camera:THREE.PerspectiveCamera, canvas:HTMLCanvasElement,
  player:ReturnType<typeof createPlayer>, ground:Height,
  blocks:Blocked = () => false, water = -.75,
) {
  const mount = canvas.parentElement!
  const boating = () => mount.hasAttribute('data-rowing') || mount.hasAttribute('data-riding')
  const building = () => mount.hasAttribute('data-hand')
  const root = new THREE.Group()
  root.name = 'Sun run'
  const hot = new THREE.MeshBasicMaterial({color:0xffad17})
  const light = new THREE.MeshBasicMaterial({color:0xfffbe0})
  const next = new THREE.MeshBasicMaterial({color:0xffeeb1,transparent:true,opacity:.48,depthWrite:false})
  const glow = new THREE.MeshBasicMaterial({color:0xffc74a,transparent:true,opacity:.26,depthWrite:false})
  const rim = new THREE.TorusGeometry(1,.055,8,56)
  const edge = new THREE.TorusGeometry(.97,.019,6,56)
  const aura = new THREE.TorusGeometry(1,.108,6,56)
  const shard = new THREE.OctahedronGeometry(1)
  const gate = new THREE.Group()
  gate.add(new THREE.Mesh(rim,hot),new THREE.Mesh(edge,light),new THREE.Mesh(aura,glow))
  const future = new THREE.Mesh(rim,next)
  const star = new THREE.Group()
  for (const tall of [true,false]) {
    const piece = new THREE.Mesh(shard,light)
    piece.scale.set(tall ? .105 : .25,tall ? .32 : .085,.1)
    star.add(piece)
  }
  gate.add(star)
  const spark = new THREE.Object3D()
  const burst = new THREE.InstancedMesh(shard,light,26)
  burst.frustumCulled = false
  const trail = new THREE.InstancedMesh(shard,hot,9)
  trail.frustumCulled = false
  root.add(gate,future,burst,trail)

  const hud = document.createElement('div')
  hud.style.cssText = 'position:absolute;top:5%;left:50%;transform:translateX(-50%);text-align:center;color:#fffdf6;font:550 14px/1.3 -apple-system,system-ui,sans-serif;font-variant-numeric:tabular-nums;pointer-events:none;text-shadow:0 1px 4px #241d1370;white-space:nowrap'
  const badge = document.createElement('div')
  badge.style.cssText = 'display:inline-flex;gap:14px;padding:8px 16px;align-items:center;border-radius:22px;background:#17150f9e;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:inset 0 0 0 1px #ffffff22'
  const progress = document.createElement('span'), timer = document.createElement('span')
  progress.style.color = '#ffe095'
  badge.append(progress,timer)
  const guide = document.createElement('div')
  guide.style.cssText = 'margin-top:8px;font-size:13px;text-shadow:0 1px 5px #000,0 0 12px #0009'
  hud.append(badge,guide)

  let audio:AudioContext | undefined
  function unlock() {
    if (document.hidden || !window.AudioContext) return
    try {
      audio ??= new AudioContext()
      if (audio.state === 'suspended') void audio.resume().catch(()=>{})
    } catch { /* Sound is optional. */ }
  }
  function tone(note:number, delay=0) {
    if (!audio || audio.state !== 'running') return
    const when = audio.currentTime+delay
    const osc = audio.createOscillator(), gain = audio.createGain()
    osc.frequency.value = 329.63 * 2**(note/12)
    gain.gain.setValueAtTime(.0001,when)
    gain.gain.exponentialRampToValueAtTime(.085,when+.009)
    gain.gain.exponentialRampToValueAtTime(.0001,when+.42)
    osc.connect(gain)
    gain.connect(audio.destination)
    osc.onended = () => { osc.disconnect(); gain.disconnect() }
    osc.start(when)
    osc.stop(when+.43)
  }

  let rules = rulesFor(true), config:unknown
  let playtest = false, finishedAt = 0
  const racing = (on:boolean) => mount.toggleAttribute('data-racing',on)
  let route:THREE.Vector3[] = []
  let phase:'idle'|'blocked'|'ready'|'running'|'finished'|'expired' = 'idle'
  let bestKey = '', best = 0, elapsed = 0, time = 0, hit = -10, index = 0
  let events:AbortController | undefined
  const clock = (s:number) => Math.max(0,s).toFixed(2)+'s'
  const label = { sprint:'Sun sprint',slalom:'Sun slalom',circuit:'Sun circuit' }
  const facing = new THREE.Vector3(), point = new THREE.Vector3()

  function align(mesh:THREE.Object3D, i:number) {
    const from = route[i-1], to = route[i]
    mesh.position.copy(to)
    mesh.position.y += Math.max(1.1,rules.radius)
    mesh.rotation.y = Math.atan2(from.x-to.x,from.z-to.z)
    mesh.scale.setScalar(rules.radius)
  }
  function advance() {
    const from = route[index], to = route[index+1]
    align(gate,index+1)
    future.visible = index+1<rules.count
    if (future.visible) align(future,index+2)
    for (let i=0;i<trail.count;i++) {
      point.lerpVectors(from,to,(i+1)/(trail.count+1))
      spark.position.set(point.x,ground(point.x,point.z)+.15,point.z)
      spark.rotation.set(0,gate.rotation.y,0)
      spark.scale.set(.045,.06,.135)
      spark.updateMatrix()
      trail.setMatrixAt(i,spark.matrix)
    }
    trail.instanceMatrix.needsUpdate = true
  }
  function retry() {
    if (!route.length || boating() || building()) return
    if (playtest) {
      const [start,first] = route
      const yaw = Math.atan2(start.x-first.x,start.z-first.z)
      player.restore({...player.snapshot(),position:start.toArray(),yaw,targetYaw:yaw,pitch:-.12,targetPitch:-.12,
        vx:0,vy:0,vz:0,jump:0,lift:0,stepOffset:0,bob:0,kick:0,eye:1.62,flight:false,rideHeading:undefined})
    }
    resetGates()
  }
  function resetGates() {
    phase = 'ready'
    elapsed = index = time = 0
    hit = -10
    gate.visible = trail.visible = true
    burst.visible = false
    advance()
    racing(false)
    timer.style.color = 'white'
    progress.textContent = label[rules.layout]
    timer.textContent = 'Run through the gold ring to start'
    guide.textContent = ''
  }
  function stop() {
    events?.abort()
    events = undefined
    root.removeFromParent()
    hud.remove()
    racing(false)
    phase = 'idle'
    route = []
    config = undefined
    index = elapsed = best = 0
  }
  function start(value:unknown, previous?:THREE.Vector3[]) {
    config = value
    rules = rulesFor(value)
    camera.getWorldDirection(facing)
    route = previous ?? findRun(rules,ground,blocks,water,player.position,facing)
    mount.append(hud)
    time = 0
    if (!route.length) {
      phase = 'blocked'
      racing(false)
      root.removeFromParent()
      progress.textContent = 'No clear route'
      timer.textContent = 'Try fewer rings'
      guide.textContent = ''
      return
    }
    bestKey = 'summer.run.'+JSON.stringify([rules,route.map(p=>[p.x.toFixed(1),p.z.toFixed(1)])])
    try { best = Number(profile.getItem(bestKey)) || 0 } catch { best = 0 }
    if (!root.parent) scene.add(root)
    resetGates()
    if (events) return
    events = new AbortController()
    const {signal} = events
    const retryKey = () => {
      if (playtest || phase !== 'ready') retry()
    }
    window.addEventListener('keydown', e=>{
      if (e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return
      if (e.target instanceof HTMLElement && e.target.matches('textarea,input,[contenteditable=true]')) return
      if (!playtest && !player.captured()) return
      unlock()
      if (e.code === 'KeyR') retryKey()
    },{signal})
    window.addEventListener('summer:walk', e=>{
      const data = (e as CustomEvent).detail
      if (data?.code === 'KeyR' && data.down) retryKey()
      if (data?.down) unlock()
    },{signal})
    window.addEventListener('summer:restart',retry,{signal})
    canvas.addEventListener('pointerdown', unlock, {signal})
  }

  function finish(expired:boolean) {
    phase = expired ? 'expired' : 'finished'
    finishedAt = time
    racing(false)
    gate.visible = future.visible = trail.visible = false
    const record = !expired && (!best || elapsed<best)
    if (record) {
      best = elapsed
      try { profile.setItem(bestKey,String(best)) } catch { /* Session only. */ }
    }
    progress.textContent = expired ? 'Time up' : record ? 'Personal best' : 'Finished'
    timer.textContent = clock(elapsed)
    guide.textContent = (best && !record ? 'Best '+clock(best)+' · ' : '') + 'R to retry'
    if (expired) { tone(3); tone(-2,.15) }
    else { tone(12,.09); tone(16,.19); tone(19,.30); tone(24,.46) }
  }
  function sameRules(a:Rules,b:Rules) {
    return a.layout===b.layout && a.count===b.count && a.seconds===b.seconds && a.radius===b.radius
  }
  function clear(gates:THREE.Vector3[]) {
    return gates.length && gates.every((to,i) => {
      if (blocks(to.x,to.z)) return false
      if (i === 0) return true
      for (let f=.05; f<1; f+=.05) {
        point.lerpVectors(gates[i-1],to,f)
        if (blocks(point.x,point.z)) return false
      }
      return true
    })
  }
  function save() {
    if (!route.length) return
    return {rules,route,phase,index,elapsed,time,finishedAt,progress:progress.textContent,guide:guide.textContent}
  }
  function resume(run:NonNullable<ReturnType<typeof save>>, value:unknown) {
    // A live course belongs to its actual route. Never award progress
    // on a different course after a rule change or new obstruction.
    if (!sameRules(rulesFor(value),run.rules)) return
    if (!clear(run.route)) return start(value)
    if (route !== run.route) start(value,run.route)
    ;({phase,index,elapsed,time,finishedAt} = run)
    if (phase === 'running') {
      racing(true)
      progress.textContent = run.progress
      advance()
    } else if (phase === 'finished' || phase === 'expired') {
      gate.visible = future.visible = trail.visible = false
      progress.textContent = run.progress
      timer.textContent = clock(elapsed)
      guide.textContent = run.guide
    }
  }
  function update(dt:number, value:unknown, playing = false) {
    const switched = playing !== playtest
    playtest = playing
    if (!value) { if (phase !== 'idle') stop(); return }
    if (config !== value) {
      // Level edits replace the JSON object. Keep a live attempt unless
      // its rules changed or a new object obstructs part of the run.
      const next = rulesFor(value)
      if (sameRules(next,rules) && clear(route)) config = value
      else start(value)
    }
    time += dt
    const hidden = building() || boating() || (!playtest && (player.flying() || player.swimming()))
    if (phase === 'blocked') {
      hud.hidden = hidden || time>5
      return
    }
    if (switched) {
      if (playtest && !boating()) retry()
      else {
        resetGates()
        // The parent restores the live pose and progress after Stop.
        if (!playtest && !dt) return
      }
    }
    if (hidden) {
      hud.hidden = true
      if (phase === 'running' && !building()) resetGates()
      racing(false)
      return
    }
    if (phase === 'expired' || phase === 'finished') {
      if (!playtest && time-finishedAt>5) {
        resetGates()
        time = 12
      }
    }
    if (phase === 'running' && !mount.hasAttribute('data-racing')) racing(true)
    hud.hidden = false
    if (phase === 'running' || phase === 'ready') {
      star.rotation.z = time*.84
      star.position.y = .09*sin(time*3)
      glow.opacity = .23+.08*cos(time*4)
      if (phase === 'running') {
        elapsed += dt
        const left = rules.seconds-elapsed
        timer.textContent = clock(rules.seconds ? left : elapsed)
        timer.style.color = rules.seconds && left<3 ? '#ffb99b' : 'white'
        if (rules.seconds && left<=0) { finish(true); return }
      }
      const to = route[index+1]
      const dx = to.x-player.position.x, dz = to.z-player.position.z
      const dist = hypot(dx,dz)
      camera.getWorldDirection(facing)
      const angle = Math.atan2(facing.x*dz-facing.z*dx,facing.x*dx+facing.z*dz)
      // Leave the scene quiet when the creator wanders away to build.
      if (phase === 'ready' && !playtest && time>9 && (dist>6 || Math.abs(angle)>1)) hud.hidden = true
      if (Math.abs(angle)>.78) guide.textContent = angle<0 ? '← Turn left' : 'Turn right →'
      else if (phase === 'running') guide.textContent = 'Shift to sprint · R to retry'
      else guide.textContent = 'WASD to move · Shift to sprint' + (best ? ' · Best '+clock(best) : '')
      if (dist <= rules.radius*.92 && Math.abs(player.position.y-to.y)<1.6) {
        hit = time
        burst.position.copy(gate.position)
        burst.rotation.copy(gate.rotation)
        tone([0,2,4,7,9,12,14,16][index%8])
        player.cast()
        phase = 'running'
        racing(true)
        progress.textContent = ++index+' / '+rules.count
        timer.textContent = clock(rules.seconds ? rules.seconds-elapsed : elapsed)
        if (index===rules.count) finish(false)
        else advance()
      }
    }
    const age = time-hit
    burst.visible = age<.54
    if (burst.visible) {
      const t = age/.54
      for (let i=0; i<burst.count; i++) {
        const angle = i*PI*2/burst.count
        const d = rules.radius * (.8+t*(.8+.3*sin(i*3)))
        spark.position.set(cos(angle)*d,sin(angle)*d-t*t*.7,sin(i)*t)
        spark.rotation.set(t,angle,angle+t)
        spark.scale.set(.17,.035,.06).multiplyScalar(1-t)
        spark.updateMatrix()
        burst.setMatrixAt(i,spark.matrix)
      }
      burst.instanceMatrix.needsUpdate = true
    }
  }
  function dispose() {
    stop()
    if (audio) void audio.close().catch(()=>{})
    burst.dispose()
    trail.dispose()
    for (const resource of [rim,edge,aura,shard,light,hot,next,glow]) resource.dispose()
  }
  function state() { return {phase,gate:index,total:rules.count,elapsed,best} }
  return { update, state, save, resume, dispose }
}
