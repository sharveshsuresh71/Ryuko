import * as THREE from 'three'
import type { RideInput } from './player'
import { finishMaps } from './materials'

// The outline runs from the pointed bow around the transom and back.
const outline = [
  [0, -1.86], [.39, -1.49], [.68, -.92], [.78, -.24],
  [.76, .46], [.63, 1.13], [.45, 1.58],
  [-.45, 1.58], [-.63, 1.13], [-.76, .46], [-.78, -.24],
  [-.68, -.92], [-.39, -1.49],
]

export function createBoat(scene: THREE.Scene, waterLevel: number, mount: HTMLElement,
  ground: (x: number, z: number) => number,
  blocks: (x: number, z: number, feetY?:number, eyeHeight?:number) => boolean) {
  const boat = new THREE.Group()
  boat.name = 'Rowboat'
  const home = new THREE.Vector3(1.9, waterLevel, -12.6)
  const homeHeading = 1.25
  // The shoreline is editable. Leave enough depth under the entire hull.
  for (let i = 0; i < 10 && !floatsAt(home.x, home.z, homeHeading, true); i++) {
    home.x -= .3 * Math.sin(homeHeading)
    home.z -= .3 * Math.cos(homeHeading)
  }
  boat.position.copy(home)
  boat.rotation.order = 'YXZ'
  boat.rotation.y = homeHeading

  const { albedo:grain, shape:relief } = finishMaps('planks')
  const paint = new THREE.MeshStandardMaterial({ map: grain, color:0x228784, roughness: .7 })
  const trim = new THREE.MeshStandardMaterial({ color: '#d4ab71', map: grain, bumpMap: relief, bumpScale: .013, roughness: .64 })
  const wood = new THREE.MeshStandardMaterial({ color: '#795035', map: grain, bumpMap: relief, bumpScale: .017, roughness: .87 })
  const seat = new THREE.MeshStandardMaterial({ color: '#b58250', map: grain, bumpMap: relief, bumpScale: .014, roughness: .78 })
  const stripe = new THREE.MeshStandardMaterial({ color: '#e1cc9b', map: grain, roughness: .75 })
  const rings = [
    [.57, .78, -.30, .05], [.78, .89, -.08, .06], [.89, .94, .14, .08],
    [.91, .95, .18, .08], [.97, .99, .38, .17], [1, 1, .43, .17],
    [.91, .94, .43, .17], [.87, .92, .37, .17], [.68, .81, .105, 0],
  ]
  const positions: number[] = []
  for (const [width, length, height, sheer] of rings) {
    for (const [x, z] of outline) {
      positions.push(x * width, height + sheer * (Math.abs(z) / 1.86) ** 2, z * length)
    }
  }

  const indexedHull = new THREE.BufferGeometry()
  const indices: number[] = []
  const hullUVs: number[] = []
  const count = outline.length
  // Unwrap the sides along the boat's perimeter. Use the floor's own projection for the caps.
  const perimeter = [0]
  for (let i = 0; i < count; i++) {
    const [x, z] = outline[i], [nextX, nextZ] = outline[(i + 1) % count]
    perimeter.push(perimeter[i] + Math.hypot(nextX - x, nextZ - z))
  }
  const hullV = [.07, .30, .58, .65, .93, 1.10, 1.29, 1.46, 2.01]
  for (const [ring, material] of [0, 0, 4, 0, 1, 1, 1, 2].entries()) {
    const start = indices.length
    for (let i = 0; i < count; i++) {
      const a = ring * count + i
      const b = ring * count + (i + 1) % count
      indices.push(a, a + count, b + count, a, b + count, b)
      const u = 4 * perimeter[i] / perimeter[count], nextU = 4 * perimeter[i + 1] / perimeter[count]
      const v = hullV[ring], nextV = hullV[ring + 1]
      hullUVs.push(u, v, u, nextV, nextU, nextV, u, v, nextU, nextV, nextU, v)
    }
    indexedHull.addGroup(start, indices.length - start, material)
  }
  for (const [base, y, material] of [[0, -.30, 0], [rings.length - 1, .105, 3]]) {
    const center = positions.length / 3
    positions.push(0, y, 0)
    const start = indices.length
    for (let i = 0; i < count; i++) {
      const a = base * count + i
      const b = base * count + (i + 1) % count
      if (base === 0) indices.push(center, a, b)
      else indices.push(center, b, a)
    }
    for (const index of indices.slice(start)) {
      hullUVs.push(positions[3 * index + 2] / 1.9, positions[3 * index] / .42)
    }
    indexedHull.addGroup(start, indices.length - start, material)
  }
  indexedHull.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  indexedHull.setIndex(indices)
  indexedHull.computeVertexNormals()
  const geometry = indexedHull.toNonIndexed()
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(hullUVs, 2))
  const materials = [paint, trim, wood, seat, stripe]
  const hull = new THREE.Mesh(geometry, materials)
  hull.name = 'Painted hull'
  boat.add(hull)

  const planks: THREE.BoxGeometry[] = []
  function plank(material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number,
    parent = boat) {
    const box = new THREE.BoxGeometry(w, h, d)
    const { position, normal, uv } = box.attributes
    const alongX = w > d
    for (let i = 0; i < position.count; i++) {
      const along = alongX ? position.getX(i) : position.getZ(i)
      const across = alongX ? position.getZ(i) : position.getX(i)
      const vertical = position.getY(i)
      const end = Math.abs(alongX ? normal.getX(i) : normal.getZ(i)) > .5
      const side = Math.abs(normal.getY(i)) < .5
      uv.setXY(i, (end ? across : along) / 1.8 + x * 1.7 + z * .48,
        (side ? vertical + across : across) / .37 + x * 2.1 + z * .65)
    }
    planks.push(box)
    const mesh = new THREE.Mesh(box, material)
    mesh.position.set(x, y, z)
    parent.add(mesh)
  }
  for (const [z, width, depth] of [[-.71, 1.17, .28], [.15, 1.37, .33], [1.1, .99, .26]]) {
    plank(wood, 0, .245, z, width, .045, depth * .65)
    plank(seat, 0, .30, z, width, .074, depth)
  }
  for (const [x, length] of [[-.32, 1.45], [-.16, 2.04], [0, 2.39], [.16, 2.04], [.32, 1.45]]) {
    plank(trim, x, .12, -.015, .148, .033, length)
  }

  const bladeProfile = new THREE.Shape()
  bladeProfile.moveTo(.68, -.027)
  bladeProfile.lineTo(.91, -.081)
  bladeProfile.quadraticCurveTo(1.35, -.13, 1.43, -.089)
  bladeProfile.quadraticCurveTo(1.48, 0, 1.43, .089)
  bladeProfile.quadraticCurveTo(1.35, .13, .91, .081)
  bladeProfile.lineTo(.68, .027)
  bladeProfile.closePath()
  const blade = new THREE.ExtrudeGeometry(bladeProfile, {
    depth: .022, bevelThickness: .008, bevelSize: .008, bevelSegments: 1, curveSegments: 5,
  }).translate(0, 0, -.011).rotateX(Math.PI / 2)
  const shaft = new THREE.CylinderGeometry(.022, .029, 1.37, 10).rotateZ(-Math.PI / 2)
  for (const shape of [blade, shaft]) {
    const { position, uv } = shape.attributes
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, position.getX(i) / 1.8 + .22,
        shape === shaft ? uv.getX(i) * .32 : position.getZ(i) / .37 + .25)
    }
  }
  const oars = [-1, 1].map(side => {
    const pivot = new THREE.Group()
    pivot.name = 'Oar'
    pivot.rotation.order = 'YXZ'
    const handle = new THREE.Mesh(shaft, wood)
    handle.position.x = .12
    pivot.add(handle, new THREE.Mesh(blade, trim))
    boat.add(pivot)
    plank(wood, side * .755, .451, .09, .087, .052, .17)
    return { pivot, side }
  })
  const events = new AbortController()
  const { signal } = events
  const hint = document.createElement('div')
  hint.style.cssText = 'position:absolute;bottom:56px;left:50%;transform:translateX(-50%);max-width:calc(100% - 20px);padding:6px 13px;border-radius:24px;background:#100f0b9f;box-shadow:inset 0 0 0 1px #ffffff22;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);color:#fffdf5;font:500 12px/18px -apple-system,system-ui,sans-serif;white-space:nowrap;pointer-events:none'
  hint.hidden = true
  mount.append(hint)
  scene.add(boat)
  let previous = ''
  function showHint(message: string) {
    if (message === previous) return
    previous = message
    hint.hidden = !message
    if (!message) return
    hint.style.bottom = aboard ? '10px' : '54px'
    hint.replaceChildren()
    for (const phrase of message.split('|')) {
      const [code, label] = phrase.split(':')
      const key = document.createElement('kbd')
      key.style.cssText = 'margin-right:5px;padding:2px 5px;box-shadow:inset 0 0 0 1px #ffffff33;background:#ffffff1a;border-radius:5px;font:600 11px -apple-system,system-ui,sans-serif'
      if (hint.childNodes.length) key.style.marginLeft = '12px'
      key.textContent = code
      hint.append(key, label)
    }
  }

  let aboard = false
  let speed = 0
  let sparkBoost = 0
  let stroke = 0
  let effort = 0
  let steer = 0
  let active = false
  let underwater = false
  let flying = false
  let near = false
  let blockedExit = 0
  let blockedHull = 0
  const available = () => active && !underwater && !flying &&
    !mount.hasAttribute('data-hand') && !mount.hasAttribute('data-racing') &&
    !mount.hasAttribute('data-swing') && !mount.hasAttribute('data-direction')
  window.addEventListener('summer:locomotion', e => {
    const state = (e as CustomEvent).detail
    underwater = !!state?.underwater
    flying = !!state?.flying
  }, {signal})

  function canBoard(position: THREE.Vector3) {
    return !aboard && !flying && !underwater &&
      Math.hypot(position.x - boat.position.x, position.z - boat.position.z) <= 2.85 &&
      Math.abs(position.y - waterLevel) < 1.65
  }

  // Keep swimmers outside the hull, but allow diving underneath it.
  function hullBlocks(x: number, z: number) {
    const dx = x - boat.position.x, dz = z - boat.position.z
    if (dx*dx + dz*dz > 5) return false
    const c = Math.cos(boat.rotation.y), s = Math.sin(boat.rotation.y)
    const across = dx*c - dz*s
    const along = dx*s + dz*c
    const end = along - THREE.MathUtils.clamp(along,-1.02,.72)
    return across*across + end*end < 1.07*1.07
  }

  // Step onto the bank if possible, otherwise slip over the side into the lake.
  const swimSpot = new THREE.Vector3()
  function disembark(position: THREE.Vector3) {
    if (!aboard) return false
    let wet = false, placed = false
    outer: for (let radius = 1.32; radius < 2.85; radius += .24) {
      for (let i = 0; i < 18; i++) {
        const angle = boat.rotation.y + i*Math.PI/9
        const x = boat.position.x + Math.cos(angle) * radius
        const z = boat.position.z - Math.sin(angle) * radius
        const y = ground(x, z)
        if (hullBlocks(x,z) || y > waterLevel+1.1 || blocks(x,z,Math.max(y,waterLevel-1.30),1.62)) continue
        if (y >= waterLevel) {
          position.set(x,y,z)
          placed = true
          break outer
        }
        if (!wet) {
          swimSpot.set(x,Math.max(y,waterLevel-1.30),z)
          wet = true
        }
      }
    }
    if (!placed && !wet) return false
    if (!placed) position.copy(swimSpot)
    aboard = false
    mount.removeAttribute('data-riding')
    speed = sparkBoost = effort = steer = 0
    return true
  }

  function floatsAt(x: number, z: number, heading: number, initial = false) {
    const sin = Math.sin(heading), cos = Math.cos(heading)
    for (const [u,v] of outline) {
      const px = x + .8 * (u*cos + v*sin), pz = z + .8 * (v*cos - u*sin)
      if (ground(px,pz) >= waterLevel-.23 || (!initial && blocks(px,pz,waterLevel-.3,1.6))) return false
    }
    return true
  }

  function control(input: RideInput) {
    const {position, interact, throttle, steer: turn, dt} = input
    active = input.active
    near = canBoard(position)
    if (interact && available()) {
      if (near) {
        aboard = true
        mount.setAttribute('data-riding','')
      } else if (aboard) {
        if (disembark(position)) return
        blockedExit = 2
      }
    }
    if (!aboard) return
    // Releasing the mouse opens chat without dismounting or moving the vessel.
    if (available()) {
      steer = turn
      effort = THREE.MathUtils.damp(effort, Math.max(Math.abs(throttle), Math.abs(turn) * .7), 6, dt)
      // One soft splash as both blades enter. Steering in place alternates
      // the oars, so the second blade lands halfway through the stroke.
      const pace = (5.4 + .55 * sparkBoost) * effort
      const before = stroke
      stroke += dt * (throttle < 0 ? -1 : 1) * pace
      const spacing = turn ? Math.PI : 2 * Math.PI
      if (effort > .28 && Math.floor(before/spacing) !== Math.floor(stroke/spacing)) {
        window.dispatchEvent(new CustomEvent('summer:oar', { detail: effort }))
      }
      speed = THREE.MathUtils.damp(speed, throttle * (throttle < 0 ? 2.05 : 3.8 + sparkBoost), 2.2, dt)
      const heading = boat.rotation.y - turn * (1.1 + Math.abs(speed) * .14) * dt
      const x = boat.position.x - Math.sin(heading) * speed * dt
      const z = boat.position.z - Math.cos(heading) * speed * dt
      if (Math.abs(speed) > .002 || turn) {
        if (floatsAt(x, z, heading)) {
          boat.position.x = x
          boat.position.z = z
          boat.rotation.y = heading
          blockedHull = 0
        } else {
          if (throttle > 0) blockedHull = 1.25
          speed = 0
          if (turn && floatsAt(boat.position.x, boat.position.z, heading)) boat.rotation.y = heading
        }
      }
    } else speed = steer = effort = 0
    blockedExit = Math.max(0,blockedExit-dt)
    blockedHull = Math.max(0,blockedHull-dt)
    position.set(boat.position.x, boat.position.y + .20, boat.position.z)
    return boat.rotation.y
  }

  // A fixed pool of rings leaves the wakes in world space as the oars move.
  const ring = new THREE.RingGeometry(.84,1,18).rotateX(-Math.PI/2)
  const foam = new THREE.MeshBasicMaterial({color:0xe9ffff, transparent:true, opacity:.42, depthWrite:false})
  const wake = new THREE.InstancedMesh(ring,foam,40)
  wake.frustumCulled = false
  wake.count = 0
  scene.add(wake)
  const trail = Array.from({length:40}, () => ({x:0,z:0,dx:0,dz:0,age:2}))
  const drop = new THREE.Object3D()
  let cursor = 0, lastWake = 0, lastTime = 0
  function ripple(time: number) {
    const dt = THREE.MathUtils.clamp(time-lastTime,0,.1)
    lastTime = time
    if (aboard && effort > .15 && time-lastWake > .064) {
      lastWake = time
      const s = Math.sin(boat.rotation.y), c = Math.cos(boat.rotation.y)
      for (const {pivot,side} of oars) {
        const bladeIn = pivot.rotation.z < -.29
        const lateral = side * (bladeIn ? 1.94 : .61)
        const along = bladeIn ? -.32*Math.sin(stroke) : 1.3
        const bead = trail[cursor++ % trail.length]
        bead.x = boat.position.x + lateral*c + along*s
        bead.z = boat.position.z - lateral*s + along*c
        bead.dx = c*side*.38 + s*speed*.12
        bead.dz = -s*side*.38 + c*speed*.12
        bead.age = 0
      }
    }
    let n = 0
    for (const bead of trail) {
      if (bead.age >= 1.2) continue
      bead.age += dt
      const t = Math.min(1,bead.age/1.2)
      drop.position.set(bead.x + bead.dx*t,waterLevel+.045,bead.z + bead.dz*t)
      drop.scale.setScalar((.055 + t*.72)*(1-t))
      drop.updateMatrix()
      wake.setMatrixAt(n++,drop.matrix)
    }
    wake.count = n
    wake.visible = n > 0
    if (n) wake.instanceMatrix.needsUpdate = true
  }

  function reset() {
    aboard = near = false
    boat.position.copy(home)
    boat.rotation.y = homeHeading
    speed = sparkBoost = effort = stroke = steer = blockedExit = blockedHull = 0
    for (const bead of trail) bead.age = 2
    wake.count = 0
    wake.visible = false
    mount.removeAttribute('data-riding')
    showHint('')
  }
  // Rewind only this vessel, never the world. An edit may have filled in
  // the launch site since the last lap. Find nearby water before moving.
  function relaunch() {
    if (!aboard || !available()) return false
    const s = Math.sin(homeHeading), c = Math.cos(homeHeading)
    for (let i = 0; i <= 8; i++) {
      const x = home.x - i * .45 * s, z = home.z - i * .45 * c
      if (!floatsAt(x,z,homeHeading)) continue
      reset()
      boat.position.set(x,waterLevel,z)
      aboard = true
      mount.setAttribute('data-riding','')
      return true
    }
    return false
  }
  window.addEventListener('summer:restart', reset, {signal})

  return {
    control, canBoard, disembark, reset, available, relaunch,
    blocks: (x:number,z:number,feetY=waterLevel,eyeHeight=1.62) =>
      !aboard && feetY+eyeHeight > waterLevel-.49 && feetY < waterLevel+.58 && hullBlocks(x,z),
    isAboard: () => aboard,
    setSparkBoost(extraSpeed: number) { sparkBoost = extraSpeed },
    snapshot: () => ({ aboard, position:boat.position.clone(), heading:boat.rotation.y,
      speed, stroke, effort, steer, sparkBoost, underwater, flying }),
    restore(saved: {aboard:boolean, position:THREE.Vector3, heading:number, speed:number,
      stroke:number, effort:number, steer:number, sparkBoost?:number, underwater?:boolean, flying?:boolean}) {
      for (const bead of trail) bead.age = 2
      wake.count = 0
      wake.visible = false
      blockedExit = blockedHull = 0
      boat.position.copy(saved.position)
      boat.rotation.y = saved.heading
      mount.toggleAttribute('data-riding', saved.aboard)
      ;({aboard,speed,stroke,effort,steer,sparkBoost=0,underwater=false,flying=false}=saved)
    },
    state: () => ({ aboard, position: boat.position.toArray(), heading: boat.rotation.y }),
    update(time: number, playing = false) {
      if (mount.hasAttribute('data-riding') !== aboard) mount.toggleAttribute('data-riding',aboard)
      if (!available()) showHint('')
      else if (!aboard) showHint(near ? 'E:Board rowboat' : '')
      else if (blockedExit) showHint('S:Back into open water')
      else if (blockedHull) showHint('S:Reverse|A/D:Steer|E:Get out')
      else showHint('W/S:Row|A/D:Steer|E:Get out' + (playing || mount.clientWidth < 410 ? '' : '|Tab:Chat'))
      boat.position.y = waterLevel + .025 * Math.sin(time * 1.35)
      boat.rotation.x = .017 * Math.sin(time * 1.1 + .4)
      boat.rotation.z = .024 * Math.sin(time * 1.48) - (aboard ? steer * effort * .022 : 0)
      for (const { pivot, side } of oars) {
        if (aboard) {
          const pull = stroke + (side * steer > 0 ? Math.PI : 0)
          pivot.position.set(side * .766, .47, .09)
          pivot.rotation.y = (side < 0 ? Math.PI : 0) + side * Math.sin(pull) * effort * .58
          pivot.rotation.z = -.14 - Math.cos(pull) * effort * .3
        } else {
          pivot.position.set(side * .415, .378, .61)
          pivot.rotation.y = Math.PI / 2
          pivot.rotation.z = 0
        }
      }
      ripple(time)
    },
    dispose() {
      events.abort()
      mount.removeAttribute('data-riding')
      scene.remove(boat, wake)
      ring.dispose()
      foam.dispose()
      wake.dispose()
      indexedHull.dispose()
      hint.remove()
      geometry.dispose()
      for (const plank of planks) plank.dispose()
      blade.dispose()
      shaft.dispose()
      for (const material of materials) material.dispose()
    },
  }
}
