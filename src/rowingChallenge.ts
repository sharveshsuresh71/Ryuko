import { profile } from './profile'
import * as THREE from 'three'
import type { createBoat } from './boat'

// A sprint follows the original three sparks. The other lines turn across
// the deep part of the same lake so a tighter course is one live level edit.
const routes = {
  sprint: [[-3.2,-14.9], [-9,-17.8], [-13,-23.5]],
  slalom: [[-3.2,-14.9], [-9,-21], [-16,-15], [-23,-22], [-28,-17]],
  circuit: [[-3.2,-14.9], [-13,-13.4], [-23,-16], [-27,-22], [-19,-27], [-9,-27], [-2,-22], [-3.2,-14.9]],
}
type Route = keyof typeof routes
type Phase = 'ready' | 'rowing' | 'success' | 'timeout'
type Jellyfish = {
  startChallenge():void
  finishChallenge():void
  syncChallenge?(fraction:number):void
}
type Walker = { location():THREE.Vector3 | undefined }
type Rules = boolean | {route?:Route, seconds?:number}
const clamp = THREE.MathUtils.clamp
const clock = (time:number) => time.toFixed(2) + 's'

export function createRowingChallenge(scene:THREE.Scene, mount:HTMLElement, waterY:number,
  boat:ReturnType<typeof createBoat>, jellyfish?:Jellyfish, walker?:Walker) {
  const root = new THREE.Group()
  root.name = 'Lake sparks'
  root.userData.collision = false
  scene.add(root)

  const jewelGeometry = new THREE.OctahedronGeometry(.24)
  const ringGeometry = new THREE.RingGeometry(.95,1,48).rotateX(-Math.PI/2)
  const jewelMaterial = new THREE.MeshBasicMaterial({color:0xffedab, toneMapped:false})
  const ringMaterial = new THREE.MeshBasicMaterial({color:0xffc671, transparent:true,
    opacity:.8, depthWrite:false, toneMapped:false, side:THREE.DoubleSide})
  const glowCanvas = document.createElement('canvas')
  glowCanvas.width = glowCanvas.height = 64
  const ctx = glowCanvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(32,32,0,32,32,32)
  gradient.addColorStop(0,'rgba(255,245,187,.95)')
  gradient.addColorStop(.27,'rgba(255,188,88,.63)')
  gradient.addColorStop(1,'rgba(255,145,40,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0,0,64,64)
  const glowTexture = new THREE.CanvasTexture(glowCanvas)
  glowTexture.colorSpace = THREE.SRGBColorSpace
  const glowMaterial = new THREE.SpriteMaterial({map:glowTexture, depthWrite:false,
    blending:THREE.AdditiveBlending, toneMapped:false})

  // One target, one smaller preview. Neither adds a collider or takes clicks.
  const sparks = [1,.52].map(size => {
    const beacon = new THREE.Group()
    const jewel = new THREE.Mesh(jewelGeometry,jewelMaterial)
    jewel.scale.set(size,size*1.48,size)
    const glow = new THREE.Sprite(glowMaterial)
    const ring = new THREE.Mesh(ringGeometry,ringMaterial)
    ring.position.y = .07
    ring.visible = size === 1
    beacon.add(jewel,glow,ring)
    beacon.visible = false
    root.add(beacon)
    return {beacon,jewel,glow,ring,size}
  })
  const marker = new THREE.Mesh(jewelGeometry,jewelMaterial)
  marker.scale.set(.7,1.15,.7)
  marker.visible = false
  root.add(marker)

  // A pickup throws a short crown of light off the water in front of the bow.
  const burst = new THREE.InstancedMesh(jewelGeometry,jewelMaterial,14)
  const fleck = new THREE.Object3D()
  burst.frustumCulled = false
  burst.visible = false
  root.add(burst)
  let age = 1
  function animateBurst(dt:number) {
    if (!burst.visible) return
    age += dt
    if (age >= .64) { burst.visible = false; return }
    for (let i=0;i<burst.count;i++) {
      const angle = i * 2.4
      const r = (.36 + 2.2 * age) * (.86 + .26 * Math.sin(i))
      fleck.position.set(Math.cos(angle)*r, .85 + age*(3.4+Math.sin(i*5)) - 7*age*age, Math.sin(angle)*r)
      fleck.rotation.set(age*5,angle,age*3)
      fleck.scale.setScalar((.64-age)*.46)
      fleck.updateMatrix()
      burst.setMatrixAt(i,fleck.matrix)
    }
    burst.instanceMatrix.needsUpdate = true
  }

  // Reuse one short line for the invitation, splits and result.
  const hud = document.createElement('div')
  hud.hidden = true
  hud.style.cssText = 'position:absolute;top:5%;left:50%;transform:translateX(-50%);width:max-content;max-width:calc(100% - 32px);box-sizing:border-box;padding:8px 16px;text-align:center;border-radius:18px;background:#131b20ac;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);color:#ffe3a4;font:600 14px/1.4 -apple-system,system-ui,sans-serif;font-variant-numeric:tabular-nums;pointer-events:none'
  mount.append(hud)
  function show(line:string,accent='#ffe3a4') {
    if (hud.hidden !== !line) hud.hidden = !line
    if (hud.textContent !== line) hud.textContent = line
    if (hud.dataset.accent !== accent) {
      hud.dataset.accent = accent
      hud.style.color = accent
    }
  }

  let phase:Phase = 'ready'
  let route:Route = 'sprint', enabled = true
  let seconds = 34, remaining = seconds, elapsed = 0
  let collected = 0, feedback = 0, resultTime = 0, showIntro = 0
  let record = false, best = 0, wasAboard = false, blocked = 0
  const bestKey = () => 'summer.rowing.v1.' + route
  function readBest() {
    try {
      const saved = Number(profile.getItem(bestKey()))
      best = saved > 0 && saved <= 120 ? saved : 0
    } catch { best = 0 }
  }
  readBest()

  function reset() {
    if (phase === 'rowing') jellyfish?.finishChallenge()
    phase = 'ready'
    remaining = seconds
    collected = elapsed = resultTime = feedback = showIntro = blocked = 0
    record = wasAboard = false
    mount.removeAttribute('data-rowing')
    boat.setSparkBoost(0)
    sparks.forEach(s => { s.beacon.visible = false })
    burst.visible = marker.visible = false
    hud.hidden = true
  }

  function configure(rules:Rules | undefined) {
    const settings = rules && typeof rules === 'object' ? rules : undefined
    const next = settings?.route === 'slalom' || settings?.route === 'circuit' ? settings.route : 'sprint'
    const limit = settings?.seconds
    const duration = typeof limit === 'number' && Number.isFinite(limit) ? clamp(limit,3,120) : 34
    if (route !== next || enabled !== (rules !== false)) {
      route = next
      enabled = rules !== false
      reset()
      readBest()
    }
    if (duration !== seconds) {
      // Changing the clock mid-attempt keeps the progress and time spent.
      remaining = Math.max(0,remaining + duration - seconds)
      seconds = duration
    }
  }

  function begin() {
    phase = 'rowing'
    mount.setAttribute('data-rowing','')
    collected = elapsed = feedback = 0
    remaining = seconds
    boat.setSparkBoost(0)
    jellyfish?.startChallenge()
  }
  function canTalk(position:THREE.Vector3) {
    const npc = walker?.location()
    return enabled && !!npc && boat.available() && !boat.isAboard() &&
      !boat.canBoard(position) && position.y >= waterY - .3 && position.distanceToSquared(npc) <= 3.5**2
  }
  function talk(position:THREE.Vector3) {
    if (phase === 'rowing' || !canTalk(position)) return false
    begin()
    showIntro = 3
    return true
  }

  function finish(result:'timeout' | 'success') {
    phase = result
    mount.removeAttribute('data-rowing')
    resultTime = 6
    jellyfish?.finishChallenge()
    record = result === 'success' && elapsed > 0 && (!best || elapsed < best)
    if (record) {
      best = elapsed
      try { profile.setItem(bestKey(), String(best)) } catch { /* Session only. */ }
    }
    if (result === 'timeout') boat.setSparkBoost(0)
  }

  const events = new AbortController()
  const {signal} = events
  function retry() {
    if (!enabled || !boat.available() || !boat.isAboard()) return
    if (!boat.relaunch()) { blocked = 2; return }
    reset()
  }
  window.addEventListener('summer:restart',reset,{signal})
  window.addEventListener('keydown',e => {
    if (e.code !== 'KeyR' || e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return
    if (e.target instanceof HTMLElement && e.target.matches('input,textarea,[contenteditable=true]')) return
    retry()
  },{signal})
  window.addEventListener('summer:walk',e => {
    const data = (e as CustomEvent).detail
    if (data?.code === 'KeyR' && data.down && data.captured !== false) retry()
  },{signal})

  function update(time:number, dt:number, _playing:boolean, position:THREE.Vector3, rules?:Rules) {
    configure(rules)
    if (!enabled) return
    const aboard = boat.isAboard()
    const visible = boat.available() && !document.hidden
    if (aboard && !wasAboard) showIntro = 4
    if (mount.hasAttribute('data-rowing') !== (phase === 'rowing')) {
      mount.toggleAttribute('data-rowing',phase === 'rowing')
    }
    wasAboard = aboard
    if (phase === 'rowing') jellyfish?.syncChallenge?.(1 - remaining/seconds)

    // Asking for a race should light up the lake even with chat focused.
    // Only the simulation pauses. No time, score or input leaks from typing.
    const preview = !!rules && !mount.hasAttribute('data-racing') && !mount.hasAttribute('data-swing')
    const step = visible ? dt : 0

    const near = visible && canTalk(position)
    const npc = walker?.location()
    const guiding = !aboard && (phase === 'rowing' || preview)
    const pointBoat = guiding || !npc
    marker.visible = !aboard && !boat.canBoard(position) && (guiding || (visible && (!!npc || position.z < -3)))
    if (marker.visible) {
      if (pointBoat) marker.position.fromArray(boat.state().position)
      else marker.position.copy(npc!)
      marker.position.y += (pointBoat ? 1.36 : 2.15) + .12 * Math.sin(time*3)
      marker.rotation.y = time * 2
    }

    const course = routes[route]
    const target = course[collected]
    showIntro = Math.max(0,showIntro-step)
    blocked = Math.max(0,blocked-step)
    feedback = Math.max(0,feedback-step)
    if (phase === 'rowing') {
      remaining = Math.max(0,remaining-step)
      if (collected > 0) elapsed += step
      if (!remaining) finish('timeout')
    }
    if (visible && aboard && target && (phase === 'ready' || phase === 'rowing') &&
        Math.hypot(position.x-target[0],position.z-target[1]) < 1.55) {
      if (phase === 'ready') begin()
      collected++
      feedback = .75
      boat.setSparkBoost(Math.min(collected,4)*.75)
      const final = collected === course.length
      window.dispatchEvent(new CustomEvent('summer:spark',{detail:{collected,final}}))
      burst.position.set(target[0],waterY,target[1])
      burst.visible = true
      age = 0
      if (final) finish('success')
    }
    animateBurst(dt)
    sparks.forEach(({beacon,jewel,glow,ring,size},index) => {
      const point = course[collected+index]
      beacon.visible = !!point && ((phase === 'ready' && (aboard || preview)) || phase === 'rowing')
      if (!beacon.visible) return
      beacon.position.set(point[0],waterY,point[1])
      const pulse = Math.sin(time*4 + index*1.5)
      jewel.position.y = glow.position.y = 1.12 + .16*pulse
      jewel.rotation.set(.23*Math.sin(time),time*2,0)
      glow.scale.setScalar((2.3+.25*pulse)*size)
      ring.scale.setScalar(1.39+.13*pulse)
    })

    if (!visible) { hud.hidden = true; return }
    if (blocked) return show('Clear the launch spot to retry', '#ffc1a5')
    if (phase === 'success' || phase === 'timeout') {
      resultTime -= dt
      if (resultTime <= 0) reset()
      else {
        const retryHint = aboard ? '   ·   R to retry' : near ? '   ·   E to retry' : ''
        if (phase === 'timeout') return show('Time’s up' + retryHint,'#ffc1a5')
        return show((record ? 'Personal best   ' : 'Finished   ') + clock(elapsed) + retryHint,'#baffcf')
      }
    }
    if (phase === 'rowing') {
      let guide = ''
      if (!aboard) guide = boat.canBoard(position) ? '' : 'Reach the boat'
      else {
        const [x,z] = course[collected]
        const heading = boat.state().heading
        const turn = Math.atan2(position.x-x,position.z-z)-heading
        const steer = Math.atan2(Math.sin(turn),Math.cos(turn))
        guide = Math.abs(steer) > .51 ? (steer > 0 ? '← Left' : 'Right →') : feedback ? 'Boost' : ''
      }
      return show([collected+' / '+course.length, Math.ceil(remaining)+'s', guide].filter(Boolean).join('   ·   '),
        remaining <= 6 ? '#ffc1a5' : '#ffe3a4')
    }
    if (near) return show('E   ·   Start the rowing challenge')
    if (aboard && showIntro) return show('Row through the gold spark' + (best ? '   ·   Best '+clock(best) : ''))
    show('')
  }

  function snapshot() {
    return {phase,route,seconds,remaining,elapsed,collected,feedback,resultTime,showIntro,wasAboard,record}
  }
  return {
    collision:false,
    talk, update, reset, snapshot,
    state: () => ({phase,route,enabled,collected,total:routes[route].length,remaining,elapsed,best}),
    restore(saved:ReturnType<typeof snapshot>) {
      phase = saved.phase
      route = saved.route ?? 'sprint'
      seconds = saved.seconds ?? 34
      remaining = saved.remaining ?? seconds
      elapsed = saved.elapsed ?? 0
      collected = saved.collected
      feedback = saved.feedback
      resultTime = saved.resultTime
      showIntro = saved.showIntro
      wasAboard = saved.wasAboard ?? boat.isAboard()
      record = saved.record ?? false
      readBest()
      burst.visible = marker.visible = false
      sparks.forEach(s => { s.beacon.visible = false })
      mount.toggleAttribute('data-rowing',phase === 'rowing')
      if (phase === 'rowing') {
        jellyfish?.syncChallenge?.(1-remaining/seconds)
        boat.setSparkBoost(Math.min(collected,4)*.75)
      } else jellyfish?.finishChallenge()
    },
    dispose() {
      events.abort()
      mount.removeAttribute('data-rowing')
      root.removeFromParent()
      hud.remove()
      burst.dispose()
      jewelGeometry.dispose()
      ringGeometry.dispose()
      jewelMaterial.dispose()
      ringMaterial.dispose()
      glowMaterial.dispose()
      glowTexture.dispose()
    },
  }
}
