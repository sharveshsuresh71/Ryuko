import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { surface } from './materials'

// Metres relative to the ground at the prop's origin. Every primitive is
// centred on its XYZ, so the base of a 1 m post at y = .5 touches the ground.
export type Piece = [
  shape:'box'|'ball'|'cylinder'|'cone', x:number, y:number, z:number,
  width:number, height:number, depth:number, finish:string, yawDegrees?:number, solid?:boolean,
]

type Finish = Parameters<typeof surface>[0]
const metres:Record<Finish,number> = {
  fieldstone:2, plaster:2, planks:2, rooftiles:2.6, brick:2, metal:1, concrete:2, paving:1.96,
}
const degrees = Math.PI / 180

function geometry([shape,x,y,z,w,h,d,finish,yaw=0]:Piece, tile:number) {
  // A narrow chamfer catches light even on the simplest blockout.
  const box = shape === 'box'
  const g = box
    ? new RoundedBoxGeometry(w,h,d,1,Math.min(.035,.08*Math.min(w,h,d)))
    : (shape === 'ball' ? new THREE.SphereGeometry(.5,20,12)
      : new THREE.CylinderGeometry(shape === 'cone' ? 0 : .5,.5,1,24)).scale(w,h,d).toNonIndexed()
  const { position, normal, uv } = g.attributes
  const paint = new THREE.Color(/^#[0-9a-f]{6}$/i.test(finish) ? finish : '#ffffff')
  const rgb = new Float32Array(position.count*3)
  // Keep wrapped grain continuous around the seam and map the end caps flat.
  const turns = Math.max(1,Math.round(Math.PI*(w+d)*.5/tile))
  for (let i=0;i<position.count;i++) {
    let u = uv.getX(i), v = uv.getY(i)
    if (box) {
      const axis = Math.floor(i*3/position.count) // two faces per axis
      const width = axis === 0 ? d : w, height = axis === 1 ? d : h
      u *= width/tile
      v *= height/tile
      if (finish === 'planks' && height > width) [u,v] = [v,-u]
    } else if (shape !== 'ball' && Math.abs(normal.getY(i)) > .9999) {
      u *= w/tile
      v *= d/tile
    } else {
      u *= turns
      v *= h/tile
    }
    uv.setXY(i,u + x*.317,v + z*.413)
    const shade = .88 + .12*(position.getY(i)/h + .5)
    rgb[3*i] = paint.r*shade
    rgb[3*i+1] = paint.g*shade
    rgb[3*i+2] = paint.b*shade
  }
  g.setAttribute('color',new THREE.BufferAttribute(rgb,3))
  g.clearGroups()
  return g.rotateY(yaw*degrees).translate(x,y,z)
}

export function createProp(pieces:Piece[]):THREE.Group {
  const group = new THREE.Group()
  group.name = 'prop'
  // Give Summer distinct beam targets from base to crown. Batch repeated
  // finishes within each step, including every painted colour in one draw.
  const ordered = pieces.slice().sort((a,b)=>a[2]-b[2])
  const stride = Math.max(1,Math.ceil(ordered.length/6))
  for (let i=0;i<ordered.length;i+=stride) {
    const step = new THREE.Group()
    step.name = 'Part ' + (group.children.length+1)
    const batches = new Map<Finish|'paint',THREE.BufferGeometry[]>()
    for (const piece of ordered.slice(i,i+stride)) {
      const finish = Object.hasOwn(metres,piece[7]) ? piece[7] as Finish : 'paint'
      const batch = batches.get(finish) ?? []
      batch.push(geometry(piece,finish === 'paint' ? 1 : metres[finish]))
      batches.set(finish,batch)
    }
    for (const [finish,batch] of batches) {
      const m = finish === 'paint' ? new THREE.MeshStandardMaterial({roughness:.7}) : surface(finish)
      m.vertexColors = true
      const mesh = new THREE.Mesh(batch.length === 1 ? batch[0] : mergeGeometries(batch),m)
      mesh.name = finish
      mesh.castShadow = mesh.receiveShadow = true
      step.add(mesh)
    }
    group.add(step)
  }
  shapes.delete(pieces)
  return group
}

function footprint(pieces:Piece[]) {
  let radius = 0
  const bodies = []
  for (const [shape,x,y,z,w,h,d,,yaw=0,solid] of pieces) {
    const bottom = y-h*.5
    radius = Math.max(radius,Math.hypot(x,z)+Math.hypot(w,d)*.5)
    if (solid === false) continue
    bodies.push({x,y,z,h,bottom,a:w*.5,b:d*.5,box:shape==='box',shape,
      sin:Math.sin(yaw*degrees),cos:Math.cos(yaw*degrees)})
  }
  return {radius,bodies}
}

// Level sync replaces the tuple array on changes. Cache its trigonometry
// once, not for every sample of the player's swept movement.
const shapes = new WeakMap<Piece[],ReturnType<typeof footprint>>()
function cached(pieces:Piece[]) {
  let result = shapes.get(pieces)
  if (!result) {
    result = footprint(pieces)
    shapes.set(pieces,result)
  }
  return result
}
export function propRadius(pieces:Piece[]) {
  return cached(pieces).radius
}

export function propBlocks(pieces:Piece[], x:number, z:number, radius:number,feet=0,eyeHeight=1.62):boolean {
  for (const body of cached(pieces).bodies) {
    // The controller resolves step height. Keep just a contact tolerance
    // here so a raised platform supports the player at its visible top.
    const top=feet+eyeHeight+.10, low=feet+.005
    if (body.bottom >= top || body.bottom+body.h <= low) continue
    let scale = 1
    if (body.shape==='cone') scale -= Math.max(0, low-body.bottom)/body.h
    if (body.shape==='ball') {
      const dy = Math.max(0,low-body.y,body.y-top)*2/body.h
      scale = Math.sqrt(Math.max(0,1-dy*dy))
    }
    const dx=x-body.x, dz=z-body.z, {sin,cos}=body
    const a=body.a*scale, b=body.b*scale
    const u=Math.abs(dx*cos-dz*sin), v=Math.abs(dx*sin+dz*cos)
    if (u>a+radius || v>b+radius) continue
    if (body.box) {
      if (u<=a && v<=b || Math.max(0,u-a)**2+Math.max(0,v-b)**2 < radius*radius) return true
    } else if (a===b) {
      if (u*u+v*v <= (a+radius)**2) return true
    } else if ((u/(a+radius))**2+(v/(b+radius))**2 <= 1) {
      return true
    }
  }
  return false
}
