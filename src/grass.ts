import * as THREE from 'three'

// One small instanced mesh for the wildflowers. Stems and petals share the same bend.
const vertex = `
  attribute vec4 root;
  attribute vec4 tilt;
  uniform float time;
  varying vec3 tint;
  varying vec2 petal;
  void main() {
    float h = position.y;
    float sway = sin(dot(root.xz,vec2(.93,.56)) - time*1.83)
        + .43*sin(dot(root.xz,vec2(-1.4,2.8)) - time*2.33);
    vec3 world = root.xyz;
    world.xz += root.w * h * (tilt.xy + vec2(.12,.035) * sway);
    world.y += root.w * h;
    vec3 right = vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
    if (position.z == 0.) {
      petal = vec2(0.);
      world += right * position.x * .005;
      tint = mix(vec3(.031,.069,.016),vec3(.12,.26,.025),h);
    } else {
      petal = position.xz;
      vec3 front = vec3(-right.z,0.,right.x);
      world += tilt.z * (right*petal.x + front*petal.y*.84);
      world.y -= tilt.z * .42 * petal.y;
      tint = tilt.w < .42 ? vec3(1.,.92,.76) : tilt.w < .83 ? vec3(1.,.65,.068) : vec3(1.,.225,.065);
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
  }
`

const fragment = `
  varying vec3 tint;
  varying vec2 petal;
  void main() {
    vec3 paint = tint;
    float d = length(petal);
    if (d > 0.) {
      float edge = .78 + .19*cos(atan(petal.y,petal.x)*7.);
      if (d > edge) discard;
      paint = mix(vec3(.95,.32,.012),paint,smoothstep(.19,.31,d));
    }
    gl_FragColor = vec4(paint,1.);
    #include <colorspace_fragment>
  }
`

export function createGrass(scene: THREE.Scene, ground: (x: number, z: number) => number) {
  const time = { value: 0 }
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide, uniforms: { time },
  })
  let seed = 32201
  const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296)
  const data: number[] = []
  for (let i = 0; i < 155; i++) {
    const radius = 2.4 + random() * 27
    const angle = random() * 2 * Math.PI
    const cx = Math.cos(angle)*radius, cz = Math.sin(angle)*radius
    const color = random()
    const count = 2 + Math.floor(random()*6)
    for (let j = 0; j < count; j++) {
      const x = cx + random() - .5, z = cz + random() - .5
      const y = ground(x,z)
      if (y < -.15 || Math.hypot(ground(x+.2,z)-y, ground(x,z+.2)-y) > .095) continue
      data.push(x,y-.06,z,.24+random()*.21, random()*.44-.14,random()*.4-.2,
        .04+.026*random(),random() < .8 ? color : random())
    }
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    -1,0,0, 1,0,0, -1,1,0, 1,1,0,
    -1,1,-1, 1,1,-1, -1,1,1, 1,1,1,
  ],3))
  g.setIndex([0,1,2, 2,1,3, 4,5,6, 6,5,7])
  const instances = new THREE.InstancedInterleavedBuffer(new Float32Array(data),8)
  g.setAttribute('root',new THREE.InterleavedBufferAttribute(instances,4,0))
  g.setAttribute('tilt',new THREE.InterleavedBufferAttribute(instances,4,4))
  g.instanceCount = data.length / 8
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(),35)
  const flowers = new THREE.Mesh(g,material)
  flowers.name = 'Wildflowers'
  scene.add(flowers)
  return {
    update(t: number) { time.value = t },
    dispose() {
      flowers.removeFromParent()
      g.dispose()
      material.dispose()
    },
  }
}
