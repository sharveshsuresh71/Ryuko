import * as THREE from 'three'

// A compound object gets one footprint per mesh, never a box around a whole
// building. Gaps between the meshes (e.g. doors and arches) stay passable.
type Root = { node: THREE.Object3D; playerOnly: boolean }
type Body = {
  geometry?: THREE.BufferGeometry
  matrix?: THREE.Matrix4
  x:number; z:number; bottom:number; top:number
  u:number; v:number; width:number; depth:number; round:boolean; playerOnly:boolean
}
const radius = .28, cell = 4
const key = (i:number, j:number) => i + 65536*j

function distance(b:Body, x:number, z:number) {
  x -= b.x
  z -= b.z
  if (b.round) return Math.hypot(x,z)-b.width
  const dx = Math.abs(x*b.u+z*b.v)-b.width
  const dz = Math.abs(z*b.u-x*b.v)-b.depth
  return dx > 0 && dz > 0 ? Math.hypot(dx,dz) : Math.max(dx,dz)
}

// GLTF buildings often merge walls, roofs and frames into a single mesh.
// Index triangle offsets in model space once, so a moving or rotated model
// can reuse the same index. Only nearby faces need a world-space box test.
function faceIndex(g:THREE.BufferGeometry) {
  const p = g.attributes.position, index = g.index
  const min = g.boundingBox!.min, max = g.boundingBox!.max
  const n = Math.min(48,Math.max(1,Math.ceil(Math.sqrt((index?.count ?? p.count)/54))))
  const cells:number[][] = Array.from({length:n*n},()=>[])
  const wide:number[] = []
  const bin = (v:number,lo:number,hi:number) =>
    Math.max(0,Math.min(n-1,Math.floor((v-lo)*n/Math.max(hi-lo,1e-5))))
  const ix = (v:number) => bin(v,min.x,max.x)
  const iz = (v:number) => bin(v,min.z,max.z)
  const tri = new THREE.Triangle()
  function read(i:number) {
    tri.a.fromBufferAttribute(p,index ? index.getX(i) : i)
    tri.b.fromBufferAttribute(p,index ? index.getX(i+1) : i+1)
    tri.c.fromBufferAttribute(p,index ? index.getX(i+2) : i+2)
  }
  const {start,count} = g.drawRange
  const end = Math.min(index?.count ?? p.count,start+count)
  for (let i=start;i+2<end;i+=3) {
    read(i)
    const {a,b,c} = tri
    const x0 = ix(Math.min(a.x,b.x,c.x)), x1 = ix(Math.max(a.x,b.x,c.x))
    const z0 = iz(Math.min(a.z,b.z,c.z)), z1 = iz(Math.max(a.z,b.z,c.z))
    if ((x1-x0+1)*(z1-z0+1)>64) wide.push(i)
    else for (let x=x0;x<=x1;x++) for (let z=z0;z<=z1;z++) cells[x+z*n].push(i)
  }
  const local = new THREE.Box3(), inverse = new THREE.Matrix4()
  return (body:THREE.Box3,matrix:THREE.Matrix4) => {
    local.copy(body).applyMatrix4(inverse.copy(matrix).invert())
    function overlaps(i:number) {
      read(i)
      tri.a.applyMatrix4(matrix)
      tri.b.applyMatrix4(matrix)
      tri.c.applyMatrix4(matrix)
      return body.intersectsTriangle(tri)
    }
    const x1 = ix(local.max.x), z1 = iz(local.max.z)
    for (let x=ix(local.min.x);x<=x1;x++) for (let z=iz(local.min.z);z<=z1;z++) {
      if (cells[x+z*n].some(overlaps)) return true
    }
    return wide.some(overlaps)
  }
}

export function collisionLayer(scene:THREE.Scene, roots:Root[]) {
  const cells = new Map<number, Body[]>()
  const pool:Body[] = [], large:Body[] = []
  const center = new THREE.Vector3(), half = new THREE.Vector3()
  const transform = new THREE.Matrix4(), body = new THREE.Box3()
  const surfaces = new WeakMap<THREE.BufferGeometry,ReturnType<typeof faceIndex>>()
  let count = 0, tick = -Infinity

  function insert(bounds:THREE.Box3, matrix:THREE.Matrix4, round:boolean, actor:boolean, playerOnly:boolean, mesh?:THREE.Mesh) {
    bounds.getCenter(center).applyMatrix4(matrix)
    bounds.getSize(half).multiplyScalar(.5)
    const m = matrix.elements
    const height = Math.abs(m[1])*half.x + Math.abs(m[5])*half.y + Math.abs(m[9])*half.z
    // Ground decals and flat water surfaces should not turn into fences.
    if ((height < .025 && mesh?.userData.collision !== true) || !Number.isFinite(height+center.x+center.y+center.z)) return
    const b = pool[count] ??= {} as Body
    b.x=center.x; b.z=center.z
    b.bottom=center.y-height; b.top=center.y+height
    b.playerOnly=playerOnly
    // Project each scaled local axis into the horizontal plane. Keep the
    // orientation even for sloped, non-uniformly scaled and parented meshes.
    const n = Math.hypot(m[0],m[2])
    const u = b.u = n > .00001 ? m[0]/n : 1
    const v = b.v = n > .00001 ? m[2]/n : 0
    const extent = (a:number,c:number) => Math.abs(a*m[0]+c*m[2])*half.x
      + Math.abs(a*m[4]+c*m[6])*half.y + Math.abs(a*m[8]+c*m[10])*half.z
    b.width = extent(u,v)
    b.depth = extent(-v,u)
    if (!Number.isFinite(b.width+b.depth) || Math.max(b.width,b.depth) < .035) return
    b.round = actor || (round && Math.abs(b.width-b.depth) < .12*Math.max(b.width,b.depth))
    // Bind poses often have extended arms. Use a torso rather than a solid T.
    if (actor) b.width = Math.min(height*.36,Math.max(b.width,b.depth))
    // Instanced GLBs can include both a broad canopy and a much smaller
    // trunk. Use the instance transform, not the matrix of its shared mesh.
    // Pitched ramps also need their real faces, not a rectangular wall.
    const tilted = Math.abs(m[1])+Math.abs(m[9]) > .0001
    const complex = mesh && !round && mesh.geometry.type !== 'BoxGeometry'
    if (mesh && (tilted || (complex && Math.max(b.width,b.depth) > .65))) {
      b.geometry = mesh.geometry
      ;(b.matrix ??= new THREE.Matrix4()).copy(matrix)
    }
    count++
    const dx = (b.round ? b.width : Math.abs(u)*b.width + Math.abs(v)*b.depth)+radius
    const dz = (b.round ? b.width : Math.abs(v)*b.width + Math.abs(u)*b.depth)+radius
    const x0 = Math.floor((b.x-dx)/cell), x1 = Math.floor((b.x+dx)/cell)
    const z0 = Math.floor((b.z-dz)/cell), z1 = Math.floor((b.z+dz)/cell)
    if (!Number.isSafeInteger(x0) || !Number.isSafeInteger(z0) ||
        !Number.isSafeInteger(x1) || !Number.isSafeInteger(z1) || (x1-x0+1)*(z1-z0+1)>64) {
      large.push(b)
      return
    }
    for (let i=x0; i<=x1; i++) for (let j=z0; j<=z1; j++) {
      const id = key(i,j)
      const list = cells.get(id)
      if (list) list.push(b)
      else cells.set(id,[b])
    }
  }

  function meshBody(mesh:THREE.Mesh, playerOnly:boolean) {
    const g = mesh.geometry
    if (!g.attributes.position || !g.drawRange.count) return
    if (mesh.userData.collision !== true) {
      const usable = (m:THREE.Material) => m.visible && m.opacity > .05 &&
        (!m.transparent || m.depthWrite || m.opacity > .8)
      if (Array.isArray(mesh.material) ? !mesh.material.some(usable) : !usable(mesh.material)) return
    }
    if (!g.boundingBox) g.computeBoundingBox()
    if (!g.boundingBox || g.boundingBox.isEmpty()) return
    const round = g.type === 'SphereGeometry' || g.type === 'CylinderGeometry' || g.type === 'CapsuleGeometry'
    if (mesh instanceof THREE.InstancedMesh) {
      for (let i=0; i<mesh.count; i++) {
        mesh.getMatrixAt(i,transform)
        insert(g.boundingBox,transform.premultiply(mesh.matrixWorld),round,false,playerOnly,mesh)
      }
    } else if (mesh instanceof THREE.SkinnedMesh) {
      // Track skeleton root translation without skinning every vertex on CPU.
      const root = mesh.skeleton?.bones[0], inverse = mesh.skeleton?.boneInverses[0]
      if (root && inverse && mesh.bindMode === THREE.AttachedBindMode) {
        root.updateWorldMatrix(true,false)
        transform.multiplyMatrices(root.matrixWorld,inverse).multiply(mesh.bindMatrix)
      } else transform.copy(mesh.matrixWorld)
      insert(g.boundingBox,transform,true,true,playerOnly)
    } else insert(g.boundingBox,mesh.matrixWorld,round,false,playerOnly,mesh)
  }

  function visit(node:THREE.Object3D, playerOnly:boolean) {
    if (!node.visible || node.userData.collision === false || node.userData.decoration === true) return
    if (node instanceof THREE.Mesh) meshBody(node,playerOnly)
    for (const child of node.children) visit(child,playerOnly)
  }

  // The controller can perform dozens of contact queries while sliding along
  // one wall. Refresh moving geometry at most once per step and only on demand.
  function sync(time:number) {
    tick = time
    for (const [id,list] of cells) {
      if (list.length) list.length = 0
      else cells.delete(id)
    }
    for (let i=0;i<count;i++) pool[i].geometry = undefined
    large.length = count = 0
    for (const {node,playerOnly} of roots) {
      if (node.parent !== scene || !node.visible) continue
      node.updateWorldMatrix(true,true)
      visit(node,playerOnly)
    }
  }

  return (time:number,x:number,z:number,feet:number,eye:number,origin?:THREE.Vector3):boolean => {
    if (!roots.length) return false
    if (tick !== time) sync(time)
    function hit(b:Body) {
      if ((!origin && b.playerOnly) || feet+.06 >= b.top || feet+eye+.13 <= b.bottom) return false
      const d = distance(b,x,z)
      if (d >= radius) return false
      if (b.geometry && b.matrix) {
        const g = b.geometry
        let overlaps = surfaces.get(g)
        if (!overlaps) {
          overlaps = faceIndex(g)
          surfaces.set(g,overlaps)
        }
        body.min.set(x-.24,feet+.06,z-.24)
        body.max.set(x+.24,feet+eye+.13,z+.24)
        return overlaps(body,b.matrix)
      }
      return true
    }
    return !!cells.get(key(Math.floor(x/cell),Math.floor(z/cell)))?.some(hit) || large.some(hit)
  }
}
