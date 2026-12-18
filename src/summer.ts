import * as THREE from 'three'

// Section the real triangles once per edit, from the foundation up. The
// resulting short paths lie on the object (a sloping roof, curved hull or
// open arch), never on the corners of an invisible selection box.
function traceSurface(group:THREE.Object3D, box:THREE.Box3, eye:THREE.Vector3) {
  const paths = Array.from({length:7},()=>({
    lines: [] as THREE.Vector3[],
    target: new THREE.Vector3(), nearest: Infinity,
  }))
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone()
  const p = a.clone(), q = a.clone(), mid = a.clone()
  const rise = box.max.y - box.min.y
  let budget = 3584
  function cut(out:THREE.Vector3, v:THREE.Vector3, w:THREE.Vector3, height:number) {
    out.lerpVectors(v,w,(height-v.y)/(w.y-v.y))
  }
  group.traverseVisible(obj => {
    if (!budget || !(obj instanceof THREE.Mesh) || obj instanceof THREE.InstancedMesh || obj instanceof THREE.SkinnedMesh) return
    const geo:THREE.BufferGeometry = obj.geometry
    const pos = geo.getAttribute('position')
    if (!pos) return
    const indices = geo.index, start = geo.drawRange.start
    const end = Math.min(indices?.count ?? pos.count,start+geo.drawRange.count)
    const stride = 3*Math.max(1,Math.ceil((end-start)/(3*Math.min(budget,768))))
    function vertex(v:THREE.Vector3, i:number) {
      v.fromBufferAttribute(pos,indices ? indices.getX(i):i).applyMatrix4(obj.matrixWorld)
    }
    for (let i=start; i+2<end && budget>0; i+=stride) {
      budget--
      vertex(a,i)
      vertex(b,i+1)
      vertex(c,i+2)
      const lo = Math.min(a.y,b.y,c.y), hi = Math.max(a.y,b.y,c.y)
      for (let j=0; j<paths.length; j++) {
        const path = paths[j]
        const h = box.min.y + rise*(j+.45)/paths.length
        if (!(h>=lo && h<hi)) continue
        if ((a.y>h) === (b.y>h)) {
          cut(p,a,c,h); cut(q,b,c,h)
        } else {
          cut(p,a,b,h)
          if ((a.y>h) === (c.y>h)) cut(q,b,c,h)
          else cut(q,a,c,h)
        }
        if (p.distanceToSquared(q)<.0004) continue
        const d = mid.lerpVectors(p,q,.5).distanceToSquared(eye)
        if (!Number.isFinite(d)) continue
        if (d<path.nearest) {
          path.nearest = d
          path.target.copy(mid)
        }
        // A hard limit prevents a dense model overwhelming the light pool.
        if (path.lines.length<48) path.lines.push(p.clone(),q.clone())
      }
    }
  })
  return paths.filter(path=>path.lines.length)
}

// World Builder's architect.rs and architect.wesl, in Three.js world units.
// The player can walk around her. Only her glow faces the camera.
export function createSummer(scene: THREE.Scene, camera: THREE.PerspectiveCamera,
  ground: (x:number, z:number) => number = () => 0, scenery:readonly THREE.Box3[] = [],
  startVisible = true) {
  const root = new THREE.Group()
  root.name = 'Summer'
  root.visible = startVisible
  const clock = { value: 0 }
  const open = { value: 1 }
  const work = { value: 0 }
  const eyes = { value: new THREE.Vector2() }
  const smile = { value: 0 }
  const voice = { value: 0 }
  const events = new AbortController()
  type Hints = {call?:boolean, micMuted?:boolean, speaking?:boolean}
  const hints:Hints = {}
  function voiceState(data?:Hints) {
    if (typeof data?.call==='boolean') hints.call = data.call
    if (typeof data?.micMuted==='boolean') hints.micMuted = data.micMuted
    if (typeof data?.speaking==='boolean') hints.speaking = data.speaking
  }
  voiceState((window as Window & {__summerHints?:Hints}).__summerHints)
  window.addEventListener('summer:settings', e => {
    voiceState((e as CustomEvent<Hints>).detail)
  },{signal:events.signal})
  const vertexShader = `
    varying vec3 local, viewNormal;
    void main() {
      local = position;
      viewNormal = normalMatrix * normal;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }
  `
  const pearl = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 26), new THREE.ShaderMaterial({
    uniforms: { t: clock, lid: open, eyes, smile, work },
    vertexShader,
    fragmentShader: `
      varying vec3 local, viewNormal;
      uniform float t, lid, smile, work;
      uniform vec2 eyes;
      void main() {
        vec3 n = normalize(local);
        float facing = max(0., normalize(viewNormal).z);
        float gleam = max(0., dot(n, normalize(vec3(-.32 + .1*sin(t),.6,1.))));
        vec3 body = mix(vec3(.54,.53,.51), vec3(1.,.982,.94), pow(facing,1.5));
        body += vec3(.03,.36,.9)*work*pow(1.-facing,1.8);
        body += .09*pow(gleam,8.) + .09*pow(1.-facing,4.);
        vec2 uv = vec2(atan(abs(n.x), n.z), asin(clamp(n.y,-1.,1.)));
        vec2 shift = eyes*vec2(.05,.035);
        shift.x *= n.x < 0. ? -1. : 1.;
        vec2 q = (uv-vec2(.4,.02)-shift)/vec2(.2,.28);
        q.x *= n.x < 0. ? -1. : 1.;
        float d = pow(pow(abs(q.x),2.6)+pow(abs(q.y),2.6),1./2.6);
        float aa = clamp(fwidth(d)*.62,.03,.35);
        float cover = 1.-smoothstep(1.-aa,1.+aa,d);
        float top = mix(-.92,1.22,lid) - .1*q.x*q.x;
        cover *= 1.-smoothstep(top-aa,top+aa,q.y);
        float low = -1.2 + smile*(1.25-.75*q.x*q.x);
        cover *= smoothstep(low-aa,low+aa,q.y);
        vec2 c = q - eyes*.28;
        float pool = 1.-smoothstep(0.,1.13,length((c+vec2(0.,.64))*vec2(.8,1.2)));
        vec3 eye = vec3(.012,.01,.009) + vec3(.36,.30,.23)*pool*pool;
        eye *= .25 + .75*smoothstep(.32,.55,length(c-vec2(0.,.12)));
        float glint = 1.-smoothstep(.29-aa,.29+aa,length((c-vec2(.36,.45))*vec2(1.,.85)));
        float fleck = 1.-smoothstep(.12-aa,.12+aa,length(c+vec2(.36,.27)));
        eye = mix(eye,vec3(1.),max(glint,fleck*.86));
        gl_FragColor = vec4(mix(body,eye,cover),1.);
        #include <colorspace_fragment>
      }
    `,
  }))
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { t: clock, work, voice },
    vertexShader,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    fragmentShader: `
      varying vec3 local, viewNormal;
      uniform float t, work, voice;
      void main() {
        vec2 p = local.xy;
        float r = length(p), a = atan(p.y,p.x);
        float rays = (.5+.5*sin(a*9.+t*.31))*(.5+.5*sin(a*14.-t*.23+1.7));
        float glow = .55*exp(-r*r*8.) + .45*exp(-r*r*23.) + .09*rays*exp(-r*3.);
        float fade = 1.-smoothstep(.79,1.,r);
        vec3 tint = mix(vec3(1.,.95,.86),vec3(.24,.58,1.),work);
        // Warm breath while speaking. Only committed changes cast blue light.
        glow += voice*.24*exp(-r*r*7.);
        gl_FragColor = vec4(tint*glow*(1.+work*(.9+.35*sin(5.*t))),fade);
      }
    `,
  }))
  root.add(pearl, halo)
  scene.add(root)

  // All streaks, sparks and survey markers share one world-space point pool.
  const dots = new THREE.BufferGeometry()
  const coords = new THREE.BufferAttribute(new Float32Array(1024 * 3), 3)
  const power = new THREE.BufferAttribute(new Float32Array(1024), 1)
  const opacity = new THREE.BufferAttribute(new Float32Array(1024), 1)
  dots.setAttribute('opacityScale', opacity)
  dots.setAttribute('position', coords)
  dots.setAttribute('power', power)
  const light = new THREE.Points(dots, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      attribute float power, opacityScale;
      varying float intensity;
      void main() {
        intensity = opacityScale;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        gl_PointSize = clamp(190.*power/max(1.,gl_Position.w), 4., 112.);
      }
    `,
    fragmentShader: `
      varying float intensity;
      void main() {
        vec2 p = gl_PointCoord - .5;
        float d = dot(p,p);
        float hot = exp(-d * 70.);
        float a = (exp(-d*18.)*.60 + 1.-smoothstep(.016,.031,d))*intensity;
        gl_FragColor = vec4(mix(vec3(.03,.47,1.),vec3(.9,1.,1.),hot),min(1.,a));
      }
    `,
  }))
  light.name = 'Summer • stardust'
  light.visible = false
  light.frustumCulled = false
  light.renderOrder = 2
  scene.add(light)

  const line = new THREE.LineSegments(new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color:0x48bfff, transparent:true, depthWrite:false, toneMapped:false }))
  line.name = 'Summer • survey'
  line.renderOrder = 1
  line.visible = false
  line.frustumCulled = false
  scene.add(line)
  const segments = new THREE.BufferAttribute(new Float32Array(2 * 3 * (7 * 24 + 16 * 18 + 32)),3)
  line.geometry.setAttribute('position',segments)
  let count = 0, ends = 0
  function dot(v:THREE.Vector3, size:number, alpha=1) {
    if (count >= power.count || alpha <= 0 || size<=.001) return
    coords.setXYZ(count, v.x,v.y,v.z)
    power.setX(count,size)
    opacity.setX(count++,alpha)
  }
  function connect(a:THREE.Vector3,b:THREE.Vector3) {
    if (ends >= segments.count) return
    segments.setXYZ(ends++,a.x,a.y,a.z)
    segments.setXYZ(ends++,b.x,b.y,b.z)
  }

  const { clamp, smoothstep, damp } = THREE.MathUtils
  const anchor = new THREE.Vector3()
  const velocity = new THREE.Vector3()
  const site = new THREE.Vector3()
  const half = new THREE.Vector3()
  const cursor = new THREE.Vector3()
  const delta = new THREE.Vector3()
  const back = new THREE.Vector3()
  const across = new THREE.Vector3()
  const middle = new THREE.Vector3()
  const land = (at:THREE.Vector3) => Math.max(-.75, ground(at.x,at.z))
  let placed = false, presence = Number(startVisible), yaw = 0, pitch = 0, roll = 0
  let age = 0, until = 0, spin = 0
  let interest = 0, lookUntil = 0, settle = -10, nextRoam = 0
  let working = false, approached = false
  const lookAt = new THREE.Vector3()
  const perch = new THREE.Vector3()
  const travel = new THREE.Vector3()
  const direction = new THREE.Vector3()
  const original = new THREE.Matrix4()
  const movement = new THREE.Matrix4()
  let lastSurvey = -Infinity
  const shift = new THREE.Vector3()
  const arrival = new THREE.Vector3()
  let lead = false, leadAge = 0
  const marks: THREE.Vector3[] = []
  let paths: ReturnType<typeof traceSurface> = []
  const trail = Array.from({length:28},()=>({at:new THREE.Vector3(),time:-Infinity}))
  let head = -1
  let firstPass = false, glance = 0, nextGlance = 6, glanceUntil = 0, looked = false
  let attention = 0, lastSmile = -10
  const local = new THREE.Vector3()
  const inverse = new THREE.Quaternion()
  // Only show the longer introductory flight once per project. Taking the
  // waypoint at commit time keeps the camera entirely under player control.
  let welcomed = false
  function welcome() {
    if (welcomed) return false
    welcomed = true
    try {
      const key = 'summer-world-first-flight'
      if (localStorage.getItem(key)) return false
      localStorage.setItem(key,'1')
    } catch { /* Local storage unavailable. Once per visit is fine. */ }
    return true
  }
  const shots: {goal:THREE.Vector3, sent:number}[] = []
  let nextShot = 0, index = 0, flightTime = 0
  const waiting = new Map<string, THREE.Object3D>()
  let nextVisit = 0, visitGap = 0
  let current: THREE.Object3D | undefined

  // architect.rs clear_of: leave .42 m around solids and .78 m over land.
  // Level edits replace their root, so each static bounds calculation lives
  // exactly as long as its building. Do not traverse the world every frame.
  const bounds = new WeakMap<THREE.Object3D, THREE.Box3>()
  const obstacles: THREE.Box3[] = []
  let riding = false, boat:THREE.Object3D|undefined
  window.addEventListener('summer:locomotion',e=>{
    riding = !!(e as CustomEvent).detail?.riding
  },{signal:events.signal})
  const path = new THREE.Ray()
  const hit = new THREE.Vector3()
  const before = new THREE.Vector3()
  let stale = true
  const invalidate = () => { stale = true }
  scene.addEventListener('childadded',invalidate)
  scene.addEventListener('childremoved',invalidate)
  window.addEventListener('summer:terrain-ready',invalidate,{signal:events.signal})
  function gather() {
    if (!stale) return
    stale = false
    obstacles.length = 0
    boat = undefined
    for (const box of scenery) obstacles.push(box)
    for (const obj of scene.children) {
      if (obj.userData.summerPart==='boat' && obj.name==='Rowboat') boat = obj
      if (!obj.visible || typeof obj.userData.summerLevelId !== 'string') continue
      let box = bounds.get(obj)
      if (!box) {
        box = new THREE.Box3().setFromObject(obj).expandByScalar(.42)
        bounds.set(obj,box)
      }
      if (!box.isEmpty()) obstacles.push(box)
    }
  }

  // Move a blocked destination to the nearest free face. Project the goal,
  // not Summer's position, so new buildings do not snap her onto the roof.
  function clearGoal(goal:THREE.Vector3) {
    for (const box of obstacles) {
      if (!box.containsPoint(goal)) continue
      const {min,max} = box
      const x = goal.x-min.x < max.x-goal.x ? min.x-.35 : max.x+.35
      const z = goal.z-min.z < max.z-goal.z ? min.z-.35 : max.z+.35
      if (Math.abs(goal.x-x)<Math.abs(goal.z-z)) goal.x = x
      else goal.z = z
    }
    goal.y = Math.max(goal.y,land(goal)+.78)
  }

  // Look ahead along the horizontal path. Rise on approach and hold that
  // height until clear of the far wall. The same spring handles the descent.
  function route(goal:THREE.Vector3) {
    clearGoal(goal)
    const pos = root.position
    path.direction.subVectors(goal,pos).setY(0)
    const distance = path.direction.length()
    if (distance<.001) return
    path.direction.divideScalar(distance)
    path.origin.copy(pos)
    let advance = distance
    for (const box of obstacles) {
      if (box.min.x>pos.x+14 || box.max.x<pos.x-14 || box.min.z>pos.z+14 || box.max.z<pos.z-14) continue
      path.origin.y = box.max.y-.01
      const above = box.containsPoint(path.origin)
      if (!above && !path.intersectBox(box,hit)) continue
      const near = above ? 0 : path.origin.distanceTo(hit)
      if (near>distance || near>14) continue
      if (above && pos.y<box.max.y) continue // A new wall appeared around her. Exit laterally.
      goal.y = Math.max(goal.y,box.max.y+.85)
      if (pos.y<box.max.y+.1) advance = Math.min(advance,Math.max(0,near-.4))
    }
    if (advance<distance) {
      goal.x = pos.x + path.direction.x*advance
      goal.z = pos.z + path.direction.z*advance
    }
  }

  // Sweep the actual step as well. Momentum or a player stepping into
  // Summer can move her away from the planned line, even at low frame rates.
  function guardStep() {
    path.origin.copy(before)
    path.direction.subVectors(root.position,before)
    let distance = path.direction.length()
    if (distance<1e-6) return
    path.direction.divideScalar(distance)
    for (const box of obstacles) {
      if (box.min.x>before.x+distance || box.max.x<before.x-distance ||
          box.min.z>before.z+distance || box.max.z<before.z-distance) continue
      if (box.containsPoint(before) || !path.intersectBox(box,hit)) continue
      const reach = hit.distanceTo(before)
      if (reach>distance) continue
      distance = Math.max(0,reach-.015)
      path.at(distance,root.position)
      for (const k of ['x','y','z'] as const) {
        if (Math.min(Math.abs(hit[k]-box.min[k]),Math.abs(hit[k]-box.max[k]))<.001) velocity[k]=0
      }
    }
  }

  // Wait for the first player update. createPlayer installs the camera after us.
  function spawn() {
    camera.getWorldDirection(delta).setY(0).normalize()
    across.set(-delta.z,0,delta.x)
    anchor.copy(camera.position).addScaledVector(delta,5).addScaledVector(across,1.7)
    anchor.y = clamp(camera.position.y-.37,land(anchor)+1.25,land(anchor)+2.8)
    gather()
    clearGoal(anchor)
    root.position.copy(anchor)
    perch.copy(anchor)
    delta.subVectors(camera.position,anchor)
    yaw = Math.atan2(delta.x,delta.z)
    placed = true
  }

  function focus(at:THREE.Vector3, size?:THREE.Vector3) {
    if (!placed) spawn()
    age = 0
    nextShot = 0
    index = 0
    marks.length = 0
    site.copy(at)
    if (size) half.copy(size).multiplyScalar(.5).clampScalar(.25,20)
    else {
      half.set(1.6,1,1.6)
      site.y += half.y
    }
    // Choose the near side only once. Walking or turning cannot drag the work.
    back.subVectors(camera.position,site).setY(0)
    if (back.length() < .3) back.set(1,0,0)
    back.normalize()
    across.set(-back.z,0,back.x)
    const side = across.dot(delta.subVectors(root.position,site)) >= 0 ? 1 : -1
    const reach = Math.min(12,Math.max(half.x,half.z))+1.4
    anchor.copy(site).addScaledVector(back,.88*reach).addScaledVector(across,.47*side*reach)
    anchor.y = Math.max(land(anchor),site.y-half.y) + 1.1 + Math.min(half.y*.6,1.5)
    gather()
    clearGoal(anchor)
    // Lead the eye once via a point in the view. Later trips bank toward
    // the object directly. Neither path changes when the person turns.
    const span = anchor.distanceTo(root.position)
    firstPass = span>4 && waiting.size===0 && welcome()
    lead = span > 3 && waiting.size===0
    leadAge = 0
    if (firstPass) {
      camera.getWorldDirection(direction)
      middle.copy(camera.position).addScaledVector(direction,4.2)
      middle.y = Math.max(middle.y-.2,land(middle)+1.25)
      clearGoal(middle)
    } else if (lead) {
      middle.lerpVectors(root.position,anchor,.52)
        .addScaledVector(across,side*Math.min(span*.15,2.4))
      middle.y = Math.max(land(middle)+1.6,middle.y+Math.min(2.9,.32*span))
    }
  }

  // An agent may inspect a location or ultimately make no change. The only
  // entry into construction is build() below, after a live commit.
  function begin(at:THREE.Vector3, _size?:THREE.Vector3) {
    lookAt.copy(at)
    lookUntil = flightTime+1.7
  }
  function finish() {
    lookUntil = 0
  }
  function flyTo(at:THREE.Vector3) {
    if (!placed) spawn()
    if (working) return
    anchor.copy(at)
    gather()
    clearGoal(anchor)
    perch.copy(anchor)
    nextRoam = flightTime + 2
  }

  // Stay where the work happened. Step aside for someone walking past.
  // Only a new conversation from far away brings her back to the player.
  function idle(t:number, listening:boolean) {
    const eye = camera.position
    // The original architect rests beside an occupied seat. Stay on the
    // same side as the boat turns, independent of where the player looks.
    if (riding && boat?.visible) {
      const a = boat.rotation.y
      anchor.copy(boat.position)
      anchor.x += 1.31*Math.cos(a)-.85*Math.sin(a)
      anchor.z -= 1.31*Math.sin(a)+.85*Math.cos(a)
      anchor.y += 1.52+.065*Math.sin(1.6*t)
      return 6
    }
    const invite = listening && !approached && eye.distanceToSquared(perch)>625
    approached = listening
    if (flightTime >= nextRoam || invite) {
      nextRoam = flightTime+.3
      travel.subVectors(eye,perch)
      if (invite || (Math.abs(travel.y)<1.65 && travel.setY(0).lengthSq()<1.12)) {
        camera.getWorldDirection(direction).setY(0).normalize()
        const side = direction.z*travel.x-direction.x*travel.z > 0 ? 1 : -1
        across.set(-direction.z,0,direction.x)
        perch.copy(eye).addScaledVector(direction,invite ? 6:.9)
          .addScaledVector(across,side*(invite ? 1.6:1.5))
        perch.y = clamp(eye.y-.37,land(perch)+1.25,land(perch)+2.8)
        clearGoal(perch)
        nextRoam = flightTime+1.3
      }
    }
    // Settle to one side after a delivery. A low, asymmetric figure of eight
    // makes idle movement legible without following every mouse movement.
    const amount = .54-.4*Math.max(interest,attention)
    anchor.copy(perch)
    anchor.x += amount*(.52*Math.sin(.62*t)+.18*Math.cos(1.22*t))
    anchor.z += amount*.4*Math.sin(.88*t)
    anchor.y += .1*Math.sin(t*1.6)+.11*interest
    // Catch up over long distances without snapping to the new perch.
    const resting = 2.4+1.35*interest
    return THREE.MathUtils.lerp(resting,5.4,smoothstep(anchor.distanceTo(root.position),1.8,8))
  }

  // A custom game swaps a whole scene in one edit. Survey a visible subject
  // near the center of the view, not the bounds of its sky and horizon.
  function subject(game:THREE.Object3D) {
    game.updateWorldMatrix(true,true)
    camera.updateWorldMatrix(true,false)
    const center = new THREE.Vector3()
    let best:THREE.Object3D|undefined, score = Infinity
    game.traverseVisible(obj=>{
      if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.InstancedMesh || obj instanceof THREE.SkinnedMesh) return
      const g:THREE.BufferGeometry = obj.geometry
      if (!g.attributes.position || !g.drawRange.count) return
      if (!g.boundingSphere) g.computeBoundingSphere()
      const sphere = g.boundingSphere
      if (!sphere) return
      center.copy(sphere.center).applyMatrix4(obj.matrixWorld)
      const distance = center.distanceTo(camera.position)
      const r = sphere.radius*obj.matrixWorld.getMaxScaleOnAxis()
      if (distance>80 || r<.01*distance || r>Math.min(12,.72*distance)) return
      center.project(camera)
      if (Math.abs(center.x)>1 || Math.abs(center.y)>1 || Math.abs(center.z)>1) return
      const cost = center.x**2+center.y**2+.005*distance
      if (cost<score) { best=obj; score=cost }
    })
    return best
  }

  // The edit is visible immediately. Never scale or retime game objects.
  function build(group:THREE.Object3D) {
    if (!group || group === root || group === line || group === light) return
    if (group.userData.summerPart==='game') {
      const target = subject(group)
      if (!target) return
      group = target
    }
    bounds.delete(group)
    invalidate()
    waiting.set(group.userData.summerLevelId ?? group.uuid, group)
    visitGap = Math.min(.16, 3/waiting.size)
  }

  function attached(node:THREE.Object3D) {
    for (let parent:THREE.Object3D | null=node; parent; parent=parent.parent) {
      if (!parent.visible) return false
      if (parent === scene) return true
    }
    return false
  }

  // architect.rs visits the closest remaining job first, at most 160 ms
  // apart. Only the light waits. The new meshes already belong to the scene.
  function visit() {
    const from = current ? site : root.position
    let nearest = Infinity, key = ''
    for (const [id, group] of waiting) {
      if (!attached(group)) {
        waiting.delete(id)
        continue
      }
      const distance = group.getWorldPosition(cursor).distanceToSquared(from)
      if (!Number.isFinite(distance)) {
        waiting.delete(id)
        continue
      }
      if (distance < nearest) {
        nearest = distance
        key = id
      }
      if (waiting.size > 240) break
    }
    const group = waiting.get(key)
    if (!group) return
    waiting.delete(key)
    group.updateWorldMatrix(true,true)
    const box = new THREE.Box3().setFromObject(group)
    if (box.isEmpty() || !Number.isFinite(box.getSize(cursor).lengthSq())) return
    current = group
    original.copy(group.matrixWorld)
    lookUntil = 0
    focus(box.getCenter(cursor),box.getSize(new THREE.Vector3()))
    // A batch can include hundreds of objects. Only the last receives the
    // full contour pass. Intermediate lights take a single near-side point.
    paths = waiting.size ? [] : traceSurface(group,box,camera.position)
    for (const path of paths) marks.push(path.target)
    if (!marks.length) {
      const ray = new THREE.Ray(camera.position,new THREE.Vector3().subVectors(site,camera.position).normalize())
      const nearest = ray.intersectBox(box,new THREE.Vector3())
      marks.push(nearest ?? site.clone())
    }
    lastSurvey = flightTime
    // The place is visible right away. Keep the final glint long enough for
    // the first approach, instead of letting the lights expire in transit.
    until = Math.max(1.45,.15*marks.length+.66)+clamp(root.position.distanceTo(anchor)*.035,0,.82)
    if (firstPass) until += .86
    if (waiting.size) {
      anchor.copy(site)
      anchor.y += half.y + 1.7
    }
    if (waiting.size) fire()
    else nextShot = firstPass ? .64 : Math.min(.34,root.position.distanceTo(anchor)*.04)
  }

  // Keep glints on the same planks of a turning boat. The flight itself
  // follows translation only, so a spinning object cannot fling her away.
  const oldCenter = new THREE.Vector3()
  function followWork(group:THREE.Object3D) {
    group.updateWorldMatrix(true,false)
    if (group.matrixWorld.equals(original)) return
    if (Math.abs(original.determinant())<1e-9 || !Number.isFinite(group.matrixWorld.determinant())) return
    movement.copy(original).invert().premultiply(group.matrixWorld)
    original.copy(group.matrixWorld)
    oldCenter.copy(site)
    site.applyMatrix4(movement)
    shift.subVectors(site,oldCenter)
    anchor.add(shift)
    middle.add(shift)
    for (const path of paths) for (const point of path.lines) point.applyMatrix4(movement)
    for (const mark of marks) mark.applyMatrix4(movement)
    for (const shot of shots) if (shot.sent >= lastSurvey) shot.goal.applyMatrix4(movement)
  }

  const previous = new THREE.Vector3()
  const tip = new THREE.Vector3()
  function surface(out:THREE.Vector3, v:THREE.Vector3) {
    // Resolve coplanar depth only. Hidden faces remain behind the wall.
    return out.copy(v).addScaledVector(delta.subVectors(camera.position,v).normalize(),.018)
  }
  function survey() {
    const progress = age/Math.max(.1,until-.28)
    for (let i=0; i<paths.length; i++) {
      const path = paths[i]
      const u = (progress-.58*i/paths.length)/.38
      if (u<0 || u>=1) continue
      const draw = smoothstep(u,0,.45)
      const erase = smoothstep(u,.55,1)
      const shine = Math.sin(Math.PI*u)
      for (let j=0; j<path.lines.length; j+=2) {
        const a = path.lines[j], b = path.lines[j+1]
        surface(previous,a)
        surface(tip,b)
        cursor.lerpVectors(previous,tip,draw)
        connect(previous.lerp(tip,erase),cursor)
        if (j%4===0) dot(cursor,.52,shine)
      }
      dot(surface(cursor,path.target),1.1,shine)
    }
    if (age>=nextShot && !waiting.size && age+.32<until) fire()
  }

  // Keep a short, tapered history in world space so the wake bends around
  // obstacles with her instead of pointing in a straight line through them.
  function wake(busy:boolean) {
    if (busy && (head<0 || flightTime-trail[head].time>.018)) {
      head = (head+1)%trail.length
      trail[head].at.copy(root.position)
      trail[head].time = flightTime
    }
    if (head<0) return
    let last: THREE.Vector3 | undefined
    for (let i=0; i<trail.length; i++) {
      const sample = trail[(head+trail.length-i)%trail.length]
      const fade = 1-(flightTime-sample.time)/.42
      if (fade<=0) break
      if (last && last.distanceToSquared(sample.at)>.001) {
        if (fade>.5) connect(sample.at,last)
        dot(sample.at,.24+.58*fade,fade*fade*.85)
      }
      last = sample.at
    }
  }

  function fire() {
    const goal = marks[index%marks.length] ?? site
    if (shots.length >= 16) shots.shift()
    shots.push({goal:goal.clone(), sent:flightTime})
    index++
    nextShot = age + (index<marks.length ? .16 : .36)
  }

  // architect.wesl BEAM and BLOOM. A 350 ms curved streak, then a ring of sparks.
  function streaks() {
    while (shots.length && flightTime-shots[0].sent>1.25) shots.shift()
    for (const {goal,sent} of shots) {
      const elapsed = flightTime-sent
      const head = Math.min(1,elapsed/.35)
      const tail = clamp((elapsed-.35*.55)/(.35*1.2),0,1)
      if (tail<1) {
        const arc = clamp(root.position.distanceTo(goal)*.28,.25,9)
        for (let i=0; i<=18; i++) {
          const u = tail+(head-tail)*i/18
          cursor.lerpVectors(root.position,goal,u)
          cursor.y += 2*arc*u*(1-u)
          if (i) connect(previous,cursor)
          previous.copy(cursor)
          dot(cursor,(.22+.61*(i/18)**5)*(1-tail),.7)
        }
      }
      const k=(elapsed-.28)/.9
      if (k<=0 || k>=1) continue
      dot(goal,2.8*(1-k),1-smoothstep(k,.18,.8))
      for (let i=0; i<12; i++) {
        const r = (.2+.75*k)*(.6+.18*Math.sin(i*13))
        cursor.copy(goal)
        cursor.x += r*Math.sin(2.4*i)
        cursor.z += r*Math.cos(2.4*i)
        cursor.y += r*(.55+Math.sin(3.8*i))-k*k*.35
        dot(cursor,.45,1-k)
      }
    }
  }

  const turn = (a:number) => Math.atan2(Math.sin(a),Math.cos(a))
  // A direct tap gives a little hop and smile. Empty clicks never move her.
  let tapped = -10
  window.addEventListener('summer:walk',e=>{
    const input = (e as CustomEvent).detail
    if (input?.code!=='MouseLeft' || !input.down || !placed || !root.visible || working ||
        document.querySelector('#app[data-hand], #app[data-direction]')) return
    camera.getWorldDirection(direction)
    travel.subVectors(root.position,camera.position)
    const d = direction.dot(travel)
    if (d>0 && d<14 && travel.lengthSq()-d*d<.31**2) tapped = lastSmile = flightTime
  },{signal:events.signal})

  function update(t:number, dt:number, playing:boolean) {
    // A custom scene has no standing companion. Wait for actual work
    // before spawning, using the camera at that moment rather than at boot.
    if (playing && !presence) {
      waiting.clear()
      return
    }
    if (!placed) spawn()
    dt = clamp(dt,0,.05)
    age += dt
    flightTime += dt
    if (playing) {
      // A test may start in the middle of an edit. Its camera and spawn
      // must not tug Summer out of place or replay stale lights on return.
      waiting.clear()
      presence = Math.max(0,presence-5*dt)
      root.scale.setScalar(.225*presence)
      root.visible = presence>0
      line.visible = light.visible = false
      if (working) perch.copy(root.position)
      current = undefined
      working = lead = false
      until = work.value = 0
      settle = -10
      shots.length = 0
      velocity.setScalar(0)
      for (const sample of trail) sample.time = -Infinity
      return
    }
    if (current && !attached(current)) {
      current = undefined
      until = 0
      marks.length = 0
      paths.length = 0
      shots.length = 0
      work.value = 0
      for (const sample of trail) sample.time = -Infinity
      settle = -10
      working = lead = false
      perch.copy(root.position)
    }
    for (let jobs=0; jobs<4 && waiting.size && flightTime>=nextVisit; jobs++) {
      visit()
      nextVisit = Math.max(nextVisit, flightTime-dt) + visitGap
    }
    const busy = age < until
    if (busy && current) followWork(current)
    const talking = !!hints.call && !!hints.speaking
    const listening = !!hints.call && !hints.micMuted
    interest = damp(interest,talking || listening ? 1 : 0,4,dt)
    camera.getWorldDirection(direction)
    travel.subVectors(root.position,camera.position)
    const far = travel.length()
    const contact = !busy && far<14 && direction.dot(travel)>.974*far
    if (contact && !looked && flightTime-lastSmile>3) lastSmile = flightTime
    looked = contact
    attention = damp(attention,contact ? 1 : 0,7,dt)
    smile.value = 1-smoothstep(flightTime-lastSmile,.08,1.16)
    voice.value = damp(voice.value,talking ?
      (.3+.5*Math.abs(Math.sin(t*9.1)*Math.sin(t*2.7+1)))*(.6+.4*Math.abs(Math.sin(t*.9))) : 0,15,dt)
    work.value = damp(work.value,busy ? 1:0,6,dt)
    if (working && !busy) {
      // Pull back from the finished object and give the creator a small nod.
      settle = flightTime
      arrival.copy(root.position)
      perch.copy(anchor).addScaledVector(across,anchor.dot(across)>site.dot(across) ? .78:-.78)
      perch.y = clamp(perch.y,land(perch)+1.21,land(perch)+2.76)
      nextRoam = flightTime+2.2
      current = undefined
      lead = false
    }
    working = busy
    presence = Math.min(1,presence+dt*4)
    root.visible = true
    const done = flightTime-settle
    const nod = done < .64 ? Math.sin(done*Math.PI/.32)*Math.exp(-3*done) : 0
    const tapAge = flightTime-tapped
    const hop = !busy && tapAge<.52 ? Math.sin(tapAge*Math.PI/.52) : 0
    gather()
    let stiffness = busy ? (firstPass ? 3.65 : 5.8) : idle(t,listening || talking)
    cursor.copy(anchor)
    if (lead) {
      leadAge += dt
      if (root.position.distanceTo(middle)<.72 || leadAge>(firstPass ? .78 : .34)) lead=false
      else {
        cursor.copy(middle)
        stiffness = firstPass ? 4.2 : 7
      }
    }
    if (busy && !lead && !waiting.size) {
      // Circle wide builds. For a single prop, sweep along its near face.
      const radius = Math.max(half.x,half.z)
      if (radius > 7) {
        cursor.set(site.x+Math.cos(age*1.5)*radius*.5, 0, site.z+Math.sin(age*1.5)*radius*.5)
        cursor.y = Math.max(land(cursor)+3.2+radius*.07,site.y+half.y+.78)
      } else {
        cursor.addScaledVector(across,Math.min(1,radius*.35)*Math.sin(age*1.5))
        cursor.y += .18*Math.sin(age*2.6)
      }
    }
    cursor.y += .055*Math.sin(t*1.45)+.02*Math.sin(t*2.7)+.28*nod+.42*hop
    before.copy(root.position)
    route(cursor)
    velocity.multiplyScalar(1-2*stiffness*dt)
      .addScaledVector(delta.subVectors(cursor,root.position),stiffness*stiffness*dt)
    root.position.addScaledVector(velocity,dt)
    root.position.y = Math.max(root.position.y,land(root.position)+.78)
    // Give way if the player walks through her anchor or crosses her flight.
    delta.subVectors(root.position,camera.position)
    if (Math.abs(delta.y)<.7) {
      const gap = delta.setY(0).length()
      if (gap<.66) {
        if (gap<.001) delta.set(1,0,0)
        delta.normalize()
        root.position.addScaledVector(delta,.66-gap)
        velocity.addScaledVector(delta,-Math.min(0,velocity.dot(delta)))
      }
    }
    guardStep()
    const speed = velocity.length()
    delta.subVectors(busy ? site:flightTime<lookUntil ? lookAt:camera.position,root.position)
    if (contact || busy || talking || listening || far>8 || speed>1.5) {
      glance = 0
    } else if (flightTime>nextGlance) {
      glance = Math.sin(t*1.9)>0 ? .88 : -.91
      glanceUntil = flightTime+1.6+.4*Math.sin(t)
      nextGlance = flightTime+7+2*Math.sin(.6*t)
    }
    const angle = Math.atan2(delta.x,delta.z)+glance*(1-smoothstep(flightTime-glanceUntil,-.4,0))
    const face = angle+turn(Math.atan2(velocity.x,velocity.z)-angle)*smoothstep(speed,3,5)
    const turned = turn(face-yaw)*(1-Math.exp(-7*dt))
    yaw += turned
    const gaze = clamp(-Math.atan2(delta.y,Math.hypot(delta.x,delta.z)),-.65,.68)
    pitch = damp(pitch,gaze*(1-smoothstep(speed,1,7))+.34*smoothstep(speed,1,12)
      +.03*Math.sin(t*1.1)+.38*nod+.06*voice.value,9,dt)
    roll = damp(roll,.045*Math.sin(t*.9)+.14*interest*Math.sin(.74*t+1)
      -clamp(turned/Math.max(dt,.001)*.05,-.3,.3),5,dt)
    pearl.rotation.set(pitch,yaw,roll,'YXZ')
    // The pupils turn toward the speaker or the work even before the body
    // finishes its turn. The glow is the only billboard in the scene.
    local.copy(delta).normalize().applyQuaternion(inverse.copy(pearl.quaternion).invert())
    eyes.value.x = damp(eyes.value.x,clamp(local.x*1.7,-1,1),11,dt)
    eyes.value.y = damp(eyes.value.y,clamp(local.y*1.7,-1,1),11,dt)
    halo.quaternion.copy(camera.quaternion)
    const stretch = .1*hop*Math.cos(tapAge*Math.PI*4)
    root.scale.set(1-stretch*.5,1+stretch,1-stretch*.5)
      .multiplyScalar(.262*.86*presence*(1+.012*Math.sin(2.3*t)))
    halo.scale.setScalar(3.25+.8*hop+.15*Math.sin(t*1.69)+.26*voice.value+.64*Math.max(nod,0))
    clock.value = t
    const blink = Math.min(Math.abs(t%7.6-2.4),Math.abs(t%7.6-6.65))
    open.value = smoothstep(blink,.018,.1)

    count = ends = 0
    if (busy) survey()
    wake(busy)
    streaks()
    spin += dt*(1+2.5*work.value)
    if (done<.62) {
      const u = done/.62
      for (let i=0;i<16;i++) {
        const a = i*Math.PI/8
        const r = .24+.68*u
        cursor.copy(arrival)
        cursor.x += Math.cos(a)*r
        cursor.y += (.28+.24*Math.sin(a*3))*u-.46*u*u
        cursor.z += Math.sin(a)*r
        dot(cursor,.48*(1-u),presence*(1-u))
      }
    }
    // Normal voice and keyboard activity never display construction sparks.
    for (let i=0;i<Math.floor(28*work.value);i++) {
      const a = i*2.4+spin*(.4+.2*Math.cos(i*5))*(i%2 ? 1:-1)
      const reach = (.48+.16*Math.cos(i*7))*(1+.5*work.value)
      cursor.set(Math.cos(a)*reach,.35*Math.sin(i*2.8)+.1*Math.sin(t*.8+i),Math.sin(a)*reach)
      cursor.addScaledVector(velocity,-Math.min(.03+.16*(i/28),1.6/Math.max(.1,speed)))
      cursor.add(root.position)
      dot(cursor,.17+.29*work.value,presence*(.55+.42*Math.sin(i*9+t*2.4)))
    }
    line.visible = ends>0
    line.material.opacity = presence*(.67+.12*Math.sin(t*5))
    line.geometry.setDrawRange(0,ends)
    if (ends) segments.needsUpdate = true
    light.visible = count>0
    dots.setDrawRange(0,count)
    if (count) coords.needsUpdate = power.needsUpdate = opacity.needsUpdate = true
  }

  function dispose() {
    events.abort()
    scene.removeEventListener('childadded',invalidate)
    scene.removeEventListener('childremoved',invalidate)
    line.removeFromParent()
    line.geometry.dispose()
    line.material.dispose()
    light.removeFromParent()
    dots.dispose()
    light.material.dispose()
    root.removeFromParent()
    pearl.geometry.dispose()
    pearl.material.dispose()
    halo.geometry.dispose()
    halo.material.dispose()
  }
  return {
    update, begin, finish, build, flyTo, building: () => waiting.size > 0 || age < until, dispose,
    snapshot: () => ({
      placed, welcomed, riding, yaw, pitch, roll, pos:root.position.clone(),
      home:(working ? anchor : perch).clone(),
    }),
    restore(state:{placed:boolean,welcomed:boolean,riding?:boolean,yaw:number,pitch:number,roll:number,
      pos:THREE.Vector3,home:THREE.Vector3}) {
      placed = state.placed
      welcomed = state.welcomed
      riding = state.riding ?? false
      yaw = state.yaw
      pitch = state.pitch
      roll = state.roll
      root.position.copy(state.pos)
      perch.copy(state.home)
    },
  }
}
