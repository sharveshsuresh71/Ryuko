import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const { cos, sin, exp, hypot } = Math
const smooth = THREE.MathUtils.smoothstep

// A broad, nearly flat building site and a lake cut into the same height field.
function lake(x: number, z: number) {
  return hypot((x + 14) / 24, (z + 20) / 13) + .027 * sin(x * .45) * cos(z * .32)
}
function height(x: number, z: number) {
  const r = hypot(x,z)
  const hills = 24 * exp(-(((x-51)/34)**2 + ((z+68)/28)**2))
      + 27 * exp(-(((x+75)/42)**2 + ((z+82)/36)**2))
      + 12 * exp(-(((x-74)/36)**2 + ((z+12)/26)**2))
      + 18 * exp(-(((x+57)/28)**2 + ((z-14)/42)**2))
      + 9 * exp(-(((x+1)/24)**2 + ((z+99)/17)**2))
  const roll = sin(x*.083 + z*.017) * cos(z*.098) + .54 * sin(x*.21 + z*.056) + .31 * sin(z*.17)
  const field = (.22 * sin(x*.31 + z*.19) + .11 * sin(z*.4)
      + smooth(r, 18, 90) * (4.9 + 2.4 * roll) + hills) * smooth(r, 1, 9)
  const rise = 2.55 * exp(-((x/11)**2 + ((z-1)/6.9)**2))
  const bank = lake(x,z)
  // A gently sloping beach becomes a deeper basin past wading depth.
  // The same triangles support the walker, boat, swimmer and building tools.
  const shallows = 2.9 * (1 - smooth(bank,.64,1.13))
  const bed = (5.6 + .45*roll) * (1 - smooth(bank,.12,.86))
  return (field + rise) * smooth(bank, .91, 1.3) - shallows - bed
}

export function createValley(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const group = new THREE.Group()
  group.name = 'Valley'
  scene.add(group)
  scene.fog = new THREE.Fog(0xc7daea, 26, 167)
  const lamp = new THREE.DirectionalLight(0xffe4af, 4.1)
  lamp.position.set(-40, 24.8, -80)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(2048, 2048)
  Object.assign(lamp.shadow.camera, { left:-48, right:48, top:48, bottom:-48, near:1, far:190 })
  lamp.shadow.camera.updateProjectionMatrix()
  lamp.shadow.normalBias = .045
  lamp.shadow.bias = -.00025
  group.add(lamp, new THREE.HemisphereLight(0xcce4ff, 0x677950, 1.12))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true

  const loader = new THREE.TextureLoader()
  function tile(name: string, srgb=true) {
    const t = loader.load('./summer/' + name + '.png')
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 4
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    t.repeat.set(72,72)
    return t
  }
  const grass = tile('grass_albedo')
  const relief = tile('grass_normal', false)
  const stone = tile('rock_albedo')
  const patch = new THREE.PlaneGeometry(360,360,256,256).rotateX(-Math.PI/2)
  const pos = patch.attributes.position
  const colors = new Float32Array(3*pos.count)
  const shade = new THREE.Color()
  // Put most vertices near the shore and keep the horizon cheap.
  const curve = (v:number) => v * (.4 + .6 * Math.abs(v/180))
  for (let i=0; i<pos.count; i++) {
    const x=curve(pos.getX(i)), z=curve(pos.getZ(i))
    const y=height(x,z)
    pos.setXYZ(i,x,y,z)
    patch.attributes.uv.setXY(i, x/360, z/360)
    const mottling = .5 + .23*sin(x*.34+sin(z*.54)) + .22*cos(z*.41+x*.19) + .10*sin(x*1.6+z*.83)
    shade.setRGB(.62 + .7*mottling,1.13 + .32*mottling,.38 + .19*mottling)
    shade.multiplyScalar(.95 + .13*sin(x*.19+cos(z*.21)) + .12*sin(z*.092+x*.14))
    shade.toArray(colors,3*i)
  }
  // Placement and collision query the same triangles as the renderer. Invert
  // the warped grid, then use the plane's top-right to bottom-left diagonal.
  const cell = (v:number) => Math.max(0,Math.min(255,Math.floor(128 +
    Math.sign(v)*Math.abs(v)*256/360 / (.2+Math.sqrt(.04+Math.abs(v)/300)))))
  function ground(x:number,z:number) {
    const i = cell(x) + cell(z)*257
    const u = (x-pos.getX(i))/(pos.getX(i+1)-pos.getX(i))
    const v = (z-pos.getZ(i))/(pos.getZ(i+257)-pos.getZ(i))
    return u+v <= 1
      ? pos.getY(i)*(1-u-v) + pos.getY(i+1)*u + pos.getY(i+257)*v
      : pos.getY(i+258)*(u+v-1) + pos.getY(i+1)*(1-v) + pos.getY(i+257)*(1-u)
  }
  patch.setAttribute('color',new THREE.BufferAttribute(colors,3))
  patch.computeVertexNormals()
  const mat = new THREE.MeshStandardMaterial({ map:grass, roughness:1, vertexColors:true })
  mat.onBeforeCompile = shader => {
    shader.uniforms.reliefMap = {value:relief}
    shader.uniforms.rockMap = {value:stone}
    shader.vertexShader = 'varying vec3 landPos; varying float slope;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n landPos=position; slope=1.-abs(normal.y);')
    shader.fragmentShader = 'uniform sampler2D reliefMap; uniform sampler2D rockMap; varying vec3 landPos; varying float slope;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
        vec3 stone = texture2D(rockMap,vMapUv * .51).rgb;
        vec2 wash = mat2(.76,.65,-.65,.76) * vMapUv;
        vec3 patches = texture2D(map, wash*.091, 2.).rgb;
        vec2 relief = texture2D(reliefMap, wash*.56, 1.).rg - .5;
        float flecks = texture2D(map, vMapUv + patches.rg*.19, 1.).g - .22;
        float warmth = smoothstep(.39,1.14, vColor.r + (patches.g-.23)*.86);
        vec3 turf = mix(vec3(.095,.24,.046),vec3(.34,.49,.072),warmth);
        turf *= clamp(1.29 + flecks*.83 + dot(relief,vec2(.26,.31)),.93,1.61);
        turf *= .73+.27*smoothstep(3.,19.,length(landPos.xz));
        float pattern = sin(landPos.x*.14 + sin(landPos.z*.18)) + .75 * sin(.105*landPos.z + .06*landPos.x);
        float sunlit = smoothstep(-.95,.38,pattern + .65 + (patches.g-.25)*.56);
        turf *= mix(vec3(.23,.46,.56),vec3(1.,1.,.92),sunlit);
        float cliffs = smoothstep(.18,.37,slope + (patches.g-.17)*.34 + .016*sin(landPos.x));
        float shore = 1.-smoothstep(-.64,-.13,landPos.y + stone.g*.34);
        float wet = 1.-smoothstep(-.76,-.54,landPos.y + relief.r*.19);
        float deep = 1.-smoothstep(-6.3,-.91,landPos.y);
        float ridge = sin(landPos.x*4. + landPos.z*14. + 2.5*patches.r + 1.3*sin(landPos.x*1.7));
        vec3 sand = vec3(.57,.41,.25) * (.74 + stone.g + .22*flecks + .035*ridge);
        vec3 beach = mix(sand,stone*vec3(1.52,1.32,.98),smoothstep(.08,.31,slope+.08*relief.x));
        beach *= mix(vec3(1.),vec3(.57,.66,.67),wet);
        beach = mix(beach,sand*vec3(.26,.56,.64),deep * .84);
        diffuseColor.rgb = mix(turf,stone*vec3(1.1,1.,.91),cliffs);
        diffuseColor.rgb = mix(diffuseColor.rgb,beach,shore);
      `)
  }
  const floor = new THREE.Mesh(patch,mat)
  floor.receiveShadow = true
  floor.name = 'Meadow'
  group.add(floor)

  let seed = 1277
  const random = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0)/4294967296
  type Spot = [number, number, number]
  const trees: Spot[] = [[-11,-7.7,7.9],[-15,-6,5],[13,-16,8.8],[16,-17,6],[-22,-40,8],[22,19,7],[-15,21,9]]
  const firs: Spot[] = [[-37,-55,6],[-40,-51,4],[-42,-56,7],[41,-72,7],[44,-72,5],[32,-80,5],[17,-54,6],[20,-50,7]]
  const stones: Spot[] = [[-6,-8,1.1],[6,-10,.61],[6.9,-10,.39],[12,-14,.96]]
  const bushes: Spot[] = [[-8,-7,.86],[12,-13,1.2]]
  const reeds: Spot[] = []
  for (let i=0; i<135; i++) {
    const angle = random()*Math.PI*2
    const r=32 + random()*79
    const x=r*sin(angle), z=r*cos(angle)
    if (lake(x,z)<1.15 || Math.abs(x)<14 && z<0) continue
    const grove = (x>13 && z<0) || x<-47 ? firs : trees
    if (i<58) grove.push([x,z,3+random()*6])
    else stones.push([x,z,.5+random()*2.6])
    if (i%4===0) bushes.push([x+2,z+1,1.2+random()])
  }
  for (const cluster of [.41,1.72,2.35,3.81,5.74]) {
    for (let i=0;i<12;i++) {
      const a=cluster+random()*.115
      reeds.push([-14+23.4*cos(a),-20+12.6*sin(a),.4+random()*.67])
    }
  }
  // Bake the solid part of each asset once in its own coordinates. The
  // footprint is a convex outline defined by eight pairs of supporting planes.
  // Only the woody stem is solid. Leaves and reeds can brush past the camera.
  const axes = Array.from({length:8}, (_,i) => [cos(i*Math.PI/8), sin(i*Math.PI/8)])
  type Part = THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>
  function footprint(name:string, parts:Part[], box:THREE.Box3) {
    const rock = name === 'rock_c'
    const trunk = name === 'broad_a'
    const height = box.max.y-box.min.y
    const center = box.getCenter(new THREE.Vector3())
    const base = new THREE.Box3()
    const samples: THREE.Vector3[] = []
    const v = new THREE.Vector3()
    for (const node of parts) {
      if (node.material.alphaTest) continue
      const vertices = node.geometry.attributes.position
      for (let i=0; i<vertices.count; i++) {
        v.fromBufferAttribute(vertices,i).applyMatrix4(node.matrixWorld)
        // Both tree assets have an off-centre canopy. Find the root from
        // actual bark vertices rather than translating by the crown's centre.
        if (!rock && v.y <= box.min.y+.125*height) base.expandByPoint(v)
        if (rock || v.y <= box.min.y+height*(trunk ? .36 : .155)) samples.push(v.clone())
      }
    }
    if (!base.isEmpty()) {
      base.getCenter(center)
      center.y = base.min.y
    } else center.y = box.min.y
    const outline = axes.map(([a,b])=>{
      let lo = Infinity, hi = -Infinity
      for (const v of samples) {
        const dx = v.x-center.x, dz = v.z-center.z
        // Ignore horizontal fir boughs and bush twigs reaching into pathways.
        if (!rock && !trunk && dx*dx+dz*dz > (.05*height)**2) continue
        const d = dx*a + dz*b
        lo = Math.min(lo,d)
        hi = Math.max(hi,d)
      }
      const min = height * .016
      return [a,b,Math.min(lo,-min),Math.max(hi,min)]
    })
    return {center,outline}
  }

  type Solid = {x:number,z:number,top:number,r:number,planes:number[][]}
  const grid = new Map<number,Solid[]>()
  const cellKey = (x:number,z:number) => x*256+z
  const width = 6
  function insert(solid:Solid) {
    const {x,z,r} = solid
    // Include enough neighbouring buckets for a full house and its steps.
    const reach = r+5
    for (let u=Math.floor((x-reach)/width);u<=Math.floor((x+reach)/width);u++) {
      for (let v=Math.floor((z-reach)/width);v<=Math.floor((z+reach)/width);v++) {
        const key = cellKey(u,v)
        const list = grid.get(key)
        if (list) list.push(solid)
        else grid.set(key,[solid])
      }
    }
  }
  const near = (x:number,z:number) => grid.get(cellKey(Math.floor(x/width),Math.floor(z/width)))
  function blocks(x:number,z:number,feetY = -Infinity, _eyeHeight?:number) {
    const nearby = near(x,z)
    if (!nearby) return false
    for (const obstacle of nearby) {
      if (feetY >= obstacle.top) continue
      const dx=x-obstacle.x, dz=z-obstacle.z
      if (dx*dx + dz*dz > (obstacle.r+.28)**2) continue
      let inside = true
      for (const [a,b,lo,hi] of obstacle.planes) {
        const d=dx*a+dz*b
        if (d<lo-.28 || d>hi+.28) { inside = false; break }
      }
      if (inside) return true
    }
    return false
  }
  function clearSite(x:number,z:number,sin:number,cos:number,small = false) {
    const nearby = near(x,z)
    if (!nearby) return true
    for (const {x:u,z:v,r} of nearby) {
      const dx=u-x, dz=v-z
      if (small) {
        if (dx*dx+dz*dz < (r+.75)**2) return false
      } else if (Math.abs(dx*cos-dz*sin)<3.2+r && Math.abs(dx*sin+dz*cos-.4)<3.1+r) return false
    }
    return true
  }

  const avoidance:THREE.Box3[] = []
  const eye = new THREE.Vector3()
  const refresh: (() => void)[] = []
  function update(position:THREE.Vector3) {
    if (eye.distanceToSquared(position)<4) return
    eye.copy(position)
    for (const select of refresh) select()
  }

  const gltf = new GLTFLoader()
  let disposed = false
  const materials = new Set<THREE.MeshStandardMaterial>()
  function scatter(name: string, sites: Spot[]) {
    const rotations = sites.map(()=>random()*Math.PI*2)
    gltf.load('./summer/'+name+'.glb', ({scene:source})=>{
      // The GLBs contain two alternative levels of detail as siblings.
      // Drawing both caused overlapping leaves and z-fighting on the trunk.
      source.updateMatrixWorld(true)
      const parts:Part[] = [], distant:Part[] = []
      const box = new THREE.Box3()
      source.traverse(node=>{
        if (!(node instanceof THREE.Mesh)) return
        const material = node.material
        if (disposed) {
          node.geometry.dispose()
          material.map?.dispose()
          material.dispose()
          return
        }
        materials.add(material)
        if (node.parent?.name === 'lod1' || node.name === 'lod1') {
          distant.push(node)
          return
        }
        parts.push(node)
        box.expandByObject(node)
      })
      if (disposed || box.isEmpty()) return
      const shape = footprint(name,parts,box)
      const matrices = sites.map(([x,z,h],i)=>{
        const scale = h/(box.max.y-box.min.y)
        const yaw = rotations[i], a = sin(yaw), b = cos(yaw)
        const rock = name === 'rock_c'
        const reeds = name === 'cattails'
        const y = ground(x,z)-h*(rock ? .43 : reeds ? .083 : .038)
        const obj = new THREE.Object3D()
        obj.scale.setScalar(scale)
        obj.rotation.y = yaw
        obj.position.set(x,y-shape.center.y*scale,z)
        obj.translateX(-shape.center.x*scale)
        obj.translateZ(-shape.center.z*scale)
        obj.updateMatrix()
        if (!reeds) {
          const planes = shape.outline.map(([u,v,lo,hi])=>
            [u*b+v*a,v*b-u*a,lo*scale,hi*scale])
          const extent = (i:number) => Math.max(-planes[i][2],planes[i][3])
          const r = hypot(extent(0),extent(4))
          const top = y+(box.max.y-shape.center.y)*scale
          insert({x,z,r,top,planes})
          if (rock || name==='broad_a' || name==='fir_c') {
            // Share the same roots with Summer. Leave the leafy canopy permeable.
            const padding = r+.42
            avoidance.push(new THREE.Box3(
              new THREE.Vector3(x-padding,y-.42,z-padding),
              new THREE.Vector3(x+padding,top+.42,z+padding)))
          }
        }
        return obj.matrix
      })
      const combined = new THREE.Matrix4()
      // Both detail levels use exactly the same transform and high-detail
      // collider. Repack only on a tier change, never on a camera rotation.
      const tiers = new Uint8Array(sites.length)
      function batch(node:Part, tier:number) {
        const material = node.material
        if (material.alphaTest) {
          material.alphaTest = .65
          material.alphaToCoverage = false
          material.color.setRGB(.46,.66,.31)
          material.metalness = 0
          material.roughness = 1
        }
        const inst = new THREE.InstancedMesh(node.geometry,material,sites.length)
        inst.name=name
        inst.castShadow = inst.receiveShadow = true
        group.add(inst)
        return () => {
          inst.count = 0
          for (let i=0;i<matrices.length;i++) {
            if (tiers[i]===tier) inst.setMatrixAt(inst.count++,combined.multiplyMatrices(matrices[i],node.matrixWorld))
          }
          inst.visible = inst.count>0
          inst.instanceMatrix.needsUpdate = true
          inst.computeBoundingSphere()
        }
      }
      const batches = [...parts.map(node=>batch(node,0)), ...distant.map(node=>batch(node,1))]
      function select(force=false) {
        let changed = force
        if (distant.length) for (let i=0;i<sites.length;i++) {
          const [x,z,h] = sites[i]
          const range = THREE.MathUtils.clamp(h*6,24,46) + (tiers[i] ? -3:3)
          const tier = (x-eye.x)**2 + (z-eye.z)**2 > range*range ? 1:0
          if (tier!==tiers[i]) { tiers[i]=tier; changed=true }
        }
        if (changed) for (const populate of batches) populate()
      }
      select(true)
      if (distant.length) refresh.push(select)
      renderer.shadowMap.needsUpdate = true
      window.dispatchEvent(new Event('summer:terrain-ready'))
    })
  }
  scatter('broad_a',trees)
  scatter('fir_c',firs)
  scatter('rock_c',stones)
  scatter('bush_a',bushes)
  scatter('cattails',reeds)
  return {ground, blocks, clearSite, avoidance, update, dispose() {
    disposed=true
    scene.remove(group)
    lamp.shadow.dispose()
    group.traverse(n=>{
      if (n instanceof THREE.Mesh) n.geometry.dispose()
      if (n instanceof THREE.InstancedMesh) n.dispose()
    })
    for (const m of materials) {
      for (const t of Object.values(m)) if (t instanceof THREE.Texture) t.dispose()
      m.dispose()
    }
    for (const t of [mat,grass,relief,stone]) t.dispose()
  }}
}
