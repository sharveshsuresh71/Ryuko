import * as THREE from 'three'

// The sky, clouds and two ridges share one small tile of seeded noise.
function weather() {
  let seed = 59304
  const samples = new Uint8Array(256 * 256)
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    samples[i] = seed >>> 24
  }
  const tile = new THREE.DataTexture(samples, 256, 256, THREE.RedFormat)
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping
  tile.magFilter = tile.minFilter = THREE.LinearFilter
  tile.needsUpdate = true

  function noise(x: number, z: number) {
    const i = Math.floor(x), j = Math.floor(z)
    const a = i & 255, b = (i+1) & 255, c = (j & 255) << 8, d = ((j+1) & 255) << 8
    let u = x - i, v = z - j
    u = u*u*(3-2*u)
    v = v*v*(3-2*v)
    const lo = samples[a+c] + u * (samples[b+c] - samples[a+c])
    const hi = samples[a+d] + u * (samples[b+d] - samples[a+d])
    return (lo + v*(hi-lo)) / 127.5 - 1
  }
  return { tile, noise }
}

function terrain(noise: (x: number,z: number) => number) {
  // The second ridge rises behind the first. Using a ring keeps the same
  // density along every horizon and leaves the playable ground free.
  const sides = 896, rows = 82
  const geometry = new THREE.BufferGeometry()
  const points = new Float32Array(sides*(rows+1)*3)
  const faces = new Uint32Array(sides*rows*6)
  const { cos, sin, abs, max, min, exp } = Math
  for (let i=0; i<sides; i++) {
    const a = i*Math.PI*2/sides
    const dx = sin(a), dz = -cos(a)
    const high = .86 + .14*cos(a*3) - abs(sin(5*a-.42 + .46*sin(a*9))) * .38
    const profile = 1 + .21*sin(7*a-.6) + .14*sin(18*a)
    for (let row=0; row<=rows; row++) {
      const r = 175 + 3.55*row
      const x = dx*r, z = dz*r
      const u = x + noise(x*.014,z*.014)*11
      const v = z + noise(z*.011,x*.011)*14
      let relief = 0
      for (let k=0, f=.016, amp=1; k<5; k++, f*=2.14, amp*=.48) {
        relief += (.39 - abs(noise(u*f+3.6*k,v*f+37))) * amp
      }
      const foothill = 36*profile*exp(-(((r-246)/45)**2))
      const peak = 122*high*exp(-(((r-368)/61)**2))
      const rise = min(1,row/10)
      const y = (max(foothill, peak) * (1 + relief*.41) + relief*14) * rise - 8*(1-rise) - 48*max(0,1-row*.5)
      const n = i*(rows+1)+row
      points[n*3] = x
      points[n*3+1] = y
      points[n*3+2] = z
      if (row === rows) continue
      const j = ((i+1)%sides)*(rows+1)+row
      const t = (i*rows+row)*6
      faces[t] = n
      faces[t+1] = j
      faces[t+2] = j+1
      faces[t+3] = j+1
      faces[t+4] = n+1
      faces[t+5] = n
    }
  }
  geometry.setAttribute('position',new THREE.BufferAttribute(points,3))
  geometry.setIndex(new THREE.BufferAttribute(faces,1))
  geometry.computeVertexNormals()
  return geometry
}

const vertexShader = `
  varying vec3 p;
  varying vec3 n;
  void main() {
    p = (modelMatrix * vec4(position, 1.)).xyz;
    n = normal;
    gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
  }
`

const atmosphere = `
  varying vec3 p;
  varying vec3 n;
  uniform sampler2D field;
  uniform float time;
  const vec3 sun = vec3(-.431,.267,-.862);
  float noise2d(vec2 q) {
    return texture2D(field,q/256.).r;
  }
  float fbm(vec2 q) {
    const mat2 rot = mat2(1.61,1.22,-1.22,1.61);
    float value = 0.;
    float weight = .515;
    for (int i=0;i<5;i++) {
      value += noise2d(q)*weight;
      weight *= .5;
      q = rot*q;
    }
    return value;
  }
`

const sky = atmosphere + `
  void main() {
    vec3 ray = normalize(p-cameraPosition);
    float altitude = max(.001,ray.y);
    float s = length(ray-sun);
    vec3 c = mix(vec3(.68,.84,.94),vec3(.04,.265,.59),1.-exp(-3.22*altitude));
    c = mix(c,vec3(.018,.13,.37),smoothstep(.27,1.,altitude));
    c += vec3(1.,.73,.42)*(.17*exp(-1.9*s) + .26*exp(-5.5*s));
    vec2 q = ray.xz*3.4/(altitude+.11) + vec2(time*.018+3.7,18.6);
    float density = fbm(q);
    float rim = smoothstep(.44,.68,fbm(q+sun.xz*.22));
    float cover = smoothstep(.48,.59,density)*smoothstep(.0,.19,altitude);
    vec3 cloud = mix(vec3(.40,.54,.64),vec3(1.,.989,.947),rim);
    cloud += .17*exp(-3.*s);
    c = mix(c,cloud,cover);
    c += vec3(1.,.91,.58)*(.61*exp(-11.*s)+.63*exp(-56.*s));
    c = mix(c,vec3(1.,1.,.95),1.-smoothstep(.026,.028,s));
    gl_FragColor = vec4(c,1.);
    #include <colorspace_fragment>
  }
`

const crags = atmosphere + `
  void main() {
    float range = length(p-cameraPosition);
    float slope = normalize(n).y;
    float rough = fbm(p.xz*.081 + p.y*.027);
    float grain = noise2d(p.xz*1.34);
    vec3 normal = normalize(n + vec3(rough-.5,grain*.15-.1,noise2d(p.xz*.25)-.5)*.53);
    float facing = dot(normal,sun);
    float full = smoothstep(-.34,.29,facing);
    float ridge = fbm(vec2(p.x+p.z*.37,p.y*5.+p.x*.51)*.17);
    float forest = smoothstep(.33,.71,rough + (grain-.5)*.18);
    vec3 meadow = mix(vec3(.212,.265,.076),vec3(.029,.082,.032),forest);
    vec3 stone = mix(vec3(.13,.122,.106),vec3(.39,.33,.278),ridge);
    float grass = smoothstep(.40,.74,slope + (rough-.5)*.8) *
      (1.-smoothstep(29.,58.,p.y+(rough-.5)*24.));
    vec3 albedo = mix(stone,meadow,grass);
    float line = p.y - (68. + facing*5.) + (rough-.5)*43. + (slope-.6)*31.;
    float snow = smoothstep(-2.,7.,line);
    albedo = mix(albedo,vec3(1.,.983,.96),snow);
    vec3 ambient = vec3(.17,.26,.40) * (.42 + .58*slope);
    vec3 light = ambient + vec3(1.,.89,.68)*full*(.47 + 1.21*max(0.,facing));
    vec3 color = albedo * light * (.86 + .26*grain);
    float haze = mix(.042,.36,smoothstep(182.,437.,range)) + .09*(1.-smoothstep(0.,37.,p.y));
    vec3 mist = mix(vec3(.39,.58,.85),vec3(.96,.85,.71),
                    pow(max(0.,dot(normalize(p-cameraPosition),sun)),11.));
    gl_FragColor = vec4(mix(color,mist,haze),1.);
    #include <colorspace_fragment>
  }
`

export function createMountains(scene: THREE.Scene) {
  const { tile, noise } = weather()
  const time = { value: 0 }
  function shader(fragmentShader: string) {
    return new THREE.ShaderMaterial({
      uniforms: { field:{ value: tile }, time },
      vertexShader, fragmentShader,
    })
  }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900,36,18),shader(sky))
  dome.material.side = THREE.BackSide
  dome.material.depthWrite = false
  dome.renderOrder = 5
  dome.name = 'Clouds'
  const mountains = new THREE.Mesh(terrain(noise),shader(crags))
  mountains.name = 'High country'
  scene.add(dome,mountains)
  return {
    update(t:number) { time.value = t },
    dispose() {
      scene.remove(dome,mountains)
      for(const part of [dome,mountains]) {
        part.geometry.dispose()
        part.material.dispose()
      }
      tile.dispose()
    }
  }
}
