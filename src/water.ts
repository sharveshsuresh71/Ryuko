import * as THREE from 'three'

const level = -.75

// Draw the sky and the far bank from a second eye below the lake.
// Call update after moving the camera and before drawing the main view.
export function createWater(scene: THREE.Scene, renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
  const mirror = new THREE.PerspectiveCamera()
  const target = new THREE.WebGLRenderTarget(640, 384, {
    type: renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType,
  })
  const projected = new THREE.Matrix4()
  const clock = { value: 0 }
  const splash = { value: new THREE.Vector3(0, 0, -100) }
  const wake = { value: 0 }
  const material = new THREE.ShaderMaterial({
    uniforms: {
      glitterTint:{value:new THREE.Color(0xffffff)}, lakeTint:{value:new THREE.Color(0xffffff)},
      clock, splash, wake, image: { value: target.texture }, projected: { value: projected },
    },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */`
      uniform mat4 projected;
      varying vec4 reflected;
      varying vec3 world;
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.);
        world = p.xyz;
        reflected = projected * p;
        gl_Position = projectionMatrix * viewMatrix * p;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec4 reflected;
      varying vec3 world;
      uniform sampler2D image;
      uniform float clock, wake;
      uniform vec3 splash, glitterTint, lakeTint;
      vec2 hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.xx + q.yz) * q.zy) * 2. - 1.;
      }
      vec2 breeze(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f *= f * (3. - 2. * f);
        return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
                   mix(hash(i + vec2(0,1)), hash(i + 1.), f.x), f.y);
      }
      void main() {
        vec2 p = world.xz;
        vec3 eye = normalize(cameraPosition - world);
        vec3 sun = normalize(vec3(-.5, .31, -1.));
        vec2 drift = vec2(.19, .05) * clock;
        mat2 wind = mat2(.94, -.342, .342, .94);
        vec2 swell = breeze((p - drift) * vec2(.95, 2.6));
        vec2 chop = breeze(wind * (p + drift.yx) * vec2(3.4, 7.) + swell * .42);
        vec2 fine = breeze((p - drift * .42) * vec2(8., 21.) + chop * .51);
        float detail = 1. - smoothstep(.055, .46, length(fwidth(p)));
        vec2 slope = swell * .034 + chop * .038 + fine * .047 * detail;
        // Rings travel away from where the eye crossed the surface.
        float age = clock - splash.z;
        vec2 fromCenter = p - splash.xy;
        float radius = length(fromCenter);
        float phase = radius - 2.3 * age;
        float ring = (1. - smoothstep(.0,.88,abs(phase))) * (1. - smoothstep(.0,2.1,age));
        slope += .14 * cos(phase * 21.) * ring * fromCenter / max(radius,.01);
        vec2 delta = p - cameraPosition.xz;
        float r = length(delta);
        slope += wake * delta * (.04 * sin(18.*r - 8.*clock) * (1.-smoothstep(.24,1.8,r)) / max(.01,r));
        vec3 normal = normalize(vec3(slope.x, 1., slope.y));

        if (!gl_FrontFacing) {
          // Snell's window lets skylight through a cone around the zenith.
          // Beyond that cone the underside becomes a moving silver mirror.
          float mu = clamp(dot(-eye, normal), 0., 1.);
          float windowLight = smoothstep(.635,.714,mu);
          vec3 light = refract(-sun,normal,.75);
          float glint = max(0.,dot(light,eye));
          vec3 deep = vec3(.004,.067,.092);
          vec3 silver = mix(deep,vec3(.087,.39,.36),clamp(mu+.26*chop.y,0.,1.));
          vec3 sky = mix(vec3(.10,.53,.59),vec3(.49,.89,.82),mu);
          vec3 glow = vec3(1.,.93,.65) * (pow(glint,22.)*.42 + pow(glint,850.)*1.35);
          vec3 lightField = mix(silver,sky + glow,windowLight);
          float distanceFade = exp(-length(cameraPosition-world)*.055);
          gl_FragColor = vec4(mix(deep,lightField,distanceFade),1.-.26*windowLight);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }

        vec2 uv = reflected.xy * (.5 / max(.001, reflected.w)) + .5;
        vec2 offset = (viewMatrix * vec4(slope.x, 0., slope.y, 0.)).xy;
        vec3 reflection = texture2D(image, uv + vec2(offset.x * .09, slope.y * .17)).rgb;
        float fresnel = pow(1. - clamp(dot(eye, normal), 0., 1.), 5.);
        float rim = length((p + vec2(14., 20.)) / vec2(24., 13.));
        float shallow = smoothstep(.68, 1., rim);
        vec3 lake = mix(vec3(.002, .016, .041), vec3(.012, .163, .12), shallow);
        vec3 color = mix(lake*lakeTint, reflection * vec3(.64, .77, .94), .18 + fresnel * .64);

        // A broad golden reflection punctuated by small, independent highlights.
        float facing = max(dot(reflect(-eye, normal), sun), 0.);
        float glitter = smoothstep(.935, 1.18, abs(fine.x) + abs(chop.x) * .29);
        float gleam = pow(facing, 36.) * .11 + pow(facing, 2500.) * .68;
        gleam += glitter * (.16 + 1.85 * pow(facing, 14.));
        color += glitterTint * vec3(1., .82, .48) * gleam;
        color += vec3(.36,.55,.45) * ring * smoothstep(.64,1.,sin(phase*24.+2.*chop.x));
        gl_FragColor = vec4(color, min(1., mix(.99, .81, shallow) + gleam));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const lake = new THREE.Mesh(new THREE.PlaneGeometry(56, 34), material)
  lake.name = 'Lake'
  lake.rotation.x = -Math.PI / 2
  lake.position.set(-14, level, -20)
  scene.add(lake)

  const dive = underwater(scene,clock,splash)
  const eye = new THREE.Vector3()
  let lastWet = false, lastFrame = -1
  const lastView = new THREE.Matrix4()
  const previousEye = new THREE.Vector3()
  const previousAxis = new THREE.Vector3()
  const clipSpace = new THREE.Matrix4()
  const lakeBounds = new THREE.Box3().setFromObject(lake)
  const lastProjection = new THREE.Matrix4()
  const bank = new THREE.Plane()
  const clip = new THREE.Vector4()
  const corner = new THREE.Vector4()
  const ahead = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  const screen = new THREE.Frustum()
  let last = -Infinity
  function update(t: number) {
    clock.value = t
    camera.updateWorldMatrix(true, false)
    const oldX = eye.x, oldZ = eye.z
    eye.setFromMatrixPosition(camera.matrixWorld)
    const dt = Math.max(.001,t-lastFrame)
    const speed = Math.hypot(eye.x-oldX,eye.z-oldZ)/dt
    const depth = level - eye.y
    const near = lake.visible && Math.abs(eye.x+14)<28 && Math.abs(eye.z+20)<17
    const wet = near && depth>0
    if (near && lastWet !== wet && lastFrame >= 0 && speed < 30) splash.value.set(eye.x,eye.z,t)
    const moving = near && depth > -.56 && depth < .7 && speed < 30
    wake.value = THREE.MathUtils.damp(wake.value,moving ? Math.min(speed*.42,1) : 0,4,dt)
    lastFrame = t
    lastWet = wet
    dive.update(wet ? depth : 0)
    // No extra reflection pass below the surface.
    if (!lake.visible || wet) {
      last = -Infinity
      return
    }
    // The ripples, wake and diving effects still advance every frame. Only
    // the second scene render is sampled, using its own matching UV matrix.
    const view = camera.matrixWorld, projection = camera.projectionMatrix
    if (t>=last && !renderer.shadowMap.needsUpdate && lastProjection.equals(projection)) {
      const age = t-last
      if (age < .2 && lastView.equals(view)) return
      if (age < 1/30-.001 && eye.distanceToSquared(previousEye)<1 &&
          ahead.setFromMatrixColumn(view,2).dot(previousAxis)>.993) return
    }
    screen.setFromProjectionMatrix(clipSpace.multiplyMatrices(projection, camera.matrixWorldInverse))
    if (!screen.intersectsBox(lakeBounds)) return
    mirror.position.copy(eye)
    mirror.position.y = 2 * level - mirror.position.y
    mirror.up.setFromMatrixColumn(view, 1).reflect(up).negate()
    ahead.setFromMatrixColumn(view, 2).negate().reflect(up)
    mirror.lookAt(ahead.add(mirror.position))
    mirror.updateMatrixWorld()
    mirror.layers.mask = camera.layers.mask
    mirror.near = camera.near
    mirror.far = camera.far
    mirror.projectionMatrix.copy(projection)

    // Make the lake plane the mirror camera's near plane to hide the lake bed.
    bank.set(up, -level).applyMatrix4(mirror.matrixWorldInverse)
    clip.set(bank.normal.x, bank.normal.y, bank.normal.z, bank.constant)
    corner.set(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(camera.projectionMatrixInverse)
    const span = clip.dot(corner)
    if (span <= .0001) return
    clip.multiplyScalar(2 / span)
    const m = mirror.projectionMatrix.elements
    m[2] = clip.x
    m[6] = clip.y
    m[10] = clip.z + 1
    m[14] = clip.w
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()

    const previous = renderer.getRenderTarget()
    const shadows = renderer.shadowMap.autoUpdate
    lake.visible = false
    renderer.shadowMap.autoUpdate = false
    try {
      renderer.setRenderTarget(target)
      if (!renderer.autoClear) renderer.clear()
      renderer.render(scene, mirror)
      lastView.copy(view)
      lastProjection.copy(projection)
      previousEye.copy(eye)
      previousAxis.setFromMatrixColumn(view,2)
      projected.multiplyMatrices(projection,mirror.matrixWorldInverse)
      last = t
    } finally {
      renderer.setRenderTarget(previous)
      renderer.shadowMap.autoUpdate = shadows
      lake.visible = true
    }
  }
  return {
    level,
    update,
    dispose() {
      dive.dispose()
      scene.remove(lake)
      lake.geometry.dispose()
      material.dispose()
      target.dispose()
    },
  }
}

// One set of effects per lake. The caustic pattern borrows Meadow's mesh so
// its light follows the exact slope of the bed, including terrain edits.
function underwater(scene: THREE.Scene, clock: {value:number}, splash: {value:THREE.Vector3}) {
  const group = new THREE.Group()
  group.name = 'Lake light'
  group.visible = false
  scene.add(group)
  const uniforms = {clock, splash, surfaceY:{value:level}}
  const additive = {uniforms, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending}
  const waterFog = new THREE.Fog(0x19787d, .2, 20)
  waterFog.name = 'Water'
  const turquoise = new THREE.Color(0x19787d), indigo = new THREE.Color(0x06304e)
  let air: THREE.Scene['fog'] = null

  const caustics = new THREE.ShaderMaterial({
    ...additive,
    polygonOffset:true, polygonOffsetUnits:-1, polygonOffsetFactor:-1,
    vertexShader: /* glsl */`
      varying vec3 p;
      void main() {
        p = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 p;
      uniform float clock, surfaceY;
      void main() {
        float depth = surfaceY-p.y;
        float d = length(cameraPosition-p);
        vec2 q = p.xz - depth*vec2(.44,.87);
        float t = clock*.57;
        q = q*3.1 + vec2(sin(2.4*q.y+t),cos(1.8*q.x+t))*1.1;
        q += .53*sin(1.72*q.yx + vec2(t,-t));
        float field = sin(q.x+sin(t)) + cos(q.y+1.5*sin(.8*t)) + .51*sin(q.x-q.y+t);
        float line = 1. - smoothstep(.0,.29+fwidth(field),abs(field));
        if (depth<0. || d>18.) discard;
        float fade = (1.-smoothstep(6.,18.,d)) * exp(-depth*.18);
        gl_FragColor = vec4(.46,.95,.87,line*line*fade*.48);
      }
    `,
  })
  let bed: THREE.Mesh | undefined
  const shafts = new THREE.ShaderMaterial({
    ...additive,
    vertexShader: /* glsl */`
      varying vec3 p;
      varying vec3 n;
      varying float phase;
      uniform float clock, surfaceY;
      void main() {
        p = (instanceMatrix*vec4(position,1.)).xyz;
        phase = instanceMatrix[3].x;
        float h = surfaceY - p.y;
        p.xz += vec2(.44,.87)*h + .2*sin(clock*.35+phase);
        n = vec3(normal.x,.44*normal.x+.87*normal.z,normal.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float surfaceY, clock;
      varying vec3 p;
      varying vec3 n;
      varying float phase;
      void main() {
        float depth = surfaceY - p.y;
        vec3 v = cameraPosition-p;
        float d = length(v);
        float edge = max(0.,dot(normalize(n),normalize(v)));
        float mask = smoothstep(.0,.3,depth)*(1.-smoothstep(1.,9.,depth))
          * smoothstep(.0,1.,d)*(1.-smoothstep(7.,18.,d));
        gl_FragColor = vec4(.51,.93,.81,edge*edge*mask*(.093+.044*sin(clock*.59+phase)));
      }
    `,
  })
  const light = new THREE.InstancedMesh(new THREE.CylinderGeometry(.48,1.05,10,12,1,true),shafts,48)
  let seed = 145
  const rand = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const transform = new THREE.Matrix4()
  for (let i=0;i<light.count;i++) {
    const angle = rand()*Math.PI*2, r = Math.sqrt(rand())
    const width = .25+rand()*1.25
    light.setMatrixAt(i,transform.makeScale(width,1,width)
      .setPosition(-15+22*r*Math.cos(angle),level-5,-23+12*r*Math.sin(angle)))
  }
  light.frustumCulled = false
  group.add(light)

  const plankton = new THREE.BufferGeometry()
  const offsets = new Float32Array(720*3)
  for (let i=0;i<offsets.length;i++) offsets[i] = rand()
  plankton.setAttribute('position',new THREE.BufferAttribute(offsets,3))
  const motes = new THREE.ShaderMaterial({
    ...additive,
    vertexShader: /* glsl */`
      uniform float clock, surfaceY;
      uniform vec3 splash;
      varying float alpha;
      varying float bubble;
      void main() {
        float age = clock-splash.z;
        bubble = step(.9,position.z);
        vec3 p;
        float size;
        if (bubble>.5) {
          // A short trail of bubbles rises from the diver's entry point.
          float angle = position.z*628.;
          p = vec3(splash.x,surfaceY-1.9*position.y+age*(.72+.6*position.x),splash.y);
          p.xz += vec2(cos(angle),sin(angle))*(.24+position.x*.58+age*.18);
          size = 13.+16.*position.x;
          alpha = .63*(1.-smoothstep(.75,1.9,age));
        } else {
          // A repeating world-space volume stays dense as the camera swims.
          p = position*14. + vec3(.16*sin(clock*.5+position.y*50.),clock*.08,clock*.047);
          p = cameraPosition + mod(p-cameraPosition+7.,14.)-7.;
          size = 5.+7.*position.x;
          alpha = .44+.25*sin(position.x*123.+clock);
        }
        vec4 eye = viewMatrix*vec4(p,1.);
        float d = length(eye.xyz);
        alpha *= smoothstep(.12,.8,d)*(1.-smoothstep(4.,7.,d))*smoothstep(.0,.18,surfaceY-p.y);
        gl_Position = projectionMatrix*eye;
        gl_PointSize = clamp(size/max(.2,-eye.z),1.,18.);
      }
    `,
    fragmentShader: /* glsl */`
      varying float alpha;
      varying float bubble;
      void main() {
        float r = length(gl_PointCoord-.5);
        float soft = 1.-smoothstep(.0,.48,r);
        float ring = 1.-smoothstep(.0,.12,abs(r-.34));
        gl_FragColor = vec4(.64,.97,.9,alpha*mix(soft,ring,bubble));
      }
    `,
  })
  const particles = new THREE.Points(plankton,motes)
  particles.frustumCulled = false
  group.add(particles)

  function update(depth:number) {
    if (depth<=0) {
      if (scene.fog === waterFog) scene.fog = air
      group.visible = false
      return
    }
    if (scene.fog !== waterFog) air = scene.fog
    scene.fog = waterFog
    waterFog.color.copy(turquoise).lerp(indigo,Math.min(1,depth/7.2))
    waterFog.far = Math.max(10,20-depth*1.65)
    group.visible = true
    const floor = scene.getObjectByName('Meadow')
    if (floor instanceof THREE.Mesh) {
      if (!bed) {
        bed = new THREE.Mesh(floor.geometry,caustics)
        group.add(bed)
      }
      bed.geometry = floor.geometry
      bed.visible = floor.visible
    } else if (bed) bed.visible = false
  }
  return {update, dispose() {
    update(0)
    group.removeFromParent()
    light.dispose()
    light.geometry.dispose()
    plankton.dispose()
    for (const material of [caustics,shafts,motes]) material.dispose()
  }}
}
