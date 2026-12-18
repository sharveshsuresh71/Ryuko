import * as THREE from 'three'
import { textureBuilding, type Finishes } from './materials'

const beam = '#613925', oak = '#ac6739', pine = '#356564', trim = '#efc58b'
const stone = '#84786c', plaster = '#ffebc4', slate = '#4d4745'
const clayRoof = '#b54f32'
// Keep explicit user paint intact while switching the whole architectural palette.
// Each role is a multiplier on the geometry's existing vertex colour and shading.
const roles = ['', beam, oak, pine, trim, stone, plaster, slate, clayRoof]
function palette(...swatches:string[]) {
  return [new THREE.Color(), ...swatches.map((hex,i) => {
    const base = new THREE.Color(roles[i+1])
    const tint = new THREE.Color(hex)
    return tint.setRGB(tint.r/base.r,tint.g/base.g,tint.b/base.b)
  })]
}
const paints: Record<string,THREE.Color[]> = {
  // frame, boards, shutters, trim, masonry, walls, ironwork, roof
  cottage:    palette(beam,oak,pine,trim,stone,plaster,slate,clayRoof),
  brick:      palette('#46332e','#9b673f','#243f53','#eac99f','#776f64','#bb5b3f','#363439','#444e61'),
  timber:     palette('#472e21','#bf834c','#933f32','#f6cc86','#7b7368','#b57c48','#494038','#3d6058'),
  stone:      palette('#473732','#976b4d','#474763','#dcb683','#807c78','#c5bba2','#403943','#3d5060'),
  industrial: palette('#394555','#647587','#d78437','#eeb871','#747579','#aab7bc','#303941','#576571'),
}
const cube = new THREE.BoxGeometry()
const { sin, cos, atan2, hypot } = Math
const angle = atan2(1.84,2.7)

// Local metres, door on +Z. Keep contact surfaces and the walkable
// floor in the same coordinates as the beams, treads and bridge deck.
const doorHalf = .72, floorY = .35
const arch = (z:number) => .86 * (1 - z*z/25)

// A pair of light swing doors. Each leaf pivots away from the approaching
// person and stays open until the whole doorway and swing arc are clear.
const hinge = .712, doorZ = 1.968
type Door = { leaves:THREE.Mesh[], swing:number, phase:number, open:boolean, hearth:THREE.Mesh, age:number }
const doors = new WeakMap<THREE.Group,Door>()
export function updateBuilding(group:THREE.Group, eye:THREE.Vector3, dt:number) {
  const door = doors.get(group)
  if (!door) return
  const dx = eye.x-group.position.x, dz = eye.z-group.position.z
  if (dx*dx+dz*dz<64) {
    door.age += dt
    door.hearth.scale.y = .92 + .09*sin(door.age*11) + .07*sin(door.age*19)
  } else if (!door.phase) return
  const a = sin(group.rotation.y), b = cos(group.rotation.y)
  const x = dx*b-dz*a, z = dx*a+dz*b-doorZ
  const near = x*x + z*z
  const h = eye.y-group.position.y
  const open = h > -.1 && h < 4 && near < (door.open ? 2.35**2 : 1.9**2)
  if (open && !door.phase) door.swing = z < 0 ? -1 : 1
  door.open = open
  const phase = THREE.MathUtils.clamp(door.phase + dt*(open ? 4 : -2.1),0,1)
  if (door.phase === phase) return
  door.phase = phase
  const angle = door.swing*Math.PI*.5*phase*phase*(3-2*phase)
  door.leaves[0].rotation.y = angle
  door.leaves[1].rotation.y = -angle
}

export function buildingBody(kind:string, x:number, z:number, radius:number,
  group?:THREE.Group, feetY?:number, eyeHeight = 1.62):boolean {
  // Coordinates and optional foot height relative to the building's origin.
  // Placement and route queries without a height assume a walking visitor.
  const ax = Math.abs(x), az = Math.abs(z)
  const foot = feetY ?? floorY, head = foot + eyeHeight + .13
  function touches(dx:number, dz:number) {
    const a = Math.max(0, dx), b = Math.max(0, dz)
    return (a === 0 && b === 0) || a*a+b*b < radius*radius
  }
  if (kind === 'tower') {
    if (foot > 9.42) return false
    const r = foot <= 5.7 ? 2.46 : Math.max(.13,2.52 - (foot-5.7)*.80)
    return x*x + z*z < (r+radius)**2 ||
      (foot < .19 && touches(ax-.65,Math.abs(z-2.28)-.33))
  }
  if (kind === 'bridge') {
    if (feetY !== undefined && foot >= Math.max(0,arch(z))+1.19) return false
    if (touches(ax-1.48,Math.abs(az-5)-.39) && foot < -.04) return true
    // The deck is both a walking surface and a ceiling for divers. Keep
    // the abutments and arched supports solid below the handrails.
    const deck = Math.max(0,arch(z))
    if (head < deck-.39) return false
    if (feetY !== undefined && foot < deck-.06 && head > deck-.02 && touches(ax-1.36,az-5)) return true
    return touches(Math.abs(ax-1.18)-.17,az-5.09)
  }
  if (kind !== 'house') return false
  // Include the eaves and chimney, leaving the actual loft height inside.
  if (foot < 5.36 && head > 3.28 && touches(Math.abs(x-1.68)-.35,Math.abs(z+.82)-.35)) return true
  if (foot > 5.03) return false
  if (head > 2.72 && touches(ax-2.76,az-2.2) && foot < 5.02-.68*Math.max(0,ax-radius)) return true
  if (head > 4.62-.68*Math.min(3.18,ax+radius) && touches(ax-3.18,az-2.58) &&
      foot < 5.02-.68*Math.max(0,ax-radius)) return true
  if (foot >= 2.92) return false
  if (touches(Math.abs(ax-2.59)-.17,az-2.18) ||
      touches(ax-2.7,Math.abs(z+2.03)-.17) ||
      touches(Math.max(doorHalf-ax,ax-2.7),Math.abs(z-2.03)-.17) ||
      (head > 2.55 && touches(ax-.9,Math.abs(z-2.21)-.62))) return true
  // Interior furniture hugs the back wall, leaving a clear path to the door.
  if (foot < 1.55 && touches(Math.abs(x+1.5)-.74,Math.abs(z+1.54)-.33)) return true
  if (foot < 1.95 && touches(Math.abs(x-1.6)-.62,Math.abs(z+1.52)-.35)) return true
  const door = group && doors.get(group)
  if (!door || foot >= 2.55) return false
  // Both leaves are mirror images. Test against the exact visible rotation.
  const angle = door.leaves[0].rotation.y
  const u = hinge-ax, v = z-doorZ
  return touches(Math.abs(u*cos(angle)-v*sin(angle)-.354)-.35,
    Math.abs(u*sin(angle)+v*cos(angle))-.061)
}

export function buildingFloor(kind:string, x:number, z:number, drop = 0, headY?:number):number | undefined {
  if (kind === 'bridge' && Math.abs(x) <= 1.36 && Math.abs(z) <= 5.39) {
    const top = Math.max(0,arch(z)) + .11
    return headY === undefined || headY >= top-.14 ? top : undefined
  }
  if (kind !== 'house') return
  if (Math.abs(x) <= 2.7 && Math.abs(z) <= 2.16) return floorY
  if (Math.abs(x) <= .95 && z >= 2.16 && z <= 3.14) return (floorY+drop)*(3.14-z)/.98 - drop
}

// Batch detail by construction step, retaining one metre per UV unit.
function finishMaterial(kind:string,style='cottage', finishes?:Finishes,
    surface = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.86 })) {
  if (kind === 'bridge') {
    const decks: Record<string,Finishes> = {
      timber:{base:'planks'}, brick:{base:'brick',wood:'brick'},
      stone:{base:'fieldstone',wood:'paving'}, industrial:{base:'concrete',wood:'metal'},
    }
    finishes = {...decks[style ?? 'cottage'], ...finishes}
  }
  const paint = Object.hasOwn(paints,style) ? paints[style] : paints.cottage
  textureBuilding(surface,style,finishes,paint)
  return surface
}

// Every opaque part shares this material. Changing only its uniforms keeps
// the hinges, construction progress and shader program live during a preview.
export function refinish(group:THREE.Group, style?:string, finishes?:Finishes) {
  const piece = group.children.find(child => child instanceof THREE.Mesh && child.geometry.hasAttribute('finishStyle'))
  if (piece instanceof THREE.Mesh && piece.material instanceof THREE.MeshStandardMaterial)
    finishMaterial(group.name,style,finishes,piece.material)
}

export function createBuilding(kind: string, color?: string, style?: string, finishes?:Finishes, depth = 0, drop = 0): THREE.Group {
  const building = new THREE.Group()
  building.name = kind
  const roof = color || clayRoof
  const surface = finishMaterial(kind,style,finishes)
  const glass = new THREE.MeshStandardMaterial({
    vertexColors: true, emissive: '#ffad44', emissiveIntensity: 1.35, roughness: .23,
  })
  const positions: number[] = [], colors: number[] = []
  const finishUvs: number[] = [], finishStyles: number[] = []
  const point = new THREE.Vector3(), tint = new THREE.Color()
  const normal = new THREE.Vector3()
  const rotation = new THREE.Euler()
  function piece(shape: THREE.BufferGeometry, paint: string, x: number, y: number, z: number,
    w = 1, h = 1, d = 1, roll = 0, yaw = 0, variation = 1, clay = false) {
    tint.set(paint).multiplyScalar(variation)
    const pos = shape.attributes.position
    const customDeck = kind === 'bridge' && paint === color
    const zone = clay ? 4 : [beam,oak,pine,trim].includes(paint) || customDeck ? 3 :
      paint === plaster ? 2 : paint === stone || paint === slate ? 1 : paint === '#98472d' ? 5 : 0
    const role = customDeck || (clay && color) ? 0 : Math.max(0,roles.indexOf(paint))
    const axis = w >= h && w >= d ? 0 : h >= d ? 1 : 2
    const drum = shape instanceof THREE.CylinderGeometry ? shape.parameters : undefined
    const circumference = drum ? Math.PI * (drum.radiusTop + drum.radiusBottom) : 0
    rotation.set(0, yaw, roll, 'YZX')
    const orient = new THREE.Quaternion().setFromEuler(rotation)
    for (let i = 0; i < (shape.index?.count ?? pos.count); i++) {
      const vertex = shape.index?.getX(i) ?? i
      point.fromBufferAttribute(pos, vertex)
      point.set(point.x*w, point.y*h, point.z*d)
      normal.fromBufferAttribute(shape.attributes.normal, vertex)
      const board = zone === 3 && !drum
      if (board) {
        // Grain runs along the beam. Cut ends still need two distinct axes.
        const face = normal.x ? 0 : normal.y ? 1 : 2
        const along = face === axis ? (axis+1)%3 : axis
        const u = point.getComponent(along), v = point.getComponent(3-face-along)
        finishUvs.push(u + x*.71 + z, v + y*.37 + x - z*.23, 0)
      }
      const shingle = clay && roll && normal.y
      point.applyQuaternion(orient)
      if (!board) {
        if (drum && Math.abs(normal.y) < .9999) {
          finishUvs.push(shape.attributes.uv.getX(vertex),point.y+y,circumference)
        } else if (shingle) {
          // Rows follow the slope on both sides. One physical row per
          // eighth of the 2.6 m clay scan, with U parallel to the ridge.
          const down = Math.abs(point.x+x)*cos(angle) + (4.9-point.y-y)*sin(angle)
          finishUvs.push(point.z+z,-down*.325/.34,0)
        } else {
          normal.applyQuaternion(orient)
          const top = Math.abs(normal.y) > .65
          const u = top || Math.abs(normal.z) > Math.abs(normal.x) ? point.x+x : point.z+z
          finishUvs.push(u,top ? point.z+z : point.y+y,0)
        }
      }
      finishStyles.push(zone,role)
      positions.push(point.x+x, point.y+y, point.z+z)
      // Soft contact along the plinth, under the eaves and around the room.
      let light = 1
      if (kind === 'house') {
        const height = point.y+y
        if (zone === 2) light -= .20*Math.max(0,1-Math.abs(height-2.91)*1.7)
        if (height <= .38 && zone > 0 && zone < 4) {
          const edge = Math.max(Math.abs(point.x+x)/2.57,Math.abs(point.z+z)/1.98)
          light -= .23*Math.min(1,Math.max(0,edge-.5)*2)
        }
      }
      colors.push(tint.r*light, tint.g*light, tint.b*light)
    }
  }
  function box(paint: string, x: number, y: number, z: number, w: number, h: number, d: number,
    roll = 0, yaw = 0, variation = 1, clay = false) {
    piece(cube, paint, x, y, z, w, h, d, roll, yaw, variation, clay)
  }
  function finish(name: string, material = surface) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    if (material === surface) {
      geo.setAttribute('finishUv', new THREE.Float32BufferAttribute(finishUvs, 3))
      geo.setAttribute('finishStyle', new THREE.Float32BufferAttribute(finishStyles, 2))
    }
    geo.computeVertexNormals()
    geo.computeBoundingBox()
    const mesh = new THREE.Mesh(geo, material)
    geo.boundingBox!.getCenter(mesh.position)
    geo.center()
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = material === surface
    building.add(mesh)
    positions.length = colors.length = 0
    finishUvs.length = finishStyles.length = 0
    return mesh
  }

  if (kind === 'bridge') {
    const pier = Math.max(.32, depth+.22)
    for (const end of [-5, 5]) box(stone, 0,.025-pier/2,end, 2.96,pier,.78)
    finish('Stone abutments')
    for (const x of [-1.13,1.13]) {
      for (let z = -5; z < 5; z++) {
        const rise = arch(z+1)-arch(z)
        box(beam,x,arch(z+.5)-.18,z+.5, hypot(1,rise)+.04,.34,.23,atan2(rise,1),-Math.PI/2)
      }
    }
    finish('Arched supports')
    for (let section = 0; section < 4; section++) {
      for (let i = 0; i < 8; i++) {
        const z = -5+(section*8+i+.5)*10/32
        box(color || oak,0,arch(z)+.05,z, .304,.12,2.72,atan2(-1.72*z,25),-Math.PI/2,.95+.11*sin(i*8))
      }
      finish('Deck ' + (section+1))
    }
    for (const x of [-1.22,1.22]) {
      for (let z = -5; z <= 5; z += 2) {
        box(beam,x,arch(z)+.51,z,.15,1.18,.15)
        box(trim,x,arch(z)+1.10,z,.2,.07,.2)
        if (z === 5) continue
        const rise = arch(z+2)-arch(z)
        for (const h of [.47,.96]) {
          box(oak,x,arch(z)+rise*.5+h,z+1,hypot(2,rise),.1,.12,atan2(rise,2),-Math.PI/2)
        }
      }
      finish('Handrail')
    }
    return building
  }

  if (kind === 'tower') {
    function drum(paint: string, y: number, bottom: number, top: number, height: number, roof = false) {
      piece(new THREE.CylinderGeometry(Math.max(.01,top),bottom,height,16,1,false,Math.PI),
        paint,0,y,0,1,1,1,0,0,1,roof)
    }
    const footing = Math.max(1, depth+.95)
    drum(stone,.70-footing/2,2.45,2.12,footing)
    drum(slate,.7,2.16,2.16,.18)
    finish('Stone footing')
    drum(plaster,2.05,2.05,1.85,2.6)
    box(beam,0,1.25,2,.99,2.2,.24)
    box(pine,0,1.19,2.14,.8,2,.07)
    box(stone,0,.17-footing/2,2.28,1.3,footing,.65)
    finish('Gate')
    drum(stone,3.32,1.98,1.98,.23)
    drum(plaster,4.58,1.85,1.8,2.4)
    drum(beam,5.76,1.9,2.25,.42)
    finish('Keep')
    for (let i=0; i<8; i++) {
      const a = i*Math.PI/4
      box(beam,1.82*sin(a),4.65,1.82*cos(a),.62,1.36,.15,0,a)
    }
    finish('Window recesses')
    for (let i=0; i<8; i++) {
      const a = i*Math.PI/4
      box(trim,1.91*sin(a),4.65,1.91*cos(a),.36,1.11,.04,0,a)
    }
    finish('Lanterns',glass)
    for (let i=0; i<7; i++) drum(roof,6+i*.42,2.51-i*.34,1.98-i*.34,.48,true)
    drum(trim,9,.15,.01,.8)
    finish('Spire')
    return building
  }

  // Keep the bottom of each riser below the bank, including when the
  // doorway faces downhill. All three treads now meet the plinth.
  const bottom = Math.max(depth,drop,.15)+.35
  box(stone,0,(.29-bottom)/2,0,5.52,bottom+.29,4.3)
  for (let i=0; i<3; i++) {
    const top = (i+1)*(floorY+drop)/3 - drop
    box(stone,0,(top-bottom)/2,2.975-i*.33,1.9,bottom+top,.34)
  }
  finish('Stone footing')
  for (let i=0; i<16; i++) {
    const seam = ((7*i)%13 - 6)*.24
    for (const [a,b] of [[-2.625,seam],[seam,2.625]]) {
      box(oak,(a+b)/2,floorY-.035,(i-7.5)*.27,b-a-.004,.07,.266,0,0,.84+.12*sin(i*9+a))
    }
  }
  finish('Floorboards')

  // Segment the four walls around openings. The upper and lower strips
  // stop at either side of the front door, leaving a clear 1.44 x 2.2 m.
  for (const sign of [-1,1]) {
    function facade(start:number, end:number, bottom:number, top:number) {
      box(plaster,(start+end)/2,(top+bottom)/2,sign*1.98,end-start,top-bottom,.24)
    }
    const spans = sign>0 ? [[-2.7,-doorHalf],[doorHalf,2.7]] : [[-2.7,2.7]]
    for (const [start,end] of spans) {
      facade(start,end,floorY,1.15)
      facade(start,end,2.23,2.92)
    }
    for (const [l,r] of [[-2.7,-2.18],[-1.18,-doorHalf],[doorHalf,1.18],[2.18,2.7]]) {
      facade(l,r,1.15,2.23)
    }
    if (sign>0) facade(-doorHalf,doorHalf,2.55,2.92)
    else facade(-doorHalf,doorHalf,1.15,2.23)
    const x = sign*2.56
    box(plaster,x,.75,0,.28,.8,3.72)
    box(plaster,x,2.575,0,.28,.69,3.72)
    box(plaster,x,1.69,-1.055,.28,1.08,1.61)
    box(plaster,x,1.69,1.305,.28,1.08,1.11)
  }
  const face = new THREE.Shape()
  face.moveTo(-2.7,0)
  face.lineTo(2.7,0)
  face.lineTo(0,1.84)
  face.closePath()
  piece(new THREE.ExtrudeGeometry(face,{ depth:4.2, bevelEnabled:false }),plaster,0,2.91,-2.1)
  finish('Lime plaster')
  box(oak,0,2.895,0,5.24,.08,4.04)
  for (const side of [-1,1]) {
    for (const x of [-2.65,-.79,.79,2.65]) box(beam,x,1.64,side*2.12,.14,2.64,.14)
    for (const y of [.36,2.88]) {
      if (side>0 && y<1) {
        for (const sign of [-1,1]) box(beam,sign*1.77,y,2.12,2.10,.18,.17)
      } else box(beam,0,y,side*2.12,5.65,.18,.17)
      box(beam,side*2.68,y,0,.16,.18,4.3)
    }
    box(beam,side*1.39,3.44,2.13,1.56,.13,.13,-side*.72)
    box(beam,side*.56,3.56,2.13,.11,1.35,.14)
  }
  for (const z of [-1.78,-.64,.64,1.78]) box(beam,0,2.8,z,5.18,.15,.15)
  finish('Oak frame')

  box(beam,0,2.63,2.04,1.78,.16,.39)
  for (const side of [-1,1]) box(beam,side*.79,1.45,1.965,.14,2.2,.30)
  box(oak,0,2.72,2.42,1.82,.11,.83)
  box(beam,0,2.68,2.81,1.9,.13,.08)
  box(oak,0,.36,2.025,1.45,.025,.44)
  finish('Lintel and threshold')
  const leaves:THREE.Mesh[] = []
  for (const side of [-1,1]) {
    const pivot = side*hinge
    for (let i=0; i<5; i++) box(pine,side*(.078+i*.14),1.45,doorZ,.138,2.17,.07,0,0,.88+.05*i)
    for (const face of [-1,1]) {
      const front = doorZ+.045*face
      for (const y of [.49,1.2,2.39]) box(pine,side*.358,y,front,.69,.095,.028)
      for (const x of [.053,.66]) box(pine,side*x,1.45,front,.066,2.16,.024)
      for (const y of [.61,2.28]) {
        box(slate,side*.48,y,front+face*.02,.44,.045,.025)
        for (const x of [.29,.59]) box(trim,side*x,y,front+face*.037,.023,.023,.012)
      }
      box(slate,side*.114,1.376,front,.074,.21,.026)
      box(trim,side*.114,1.4,front+face*.045,.065,.065,.073)
    }
    const leaf = finish('Painted door')
    leaf.geometry.translate(leaf.position.x-pivot,leaf.position.y,leaf.position.z-doorZ)
    leaf.position.set(pivot,0,doorZ)
    // The valley caches shadows for static scenery.
    leaf.castShadow = false
    leaves.push(leaf)
  }

  // A mapmaker's workspace. Hearth, desk and rug share the existing material
  // and a single draw call, even while another finish is being previewed.
  for (const x of [-2.12,-.88]) for (const z of [-1.78,-1.31])
    box(beam,x,.704,z,.083,.73,.083)
  box(beam,-1.5,.98,-1.54,1.36,.14,.54)
  box(oak,-1.5,1.087,-1.54,1.47,.08,.65)
  box('#f2d394',-1.45,1.131,-1.51,.56,.008,.36,0,.09)
  for (let i=0; i<4; i++) {
    box(i%2 ? '#638e89' : '#a76a39',-1.54+i*.059,1.137,-1.55+.035*sin(i*2),.115,.003,.056,0,i*.76)
  }
  for (const dx of [-.24,.24]) box(trim,-1.45+dx,1.15,-1.51,.04,.04,.38,0,.09)
  for (let i=0; i<3; i++) {
    const y = 1.13+i*.065
    box(['#4a725d','#96422a','#415677'][i],-1.97,y+.033,-1.57,.269,.065,.35,0,.12*i)
    box('#fee4a3',-1.97,y+.033,-1.57,.262,.044,.358,0,.12*i)
  }
  box(stone,1.6,.405,-1.51,1.24,.11,.69)
  box('#291d1c',1.6,.79,-1.8,.86,.7,.09)
  for (const x of [1.1,2.1]) box(stone,x,.79,-1.54,.21,.71,.59)
  box(stone,1.6,1.22,-1.54,1.22,.21,.6)
  box(beam,1.6,1.38,-1.51,1.24,.105,.7)
  for (const side of [-1,1]) box(beam,1.6,.56,-1.48,.76,.1,.12,.12*side,.38*side)
  box('#98472d',0,.358,-.08,2.16,.013,1.78)
  for (const side of [-1,1]) {
    box('#ecc389',0,.366,-.08+.79*side,2.04,.003,.038)
    box('#ecc389',.995*side,.366,-.08,.038,.003,1.56)
    for (let i=0;i<15;i++) box('#ddad7a',-.98+i*.14,.357,-.08+.922*side,.048,.009,.076)
    for (let i=-3;i<=3;i++) box('#e69957',i*.247,.366,-.08+.58*side,.11,.003,.11,0,.785)
  }
  for (let i=0; i<3; i++) {
    const d = .62 - .17*i
    box(['#ebba70','#69423b','#317674'][i],0,.367+i*.002,-.08,d,.002,d,0,.785)
  }
  finish('Map table, kilim and fireplace')
  const flame = new THREE.ConeGeometry(1,1,6)
  for (let i=0; i<5; i++) {
    const h = .19+Math.sin((i+1)*.51)*.27
    piece(flame,i%2?'#ffac36':'#ffce59',1.34+i*.13,.57+h/2,-1.53,.099,h,.123,.2*sin(i))
  }
  const hearth = finish('Glowing coals',glass)
  hearth.geometry.translate(0,hearth.position.y-.57,0)
  hearth.position.y = .57
  doors.set(building,{leaves,phase:0,swing:1,open:false,hearth,age:0})

  function windows(glazing:boolean) {
    function frame(side:boolean, sign:number, c:number) {
      function strip(paint:string, offset:number, y:number, depth:number, w:number, h:number, d:number) {
        if (side) box(paint,sign*(2.56+depth),y,c+offset,d,h,w)
        else box(paint,c+offset,y,sign*(1.98+depth),w,h,d)
      }
      if (glazing) {
        strip('#aed6ce',0,1.69,0,.93,1,.018)
        return
      }
      for (const edge of [-1,1]) {
        strip(beam,edge*.49,1.69,0,.075,1.13,.34)
        strip(beam,0,1.69+edge*.525,0,1.08,.08,.34)
        strip(pine,edge*.675,1.69,.2,.29,1.05,.08)
        for (const y of [1.38,2]) strip(beam,edge*.675,y,.26,.295,.055,.04)
      }
      strip(oak,0,1.1,.05,1.16,.10,.46)
      strip(beam,0,1.69,0,.055,1,.09)
      strip(beam,0,1.69,0,.94,.055,.09)
    }
    for (const sign of [-1,1]) {
      frame(true,sign,.25)
      for (const x of [-1.68,1.68]) frame(false,sign,x)
    }
  }
  windows(false)
  box(beam,0,3.56,2.16,.96,.9,.16)
  finish('Shutters')
  windows(true)
  finish('Glazing',new THREE.MeshStandardMaterial({
    vertexColors:true, transparent:true, opacity:.21, depthWrite:false,
    emissive:'#db9e53', emissiveIntensity:.24, roughness:.16,
  }))
  for (const dx of [-.2,.2]) for (const dy of [-.19,.19]) box(trim,dx,3.56+dy,2.25,.35,.33,.04)
  finish('Hearth light',glass)
  for (const side of [-1,1]) {
    box(beam,side*1.54,3.7,0,3.8,.16,5.04,-side*angle)
    for (const z of [-2.54,2.54]) box(oak,side*1.54,3.7,z,3.88,.19,.1,-side*angle)
  }
  finish('Rafters')
  for (const side of [-1,1]) {
    for (let row=0; row<11; row++) {
      const u = (10.5-row)*.34
      const stagger = row % 2 * .5
      for (let i=0; i<16+stagger; i++) {
        const start = Math.max(0, i-stagger) * .314
        const end = Math.min(16, i+1-stagger) * .314
        const z = (start+end)*.5 - 2.512
        box(roof,side*u*cos(angle),4.90-u*sin(angle),z,.4,.085,end-start-.004,
          -side*(angle+.075),0,1+.17*sin(row*7.8+i*32.5+side),true)
      }
    }
    finish('Clay shingles')
  }
  box(roof,0,4.92,0,.29,.19,5.13,0,0,1,true)
  box(stone,1.68,4.31,-.82,.56,1.97,.53)
  box(slate,1.68,5.25,-.82,.7,.14,.69)
  box(beam,1.68,5.33,-.82,.43,.04,.41)
  finish('Ridge and chimney')
  return building
}
