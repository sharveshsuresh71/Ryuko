import * as THREE from 'three'
import { updateBuilding, buildingBody, buildingFloor, createBuilding, refinish } from './buildings'
import { warmMaterials, type Finishes } from './materials'
import type { createSummer } from './summer'

import { createProp, propBlocks, propRadius, type Piece } from './props'
import { modelBlocks } from './models'

type Site = [number,number,number]
type Focus = { part:string, id?:string, point:[number,number,number] }

interface Building {
  id: string
  kind: string
  pieces?: Piece[]
  anchor?: string
  color?: string
  style?: string
  finishes?: Finishes
  x: number
  z: number
  yaw?: number
}

// The ray uses horizontal metres. Below water, hit the bed or the
// underside of the surface instead of immediately hitting the eye itself.
export function terrainAimDistance(p:THREE.Vector3, dir:THREE.Vector3,
  ground:(x:number,z:number)=>number, waterLevel:number) {
  const submerged = p.y < waterLevel
  function hit(d:number) {
    const y = p.y+d*dir.y
    return (submerged ? y >= waterLevel : y <= waterLevel)
      || y <= ground(p.x+d*dir.x,p.z+d*dir.z)
  }
  for (let d=.125; d<=44; d+=.25) {
    if (!hit(d)) continue
    let lo = Math.max(0,d-.25), hi = d
    for (let j=0;j<7;j++) {
      const mid = (lo+hi)*.5
      if (hit(mid)) hi = mid
      else lo = mid
    }
    return hi
  }
  return 11
}

export function construction(scene: THREE.Scene, camera: THREE.PerspectiveCamera,
  ground: (x: number, z: number) => number, summer: ReturnType<typeof createSummer>, waterLevel = -.75,
  clearSite?: (x:number,z:number,sin:number,cos:number,small?:boolean) => boolean) {
  const stopWarmup = warmMaterials()
  const placed = new Map<string,{ key:string, structure:string, group:THREE.Group }>()
  const eye = new THREE.Vector3()
  const plannedEye = new THREE.Vector3()
  const plannedFacing = new THREE.Vector3()
  let aspect = 0, fov = 0
  const facing = new THREE.Vector3()
  const dir = new THREE.Vector3()
  const ray = new THREE.Raycaster()
  // Raycaster.set only sets the ray. Sprite hits also need the viewing camera.
  ray.camera = camera
  const hits: THREE.Intersection[] = []
  let lastCheck = -Infinity, held = false, dirty = true
  let target: {x:number,z:number,yaw:number,source:'view',focus?:Focus,sites:Site[],land?:Site,water?:Site,waterSites?:Site[],bridge:Site|null} | undefined
  const invalidate = () => { dirty = true }
  window.addEventListener('summer:terrain-ready', invalidate)
  scene.addEventListener('childadded', invalidate)
  scene.addEventListener('childremoved', invalidate)

  // World Builder picks the top-level thing under the crosshair, up to 80 m.
  // Only tagged roots participate. No raycasts against foliage, water or VFX.
  function focus(): Focus | undefined {
    ray.set(eye,facing)
    ray.near = camera.near
    ray.far = 80
    let picked: Focus | undefined
    for (const root of scene.children) {
      const part = root.userData.summerPart
      if (!root.visible || typeof part !== 'string' || !/^[a-zA-Z0-9_-]{1,40}$/.test(part)) continue
      root.updateWorldMatrix(false,true)
      hits.length = 0
      ray.intersectObject(root,true,hits)
      for (const hit of hits) {
        let node: THREE.Object3D | null = hit.object
        while (node && node !== root && node.visible) node = node.parent
        if (!node || node !== root) continue
        const {x,y,z} = hit.point
        ray.far = hit.distance
        const id = root.userData.summerLevelId
        picked = {part, point:[x,y,z]}
        if (typeof id === 'string' && placed.get(id)?.group === root && /^[a-zA-Z0-9_-]{1,80}$/.test(id)) picked.id = id
        break
      }
    }
    if (!picked) return
    // Don't target a prop hidden on the far side of a hill.
    for (let d=.5; d<ray.far-.2; d+=.5) {
      if (eye.y+d*facing.y < ground(eye.x+d*facing.x, eye.z+d*facing.z)) return
    }
    return picked
  }

  // Same local axes and actual footprint as the building meshes. Coarse
  // samples narrow the search. Only a committed site needs the dense pass.
  function footing(x:number,z:number,a:number,b:number,dense = false) {
    let lo = Infinity, hi = -Infinity
    const n = dense ? 12 : 2
    for (let i=-n;i<=n;i++) {
      const side = 2.76*i/n
      for (let j=-n;j<=n;j++) {
        const d = 2.15*j/n
        const h = ground(x+b*side+a*d,z-a*side+b*d)
        lo = Math.min(lo,h)
        hi = Math.max(hi,h)
      }
    }
    const entry = ground(x+3.14*a,z+3.14*b)
    // Embed the plinth, not the floor. The doorway stays level and the
    // three treads meet the ground even if the back is on a steeper bank.
    const base = Math.max(entry,hi-.20)
    return {lo,hi,entry,base}
  }

  // Match action::spot, the editor hand tool and place.mjs.
  function clearance(group:THREE.Group):number {
    return group.userData.radius ?? (group.name==='bridge' ? 5.55 : 4.05)
  }

  function landSites(x:number,z:number,yaw:number) {
    const candidates: {spot:Site, score:number}[] = []
    const wanted = THREE.MathUtils.clamp(Math.hypot(eye.x-x,eye.z-z),5.5,44)
    const view = Math.atan(Math.tan(camera.fov*Math.PI/360)*camera.aspect)
    const ranges = [wanted,5.25,5.6,6,6.5,7,8,9,10,12,14,16,18,21,25,31,37,44]
    // Never offer a lot behind the player. The previously hardcoded 6 m
    // minimum skipped the entire visible bank at the initial camera.
    for (let i=-7;i<=7;i++) {
      const angle = i*view/8
      const turn = yaw+angle
      const a = Math.sin(turn), b = Math.cos(turn)
      for (const r of ranges) {
        const u = eye.x-r*a, v = eye.z-r*b
        if (u*u+v*v>100**2 || ground(u,v)<waterLevel+.16) continue
        let occupied = false
        for (const {group} of placed.values()) {
          const radius = clearance(group)+4.05
          const dx = group.position.x-eye.x, dz = group.position.z-eye.z
          if ((u-group.position.x)**2+(v-group.position.z)**2 < radius**2 ||
              (-dx*a-dz*b>0 && -dx*a-dz*b<r && Math.abs(dx*b-dz*a)<Math.min(2.7,clearance(group)) && group.name!=='bridge')) {
            occupied = true
            break
          }
        }
        if (occupied || (clearSite && !clearSite(u,v,a,b))) continue
        const {lo,hi,entry,base} = footing(u,v,a,b)
        if (Math.min(lo,entry)<waterLevel+.15 || base-lo>2.5 || base-entry>.32) continue
        // Leave room for a person at the foot of the steps. Downhill
        // approaches are fine if the last step is still walkable.
        if (Math.abs(ground(u+3.46*a,v+3.46*b)-entry)>.32) continue
        const edge = Math.abs(angle) + Math.atan2(3,r-2.15) - view
        let score = Math.hypot(u-x,v-z) + .9*(hi-lo) + 28*Math.max(0,edge) + 6*Math.abs(angle)
        // Occlusion against the actual terrain. A site beyond the water
        // is valid, but prefer the player's accessible shore.
        const visibleY = base+1.6
        for (let d=3.5;d<r;d++) {
          const h = ground(u+d*a,v+d*b)
          if (h < waterLevel) score += 1.15
          if (h > visibleY+(eye.y-visibleY)*d/r) { occupied = true; break }
        }
        if (!occupied) candidates.push({spot:[u,v,turn],score})
      }
    }
    const sites: Site[] = []
    for (const {spot} of candidates.sort((a,b)=>a.score-b.score)) {
      if (sites.some(([u,v]) => (u-spot[0])**2+(v-spot[1])**2<8.1**2)) continue
      const [u,v,turn] = spot
      const {lo,entry,base} = footing(u,v,Math.sin(turn),Math.cos(turn),true)
      if (lo < waterLevel+.12 || base-entry>.35 || base-lo>2.55) continue
      sites.push(spot)
      if (sites.length === 5) break
    }
    return sites
  }

  // Smaller props and boats do not need space for a cottage. Consider
  // the exact reticle hit first, then search outwards in the same view.
  function propSites(x:number,z:number,yaw:number) {
    let land:Site|undefined, dryScore = Infinity
    const water: {spot:Site,score:number}[] = []
    const boat = scene.children.find(obj=>obj.visible && obj.userData.summerPart==='boat')
    const view = Math.atan(Math.tan(camera.fov*Math.PI/360)*camera.aspect)
    const wanted = Math.hypot(eye.x-x,eye.z-z)
    // The initial reticle grazes the far shoreline. When the hit is wet or
    // too steep for a prop, favor reachable ground before the crossing.
    const preferNearBank = ground(x,z)<waterLevel+.48 && ground(eye.x,eye.z)>=waterLevel
    const ranges = [wanted,1.5,2.5,4,5.5,7,8.5,10,12,14,16,18,21,24,27,31,36,42]
    for (let i=-6;i<=6;i++) {
      const angle = i*view/7, turn = yaw+angle
      const a = Math.sin(turn), b = Math.cos(turn)
      for (const r of ranges) {
        if (r<1.1) continue
        const u = eye.x-a*r, v = eye.z-b*r
        if (u*u+v*v>100**2) continue
        const h = ground(u,v), wet = h<waterLevel
        let score = Math.hypot(u-x,v-z) + 3*Math.abs(angle)
        if (!wet && score>=dryScore) continue
        const spread = wet ? .95 : .6
        if (wet && boat && (u-boat.position.x)**2+(v-boat.position.z)**2<(1.9+spread)**2) continue
        const left = ground(u-spread,v), right = ground(u+spread,v)
        const back = ground(u,v-spread), front = ground(u,v+spread)
        const hi = Math.max(left,right,back,front,h), lo = Math.min(left,right,back,front,h)
        if (wet ? hi>waterLevel-.14 : lo<waterLevel+.1 || hi-lo>.48) continue
        if (clearSite && !clearSite(u,v,a,b,true)) continue
        let blocked = false
        for (const {group} of placed.values()) {
          const dx = u-group.position.x, dz = v-group.position.z
          if (dx*dx+dz*dz<(clearance(group)+spread)**2) { blocked=true; break }
        }
        if (blocked) continue
        if (wet) water.push({spot:[u,v,turn],score})
        else {
          if (preferNearBank && score>.001) {
            score += Math.max(0,r-9)*.85
            for (let d=1;d<r && score<dryScore;d+=2) {
              if (ground(u+d*a,v+d*b)<waterLevel) score += 2.3
            }
          }
          if (score<dryScore) { land = [u,v,turn]; dryScore = score }
        }
      }
    }
    // Keep alternatives for a large boat or multiple props in one edit.
    // Only the first location is exposed as the primary view target.
    const sites:Site[] = []
    for (const {spot} of water.sort((a,b)=>a.score-b.score)) {
      if (sites.some(([x,z])=>(x-spot[0])**2+(z-spot[1])**2<3.5**2)) continue
      sites.push(spot)
      if (sites.length===5) break
    }
    return {land,water:sites[0],waterSites:sites.slice(1)}
  }

  // A water hit is suitable for a boat. A bridge needs a walkable
  // approach, clearance for its whole span and posts down to the bed.
  function span(x:number,z:number,yaw:number): Site|null {
    const half = Math.atan(Math.tan(camera.fov*Math.PI/360)*camera.aspect)
    const boat = scene.children.find(obj=>obj.userData.summerPart==='boat')
    let best:Site|null = null, lowest = Infinity
    for (let i=-8;i<=8;i++) {
      const offset = i*half/9
      const a = Math.sin(yaw+offset), b = Math.cos(yaw+offset)
      const wanted = Math.hypot(x-eye.x,z-eye.z)
      for (let r=6;r<=44;r+=1) {
        const u=eye.x-r*a, v=eye.z-r*b
        if (u*u+v*v>10000 || ground(u,v)>waterLevel-.08) continue
        const cost = Math.abs(wanted-r)+Math.abs(offset)*14
        if (cost>=lowest) continue
        for (const angle of [0,.45,-.45,.9,-.9,1.35,-1.35]) {
          const turn = yaw+offset+angle
          const m = Math.sin(turn), n = Math.cos(turn)
          const near = ground(u+5*m,v+5*n), far = ground(u-5*m,v-5*n)
          const lip = Math.max(near,far,waterLevel+.17)
          const front = Math.abs(lip-near)<.28 && near>waterLevel && Math.abs(lip-ground(u+5.6*m,v+5.6*n))<.32
          const back = Math.abs(lip-far)<.28 && far>waterLevel && Math.abs(lip-ground(u-5.6*m,v-5.6*n))<.32
          if (!front && !back) continue
          const score=cost+Math.abs(angle)*2+(front&&back?0:15)+(front?0:5)
          if (score>=lowest) continue
          if (boat) {
            const dx=boat.position.x-u,dz=boat.position.z-v
            if (Math.abs(dx*n-dz*m)<3.5 && Math.abs(dx*m+dz*n)<7.4) continue
          }
          let blocked=false
          for (const {group} of placed.values()) {
            const radius=clearance(group)+5.55
            if ((u-group.position.x)**2+(v-group.position.z)**2<radius**2) {blocked=true;break}
          }
          for (let d=-5; !blocked && d<=5; d+=1) {
            const px=u+d*m,pz=v+d*n
            if (ground(px,pz)>lip+.05 || (clearSite && !clearSite(px,pz,m,n,true))) blocked=true
          }
          if (blocked) continue
          lowest=score
          best=[u,v,Math.atan2(m,n)]
        }
      }
    }
    return best
  }

  function publish() {
    if (!target) return
    window.dispatchEvent(new CustomEvent('summer:target',{detail:target.focus?.part}))
    import.meta.hot?.send('summer:aim', {...target,eye:eye.toArray(),direction:facing.toArray()})
  }

  // Aim at the center of the view. Flush the latest camera on Tab or Stop.
  function look(t:number, playing:boolean, captured = playing) {
    const released = held && !captured
    held = captured
    if (!import.meta.hot) return
    const p = camera.position
    camera.getWorldDirection(dir)
    if (!dirty && !released && target) {
      const interval = document.querySelector("#app[data-hand]") ? .065 : .25
      if (playing && t-lastCheck < interval) return
      const sameView = aspect===camera.aspect && fov===camera.fov &&
        Math.abs(plannedEye.y-p.y)<.05 && (plannedEye.x-p.x)**2+(plannedEye.z-p.z)**2<1e-5 &&
        plannedFacing.distanceToSquared(dir)<1e-6
      if (sameView) {
        // A boat can drift out of the crosshair while the camera is still.
        // Recheck the ray without searching the whole valley for lots again.
        if (t-lastCheck < interval) return
        lastCheck = t
        eye.copy(p)
        facing.copy(dir)
        const before = target.focus, now = focus()
        if (before?.part===now?.part && before?.id===now?.id &&
            (!before || !now || before.point.every((n,i)=>Math.abs(n-now.point[i])<.15))) return
        target.focus = now
        return publish()
      }
    }
    dirty = false
    lastCheck = t
    const horizontal = Math.hypot(dir.x,dir.z)
    if (horizontal < .001) return
    eye.copy(p)
    facing.copy(dir)
    plannedEye.copy(p)
    plannedFacing.copy(dir)
    aspect = camera.aspect
    fov = camera.fov
    dir.divideScalar(horizontal)
    const distance = terrainAimDistance(p,dir,ground,waterLevel)
    const x = p.x+distance*dir.x, z = p.z+distance*dir.z
    const yaw = Math.atan2(eye.x-x, eye.z-z)
    target = {x,z,yaw,source:'view',focus:focus(),sites:landSites(x,z,yaw),...propSites(x,z,yaw),bridge:span(x,z,yaw)}
    publish()
  }
  function remove(group: THREE.Group) {
    group.removeFromParent()
    group.traverse(node=>{
      if (!(node instanceof THREE.Mesh)) return
      node.geometry.dispose()
      for (const m of [node.material].flat()) m.dispose()
    })
  }

  function foundation(kind:string,x:number,z:number,yaw:number) {
    if (kind!=='bridge' && kind!=='house' && kind!=='tower') {
      const y = kind==='water' || kind==='boat' ? waterLevel : ground(x,z)
      return {y,depth:0,drop:0}
    }
    const a = Math.sin(yaw), b = Math.cos(yaw)
    const {lo,hi,base,entry} = footing(x,z,a,b,true)
    let y = base, low = lo
    if (kind === 'bridge') {
      const banks = [-5,5].map(d=>ground(x+d*a,z+d*b))
      y = Math.max(waterLevel+.06,...banks.map(h=>h-.11))
      low = Math.min(...banks)
      for (const side of [-1.48,1.48]) for (const d of [-5.39,-4.61,4.61,5.39]) {
        low = Math.min(low,ground(x+side*b+d*a,z-side*a+d*b))
      }
    } else if (kind === 'tower') {
      y = Math.max(ground(x,z),hi-.5)
    }
    return {y,depth:y-low,drop:base-entry}
  }

  function sync(builds: Building[] = [], animate = true) {
    if (!Array.isArray(builds)) return
    // An editor can save valid JSON halfway through an edit. Validate the
    // complete batch before replacing anything the player is standing on.
    const seen = new Set<string>()
    for (const item of builds) {
      const valid = item?.kind==='prop' ? Array.isArray(item.pieces) && item.pieces.length &&
        item.pieces.every(piece => Array.isArray(piece) && ['box','ball','cylinder','cone'].includes(piece[0]) &&
          piece.length>=8 && piece.slice(1,7).every(Number.isFinite) && Math.min(piece[4],piece[5],piece[6])>0 &&
          typeof piece[7]==='string' && Number.isFinite(piece[8] ?? 0))
        : ['house','tower','bridge'].includes(item?.kind)
      if (!valid || !item.id || seen.has(item.id) || ![item.x,item.z,item.yaw ?? 0].every(Number.isFinite))
        throw new Error('Incomplete build in level. Kept the current world.')
      seen.add(item.id)
    }
    const pending = new Set(placed.keys())
    for (const item of builds) {
      pending.delete(item.id)
      const key = JSON.stringify(item)
      const prev = placed.get(item.id)
      if (prev?.key === key) continue
      const structure = JSON.stringify([item.kind,item.x,item.z,item.yaw,item.color,item.pieces,item.anchor])
      if (prev?.structure === structure) {
        refinish(prev.group,item.style,item.finishes)
        Object.assign(prev.group.userData,{style:item.style,finishes:item.finishes})
        if (animate) summer.build(prev.group)
        prev.key = key
        continue
      }
      const {x,z} = item
      const yaw = item.yaw ?? 0
      const custom = item.kind === 'prop' ? item.pieces : undefined
      const {y,depth,drop} = foundation(custom && item.anchor==='water' ? 'water' : item.kind,x,z,yaw)
      const group = custom ? createProp(custom) : createBuilding(item.kind,item.color,item.style,item.finishes,depth,drop)
      group.userData.summerPart = item.kind
      group.userData.summerLevelId = item.id
      Object.assign(group.userData,{style:item.style,finishes:item.finishes,stepDrop:drop})
      if (custom) {
        group.userData.pieces = custom
        group.userData.radius = Math.max(.6,propRadius(custom)+.28)
      }
      group.position.set(x,y,z)
      group.rotation.y = yaw
      if (prev) remove(prev.group)
      scene.add(group)
      placed.set(item.id,{key,structure,group})
      if (animate) summer.build(group)
    }
    for (const id of pending) {
      remove(placed.get(id)!.group)
      placed.delete(id)
    }
  }
  return {
    sync, look, foundation, target: () => target,
    baseHeight: (kind:string,x:number,z:number,yaw=0) => foundation(kind,x,z,yaw).y,
    ids: () => [...placed.keys()],
    object: (id:string) => placed.get(id)?.group,
    floor(x:number,z:number,headY?:number) {
      let top: number | undefined
      for (const {group} of placed.values()) {
        const dx=x-group.position.x, dz=z-group.position.z
        if (dx*dx+dz*dz > 36) continue
        const a=Math.sin(group.rotation.y), b=Math.cos(group.rotation.y)
        const head = headY === undefined ? undefined : headY-group.position.y
        const h = buildingFloor(group.name,dx*b-dz*a,dx*a+dz*b,group.userData.stepDrop,head)
        if (h !== undefined) top = Math.max(top ?? -Infinity,group.position.y+h)
      }
      return top
    },
    update(dt:number) {
      for (const {group} of placed.values()) updateBuilding(group, camera.position, dt)
    },
    blocks(x:number,z:number,feetY?:number,eyeHeight?:number) {
      // Check GLB model collision first
      if (modelBlocks(x, z, feetY, eyeHeight)) return true
      for (const {group} of placed.values()) {
        const dx=x-group.position.x, dz=z-group.position.z
        if (dx*dx+dz*dz > (group.userData.radius ?? 6)**2) continue
        const a=Math.sin(group.rotation.y), b=Math.cos(group.rotation.y)
        const feet = feetY === undefined ? undefined : feetY-group.position.y
        if (group.userData.pieces) {
          if (propBlocks(group.userData.pieces,dx*b-dz*a,dx*a+dz*b,.28,feet,eyeHeight)) return true
        } else if (buildingBody(group.name,dx*b-dz*a,dx*a+dz*b,.28,group,feet,eyeHeight)) return true
      }
      return false
    },
    dispose() {
      stopWarmup()
      window.removeEventListener('summer:terrain-ready', invalidate)
      scene.removeEventListener('childadded', invalidate)
      scene.removeEventListener('childremoved', invalidate)
      for (const {group} of placed.values()) remove(group)
    },
  }
}
