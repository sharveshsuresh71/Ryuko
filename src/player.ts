import * as THREE from 'three'

export interface RideInput {
  position: THREE.Vector3
  active: boolean
  interact: boolean
  throttle: number
  steer: number
  dt: number
}

// One controller for creating, playtesting and the exported game.
export function createPlayer(
  _scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  ground: (x: number, z: number, headY?:number) => number,
  blocks: (x: number, z: number, feetY?: number, eyeHeight?: number) => boolean = () => false,
  waterLevel = -.75,
) {
  // World Builder uses metres, with body position at the feet (player.rs, water.rs).
  const { clamp, damp, smoothstep, lerp } = THREE.MathUtils
  const knee = 1.75 * .28, waist = 1.75 * .55, swimDepth = 1.3
  const surfaceFeet = waterLevel - swimDepth, surfaceEye = waterLevel + .24
  const position = new THREE.Vector3(0, Math.max(ground(0,0), surfaceFeet), 0)
  const waterDepth = () => Math.max(0, waterLevel - position.y)
  let flight = false, stepTravel = 0
  const swimming = () => !flight && rideHeading === undefined && position.y <= surfaceFeet + .001
  const underwater = () => swimming() && camera.position.y < waterLevel
  let eye = 1.62, stroke = 0, stepOffset = 0, previousMotion = -1
  const keys = new Set<string>()
  const events = new AbortController()
  const options = { signal: events.signal }
  let playing = false
  let yaw = 0, pitch = -.15, targetYaw = yaw, targetPitch = pitch
  let vx = 0, vz = 0, vy = 0, lift = 0, jump = 0
  let dodgeTime = 0, dodgeVX = 0, dodgeVZ = 0
  let distance = 0, bob = 0, kick = 0
  let interact = false
  let rideHeading: number | undefined
  let nativeCapture = false
  let press: PointerEvent | undefined
  let looking = false
  const locked = () => document.pointerLockElement === canvas
  const captured = () => nativeCapture || locked()
  const walking = () => keys.size > 0 || interact || jump > 0 || lift > 0 ||
    Math.abs(stepOffset) > .001 || Math.abs(vx)+Math.abs(vy)+Math.abs(vz) > .01
  const dot = document.createElement('div')
  dot.style.cssText = 'position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:#fff;box-shadow:0 0 0 1.5px #0008;pointer-events:none'
  dot.hidden = true
  canvas.parentElement?.append(dot)

  function look(dx:number, dy:number) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return
    const settings = canvas.parentElement?.dataset
    const gain = .0025 * clamp(Number(settings?.sensitivity) || 1, .1, 5)
    targetYaw -= dx * gain
    targetPitch = clamp(targetPitch + dy * gain * (settings?.invertY === 'true' ? 1 : -1), -1.38, 1.38)
  }
  function releasePointer() {
    if (press && canvas.hasPointerCapture(press.pointerId)) canvas.releasePointerCapture(press.pointerId)
    press = undefined
    looking = false
  }
  function release() {
    keys.clear()
    vx = vz = jump = 0
    if (flight || swimming()) vy = 0
    interact = false
    nativeCapture = false
    dot.hidden = true
    releasePointer()
    yaw = targetYaw
    pitch = targetPitch
    placeCamera()
  }
  function freeMouse() {
    release()
    if (locked()) document.exitPointerLock()
  }
  function key(code:string, down:boolean) {
    if (!/^(Key[EWASDCG]|Shift(Left|Right)|Arrow(Up|Down|Left|Right)|Space)$/.test(code)) return false
    if (!down) keys.delete(code)
    else if (!keys.has(code)) {
      keys.add(code)
      if (code === 'Space' && !flight && !swimming() && rideHeading === undefined) jump = .13
      if (code === 'KeyE' && !flight) interact = true
      if (code === 'KeyG' && !playing && rideHeading === undefined && !underwater()) {
        flight = !flight
        vy = jump = 0
        if (!flight) lift = Math.max(0, position.y - ground(position.x, position.z))
      }
    }
    return true
  }

  // The native chat sits above the webview. Only the host knows when its
  // scene is focused. Key events can precede the first mouse capture.
  window.addEventListener('summer:walk', event => {
    const data = (event as CustomEvent).detail
    if (!data || data.captured === false) return freeMouse()
    if (data.captured === true) {
      nativeCapture = true
      dot.hidden = false
    }
    if (nativeCapture) look(data.dx ?? 0, data.dy ?? 0)
    if (typeof data.code === 'string' && typeof data.down === 'boolean') key(data.code, data.down)
  }, options)

  // Browser Play also works outside the editor. Fall back to dragging if
  // WebKit declines the lock, and keep touch support.
  const code = (e: KeyboardEvent) => e.code || (e.key === ' ' ? 'Space' : e.key.length === 1 ? 'Key' + e.key.toUpperCase() : e.key)
  window.addEventListener('blur', freeMouse, options)
  window.addEventListener('focusin', e => { if (e.target !== canvas) freeMouse() }, options)
  window.addEventListener('keydown', e => {
    if ((!playing && !captured()) || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return
    const target = e.target === window ? document.activeElement : e.target
    if (target !== canvas && target !== document.body && target !== document.documentElement) return
    if (e.key === 'Tab' || e.key === 'Escape') {
      if (captured()) {
        e.preventDefault()
        freeMouse()
      }
      return
    }
    if (key(code(e), true)) e.preventDefault()
  }, options)
  window.addEventListener('keyup', e => key(code(e), false), options)
  document.addEventListener('pointerlockchange', () => {
    if (!locked()) return release()
    if (!playing) return freeMouse()
    releasePointer()
    dot.hidden = false
  }, options)
  document.addEventListener('mousemove', e => {
    if (locked()) look(e.movementX, e.movementY)
  }, options)
  canvas.addEventListener('pointerdown', e => {
    if (!playing || captured() || !e.isPrimary || e.button !== 0 || press) return
    press = e
    canvas.setPointerCapture(e.pointerId)
    if (e.pointerType === 'mouse' && canvas.requestPointerLock) {
      try { canvas.requestPointerLock()?.catch(() => {}) } catch { /* drag instead */ }
    }
  }, options)
  canvas.addEventListener('pointermove', e => {
    if (!press || press.pointerId !== e.pointerId || captured()) return
    const dx = e.clientX - press.clientX, dy = e.clientY - press.clientY
    if (!looking && Math.hypot(dx, dy) <= 6) return
    looking = true
    look(dx * 1.6, dy * 1.6)
    press = e
  }, options)
  canvas.addEventListener('lostpointercapture', e => {
    if (press?.pointerId === e.pointerId) releasePointer()
  }, options)

  // Sweep in short steps, then slide along the local tangent. Splitting
  // movement by world axes alone catches on every rotated wall.
  const floorAt = (x:number,z:number) => ground(x,z,position.y + eye)
  function canStand(x:number,z:number) {
    return x*x + z*z <= 104*104 && !blocks(x,z,position.y,eye) && floorAt(x,z) <= position.y + .45
  }
  // Newly placed stairs and low plinths are authored as solid meshes.
  // Raise the feet only if the whole step and its headroom are clear.
  function stepUp(x:number, z:number, maxY:number) {
    if (maxY <= position.y || x*x + z*z > 104*104 || floorAt(x,z) > maxY ||
        blocks(x,z,maxY,eye) || blocks(position.x,position.z,position.y,eye+maxY-position.y)) return false
    let low = position.y, high = maxY
    for (let i=0;i<7;i++) {
      const y = (low+high)*.5
      if (blocks(x,z,y,eye)) low = y
      else high = y
    }
    stepOffset -= high-position.y
    position.y = high
    return true
  }
  function move(dx:number,dz:number,maxY:number) {
    const x = position.x, z = position.z
    if (canStand(x+dx,z+dz) || stepUp(x+dx,z+dz,maxY)) {
      position.x += dx
      position.z += dz
      return
    }
    // Estimate the inward normal from the blocked side of the contact.
    let nx = 0, nz = 0
    for (let i=0; i<12; i++) {
      const a = i * Math.PI/6, u = Math.cos(a), v = Math.sin(a)
      if (!canStand(x+.13*u,z+.13*v)) {
        nx += u
        nz += v
      }
    }
    const length = nx*nx+nz*nz
    if (length < .01) return
    const dot = dx*nx+dz*nz
    // A head-on impact should stop. Quantised sample normals can otherwise
    // push a stationary player sideways around a narrow trunk.
    if (dot > 0 && dot*dot > .955*length*(dx*dx+dz*dz)) return
    const inward = Math.max(0,dot)/length
    const sx = dx-inward*nx, sz = dz-inward*nz
    if (canStand(x+sx,z+sz)) {
      position.x += sx
      position.z += sz
    } else if (canStand(x+dx,z)) {
      position.x += dx
    } else if (canStand(x,z+dz)) {
      position.z += dz
    }
  }

  // Spawn, a fresh edit, or a late-loading tree can put a solid around
  // someone who is already standing there. Find a nearby legal pose once.
  let recheck = 0
  function dislodge(dt:number) {
    recheck -= dt
    if (recheck > 0) return
    recheck = .2
    const {x,y,z} = position
    const floor = floorAt(x,z)
    if (!blocks(x,z,y,eye) && floor <= y+.45) {
      // The chat can be open while a platform underfoot is moved or deleted.
      // Wake gravity only when neither the terrain nor a solid supports us.
      return !flight && !swimming() && !walking() && !playing && !captured() &&
        Math.abs(y-floor)>.005 && !blocks(x,z,y-.025,eye)
    }
    for (let r=0; r<=8; r+=.2) {
      const n = r ? 24 : 1
      for (let i=0; i<n; i++) {
        const angle = yaw + i*Math.PI*2/n
        const u = x + r*Math.sin(angle), v = z + r*Math.cos(angle)
        if (u*u+v*v > 104*104) continue
        const floor = floorAt(u,v)
        const feet = flight || swimming() || lift>0 ? Math.max(y,floor) : Math.max(surfaceFeet,floor)
        if (blocks(u,v,feet,eye)) continue
        position.set(u,feet,v)
        vx = vy = vz = jump = stepOffset = 0
        lift = flight ? 0 : Math.max(0,feet-Math.max(floor,surfaceFeet))
        placeCamera()
        return
      }
    }
  }

  // A fast fall can cover more than a body length in a frame. Sweep the
  // full body and stop just shy of the first ceiling, roof or platform hit.
  function checkVertical(y:number, height:number) {
    const {x,z} = position
    const delta = position.y - y, rise = eye - height
    const count = Math.ceil(Math.max(Math.abs(delta),Math.abs(delta+rise))/.18)
    for (let i=1; i<=count; i++) {
      if (!blocks(x,z,y+delta*i/count,height+rise*i/count)) continue
      let clear = (i-1)/count, hit = i/count
      for (let j=0; j<7; j++) {
        const mid = (clear+hit)*.5
        if (blocks(x,z,y+delta*mid,height+rise*mid)) hit = mid
        else clear = mid
      }
      position.y = y + delta*clear
      eye = height + rise*clear
      vy = 0
      if (delta < 0) lift = 0
      else stepOffset = 0
      break
    }
  }

  function placeCamera() {
    camera.position.copy(position)
    // Don't let camera easing on a downward step put the lens through a lintel.
    const offset = stepOffset > 0 && blocks(position.x,position.z,position.y,eye+stepOffset) ? 0 : stepOffset
    camera.position.y += (rideHeading === undefined ? eye + offset : 1.06) + bob
    camera.rotation.set(pitch + kick, yaw, 0, 'YXZ')
    const motion = Number(swimming()) | (Number(underwater()) << 1) | (Number(flight) << 2) | (Number(rideHeading !== undefined) << 3)
    if (previousMotion !== motion) {
      previousMotion = motion
      window.dispatchEvent(new CustomEvent('summer:locomotion', {
        detail:{ swimming:swimming(), underwater:underwater(), flying:flight, riding:rideHeading !== undefined }
      }))
    }
  }
  placeCamera()
  const axis = (positive: string, negative: string) => Number(keys.has(positive)) - Number(keys.has(negative))
  function update(dt: number, active: boolean, ride?: (input: RideInput) => number | undefined) {
    if (playing && !active) freeMouse()
    playing = active
    if (playing && flight) {
      flight = false
      vy = 0
      lift = Math.max(0, position.y - ground(position.x, position.z))
    }
    dt = clamp(dt, 0, .065)
    const x = axis('KeyD', 'KeyA'), z = axis('KeyS', 'KeyW')
    // Rides stay mounted while chat is open. They own their reset on Stop.
    const heading = ride?.({ position, active: playing || captured(), interact, throttle: -z, steer: x, dt })
    interact = false
    const previousHeading = rideHeading
    rideHeading = heading
    const settle = heading === undefined && dislodge(dt)
    if (!settle && !playing && !captured() && !walking() && !swimming() && previousHeading === undefined && heading === undefined) return
    if (heading !== undefined) {
      if (previousHeading === undefined) {
        yaw = targetYaw = heading
        pitch = targetPitch = -.23
      } else {
        yaw += heading - previousHeading
        targetYaw += heading - previousHeading
      }
    }
    targetYaw += axis('ArrowLeft', 'ArrowRight') * 2.2 * dt
    targetPitch = clamp(targetPitch + axis('ArrowUp', 'ArrowDown') * 1.6 * dt, -1.38, 1.38)
    yaw = damp(yaw, targetYaw, 35, dt)
    pitch = damp(pitch, targetPitch, 35, dt)
    kick = damp(kick, 0, 13, dt)

    if (heading !== undefined) {
      vx = vz = vy = lift = jump = bob = stepOffset = 0
      placeCamera()
      return
    }
    if (previousHeading !== undefined) eye = swimming() ? 1.54 : 1.62
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight')
    const afloat = swimming()
    const vertical = axis('Space','KeyC')
    const wade = smoothstep(waterDepth(), knee*.6, waist)
    // At the surface a small downward look is normal. A deliberate downward
    // stroke or C takes us under. Once submerged, swim in the gaze direction.
    const angle = flight || (afloat && (underwater() || pitch < -.48)) ? pitch : 0
    const climb = vertical || -z * Math.sin(angle)
    const forward = z * (vertical ? 1 : Math.cos(angle))
    const pace = flight ? (sprint ? 15 : 6) : lerp(sprint ? 5.2 : 2.25, sprint ? 4 : 2.5, wade)
    const speed = pace / Math.max(1, Math.hypot(x,forward,climb))
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const grip = flight ? 9 : afloat ? 7 : 14
    vx = damp(vx, (c*x + s*forward) * speed, grip, dt)
    vz = damp(vz, (c*forward - s*x) * speed, grip, dt)
    const oldX = position.x, oldZ = position.z
    const dodgeFactor = dodgeTime > 0 ? Math.sin(Math.PI * dodgeTime / .22) : 0
    const moveX = vx + dodgeVX * dodgeFactor
    const moveZ = vz + dodgeVZ * dodgeFactor
    const steps = Math.ceil(Math.hypot(moveX,moveZ)*dt/.075)
    const maxY = !flight && !afloat && !lift && !vy ? position.y+.32 : position.y
    for (let i=0; i<steps; i++) move(moveX*dt/steps,moveZ*dt/steps,maxY)
    dodgeTime = Math.max(0, dodgeTime - dt)
    const oldY = position.y, oldEye = eye
    let stepped = false
    const floor = floorAt(position.x,position.z)
    if (flight) {
      vy = damp(vy, climb*speed, 10, dt)
      const low = Math.max(floor, surfaceFeet)
      const next = oldY + vy*dt
      position.y = clamp(next, low, Math.max(70, low))
      if (next !== position.y) vy = 0
      eye = damp(eye, 1.62, 8, dt)
      lift = stepOffset = jump = 0
    } else if (afloat && floor <= surfaceFeet) {
      // Track eye depth directly. The body goes horizontal on a dive, so
      // swimmers can reach the lake bed without the camera passing through it.
      const depth = waterLevel - floor
      const clearance = lerp(1.54, .48, smoothstep(depth, swimDepth, swimDepth + .88))
      const buoyancy = oldY + eye > waterLevel - .16 ? .68 : .055
      vy = damp(vy, climb ? climb*speed : buoyancy, 8, dt)
      const next = oldY + eye + vy*dt
      const viewY = clamp(next, floor + clearance, surfaceEye)
      if (viewY !== next) vy = 0
      position.y = Math.max(floor, viewY - 1.54)
      eye = viewY - position.y
      lift = stepOffset = jump = 0
    } else {
      const base = Math.max(floor, surfaceFeet)
      if (afloat) vy = 0
      if (jump > 0 && lift === 0 && !afloat) {
        vy = 6.8
        jump = 0
      }
      jump = Math.max(0,jump-dt)
      if (vy <= 0 && lift === 0 && Math.abs(oldY-base) <= .45) {
        position.y = base
        stepped = !afloat
      } else {
        position.y = Math.max(base, oldY + (vy-12*dt)*dt)
        vy = position.y > base ? vy-24*dt : 0
      }
      lift = Math.max(0,position.y-base)
      eye = damp(eye, swimming() ? 1.54 : 1.62,8,dt)
    }
    checkVertical(oldY,oldEye)
    // A solid may stop the feet before they reach the terrain below. Ease
    // the actual drop once, never the blocked distance on every frame.
    const drop = oldY-position.y
    if (stepped && Math.abs(drop)>.12) stepOffset += drop
    stepOffset = damp(clamp(stepOffset,-.35,.35),0,16,dt)
    const travel = Math.hypot(position.x-oldX,position.z-oldZ)
    if (flight || swimming() || lift > 0) stepTravel = 0
    else {
      stepTravel += travel
      const stride = sprint ? 1.12 : .76
      if (stepTravel >= stride) {
        stepTravel %= stride
        window.dispatchEvent(new CustomEvent('summer:step', {detail:{ wet:waterDepth()>.02, sprint }}))
      }
    }
    distance += travel
    const gait = flight || lift > 0 ? 0 : Math.min(1,travel/Math.max(.00001,dt*5.2))
    stroke += dt*2.3 + travel*.85
    const wave = (Math.sin(stroke)*.02 + Math.sin(stroke*.57)*.014) *
      smoothstep(position.y + eye - waterLevel, .04, .22)
    bob = damp(bob, swimming() ? wave : Math.sin(5*distance)*.035*gait, 18, dt)
    placeCamera()
  }
  function dodge() {
    if (!playing || swimming() || flight || rideHeading !== undefined || lift > .12 || dodgeTime > 0) return false
    dodgeTime = .22
    dodgeVX = Math.sin(yaw) * 7.5
    dodgeVZ = -Math.cos(yaw) * 7.5
    kick = .035
    return true
  }
  function snapshot() {
    return {
      position: position.toArray(), eye, stroke, stepOffset, yaw, pitch, targetYaw, targetPitch, distance, bob, kick,
      vx, vz, vy, lift, jump, nativeCapture, playing, rideHeading, flight, keys: [...keys],
    }
  }
  function restore(state: ReturnType<typeof snapshot>) {
    position.fromArray(state.position)
    flight = state.flight ?? false
    recheck = stepTravel = 0
    eye = state.eye ?? 1.62
    stroke = state.stroke ?? 0
    stepOffset = state.stepOffset ?? 0
    ;({yaw, pitch, targetYaw, targetPitch, distance, bob, kick, vx, vz, vy, lift, jump, nativeCapture, playing, rideHeading} = state)
    keys.clear()
    for (const code of state.keys) keys.add(code)
    dot.hidden = !captured()
    placeCamera()
  }
  function reset() {
    flight = interact = false
    stepTravel = 0
    rideHeading = undefined
    keys.clear()
    vx = vz = vy = lift = jump = distance = stepOffset = bob = kick = stroke = dodgeTime = dodgeVX = dodgeVZ = 0
    position.set(0, Math.max(ground(0,0),surfaceFeet), 0)
    yaw = targetYaw = 0
    pitch = targetPitch = -.15
    eye = swimming() ? 1.54 : 1.62
    recheck = 0
    dislodge(0)
    placeCamera()
  }
  return {
    position, update, dodge, isDodging: () => dodgeTime > 0, captured, walking, swimming, waterDepth, underwater, flying: () => flight,
    riding: () => rideHeading !== undefined, snapshot, restore, reset,
    cast() { if (playing) kick = .019 },
    dispose(keepLock = false) {
      events.abort()
      releasePointer()
      if (!keepLock && locked()) document.exitPointerLock()
      dot.remove()
    },
  }
}
