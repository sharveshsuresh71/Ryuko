import * as THREE from 'three'

// A look is a property of the level. Preview changes the lights themselves,
// so the same shadows, materials and mirror are visible during comparison.
const looks = [
  {id:'day', name:'Daylight', sky:'#4685ca,#bdeaff 58%,#7ca53f', glitter:0xffffff, water:0xffffff},
  {id:'sunset', name:'Afterglow', sky:'#524390,#ff8372 48%,#ffd179 60%,#77334b',
    lamp:0xffae59, power:4.2, high:0xcfb6ff, low:0xca735a, fill:1.05,
    fog:0xf8b097, near:18, far:146, glitter:0xffad6b, water:0xe69cb6},
  {id:'mist', name:'Sea mist', sky:'#86a0b6,#edf1ec 54%,#356e6a',
    lamp:0xe5edf6, power:1.25, high:0xe5f4ff, low:0x7a9692, fill:1.55,
    fog:0xccdfe0, near:7, far:74, glitter:0x718491, water:0xb7eff4},
  {id:'aurora', name:'Aurora', sky:'#160d3f,#384e9a 25%,#66edbb 54%,#12274d',
    lamp:0x91c9ff, power:1.02, high:0x91a5f6, low:0x575788, fill:.60,
    fog:0x294472, near:20, far:128, glitter:0x83caff, water:0x7076a6},
] as const

// Share the dome's drifting cloud field and clock. The lake reflection
// renders these shaders from the reflected eye, including the stars.
const skyGrade = /* glsl */`
  {
    vec3 d = normalize(p - cameraPosition);
    float h = max(.0,d.y);
    float disk = length(d - vec3(-.431,.267,-.862));
    float air = smoothstep(.0,.78,h);
    float west = exp(-1.6*disk);
    float light = dot(gl_FragColor.rgb,vec3(.21,.72,.07));
    vec3 apricot = mix(vec3(.99,.40,.20),vec3(.17,.045,.20),air);
    apricot = mix(apricot,vec3(.038,.046,.22),smoothstep(.25,1.,h));
    apricot += west * vec3(1.,.58,.16) * (1.-air);
    apricot = mix(apricot,mix(vec3(.26,.057,.14),vec3(1.,.59,.32),rim),cover*.83);
    apricot += vec3(1.,.61,.18)*exp(-9.*disk);
    apricot = mix(apricot,vec3(1.,.95,.70),1.-smoothstep(.035,.038,disk));
    vec3 pearl = mix(vec3(.60,.74,.74),vec3(.23,.36,.49),air);
    pearl += vec3(.18,.17,.15)*(light-.60)*smoothstep(.03,.4,h);
    pearl += vec3(.24,.20,.13)*exp(-5.*disk);
    vec3 night = mix(vec3(.028,.063,.17),vec3(.003,.004,.032),smoothstep(.03,.58,h));
    // Direction-space curtains, without a seam when turning through north.
    if (summerSky.w > .001) {
      float roll = sin(7.*d.x+3.*d.z+.26*time)*.081 + sin(13.*d.z+time*.12)*.032;
      float bands = fbm(vec2(d.x*5.+time*.09,d.z*6.));
      float folds = noise2d(d.xz*145.+time*.48);
      float y = h - .32 - roll - .32*(bands-.5);
      float ribbon = smoothstep(-.032,.052,y)*exp(-7.*max(.0,y));
      night += mix(vec3(.037,.67,.35),vec3(.42,.058,.66),smoothstep(.0,.23,y))
               * ribbon*(.33+.58*folds)*smoothstep(.20,.61,bands);
      vec2 uvStar = d.xz*320./(1.+h);
      vec2 cellStar = floor(uvStar);
      float lampStar = noise2d(cellStar+.5);
      vec2 localStar = fract(uvStar)-.5;
      float star = 1.-smoothstep(.01,.11+min(.21,fwidth(uvStar.x)),length(localStar));
      night += vec3(.70,.87,1.)*star*smoothstep(.974,1.,lampStar)*smoothstep(.09,.45,h);
      night = mix(night,vec3(.026,.049,.11),cover*.40);
      night += vec3(.21,.40,.74)*exp(-13.*disk);
      night = mix(night,vec3(.68,.89,1.),1.-smoothstep(.028,.03,disk));
    }
    gl_FragColor.rgb = summerSky.x*gl_FragColor.rgb + summerSky.y*apricot
                     + summerSky.z*pearl + summerSky.w*night;
  }
`
const ridgeGrade = /* glsl */`
  {
    vec3 day = gl_FragColor.rgb;
    float snowLight = smoothstep(.40,.89,day.g);
    vec3 dusk = day*vec3(.84,.32,.22) + vec3(.128,.042,.12) + vec3(.14,.068,.03)*snowLight;
    vec3 night = day*vec3(.047,.093,.22) + vec3(.006,.014,.042) + vec3(.01,.052,.08)*snowLight;
    vec3 pearl = mix(day*vec3(.48,.71,.84),vec3(.60,.74,.74),.90);
    gl_FragColor.rgb = day*summerSky.x + dusk*summerSky.y + pearl*summerSky.z + night*summerSky.w;
  }
`

function picker(mount: HTMLElement) {
  const panel = document.createElement('div')
  panel.dataset.skyPicker = ''
  panel.hidden = true
  panel.innerHTML = `
    <style>
      #app[data-direction] [data-summer-controls] footer { display:none }
      [data-sky-picker] { position:absolute; inset:0; z-index:6; pointer-events:none;
        font:500 12px/18px -apple-system,BlinkMacSystemFont,sans-serif;color:white }
      [data-sky-picker] :is(header,footer) { position:absolute; left:50%; transform:translateX(-50%);
        white-space:nowrap; display:flex; align-items:center; border-radius:18px;
        background:#100f0b99; box-shadow:inset 0 0 0 1px #ffffff25,0 4px 16px #0001;
        -webkit-backdrop-filter:blur(14px) saturate(150%); backdrop-filter:blur(14px) saturate(150%) }
      [data-sky-picker] header { top:14px; padding:4px; gap:3px }
      [data-sky-picker] span { display:flex; align-items:center; gap:6px; padding:4px 8px; border-radius:14px }
      [data-sky-picker] span[aria-current=true] { background:#fff2; box-shadow:inset 0 0 0 1px #ffffff48 }
      [data-sky-picker] span[aria-current=false] { opacity:.75 }
      [data-sky-picker] i { display:block; width:32px; height:28px; border-radius:9px; box-shadow:inset 0 0 0 1px #fff3 }
      [data-sky-picker] kbd { background:#ffffff1a; padding:0 4px; border-radius:5px;
        box-shadow:inset 0 0 0 1px #ffffff33; font:600 11px/18px -apple-system,sans-serif }
      [data-sky-picker] footer { bottom:10px; padding:2px 6px }
      @media(max-width:560px){[data-sky-picker] header span { flex-direction:column; font-size:10px; gap:2px }}
    </style>
    <header aria-label="Lighting">${looks.map(({name,sky},i)=>
      `<span><kbd>${i+1}</kbd><i style="background:linear-gradient(${sky})"></i>${name}</span>`).join('')}
    </header>
    <footer><span><kbd>V</kbd>Next</span><span><kbd>Click</kbd>Apply</span><span><kbd>Esc</kbd>Cancel</span></footer>`
  mount.appendChild(panel)
  return panel
}

export function createDirection(scene:THREE.Scene, canvas:HTMLCanvasElement) {
  const mount = canvas.parentElement!
  const panel = import.meta.hot ? picker(mount) : undefined
  const events = new AbortController()
  const weights = new THREE.Vector4(1,0,0,0)
  const patched = new Map<THREE.Mesh,()=>void>()
  let playing = false, preview = -1, saved = 0, applied = -1
  let pending = -1, deadline = 0, dirty = true

  function bindSky(name:string, grade:string, signature:string) {
    const mesh = scene.getObjectByName(name)
    if (!(mesh instanceof THREE.Mesh) || patched.has(mesh)) return
    const mat = mesh.material
    if (!(mat instanceof THREE.ShaderMaterial)) return
    const original = mat.fragmentShader
    const end = '#include <colorspace_fragment>'
    if (!original.includes(signature) || !original.includes(end)) return
    mat.uniforms.summerSky = { value:weights }
    const shader = 'uniform vec4 summerSky;\n'+original.replace(end,grade+'\n'+end)
    mat.fragmentShader = shader
    mat.needsUpdate = true
    patched.set(mesh,()=>{
      if (mat.fragmentShader !== shader) return
      mat.fragmentShader = original
      delete mat.uniforms.summerSky
      mat.needsUpdate = true
    })
  }

  function bind() {
    for (const [mesh,release] of patched) {
      if (!mesh.parent) { release(); patched.delete(mesh) }
    }
    bindSky('Clouds',skyGrade,'float cover = smoothstep')
    bindSky('High country',ridgeGrade,'vec3 mist = mix')
    bindSky('Wildflowers',`
      gl_FragColor.rgb *= summerSky.x + summerSky.y*vec3(1.,.62,.43)
         + summerSky.z*vec3(.63,.74,.81) + summerSky.w*vec3(.12,.24,.42);
    `,'vec3 paint = tint;')
    dirty = false
    applied = -1
  }

  // Keep the initial light values as the artist authored them, including
  // when a live edit swaps in a new valley.
  function lights() {
    const group = scene.getObjectByName('Valley')
    const sun = group?.children.find(l=>l instanceof THREE.DirectionalLight)
    const fill = group?.children.find(l=>l instanceof THREE.HemisphereLight)
    if (!(sun instanceof THREE.DirectionalLight && fill instanceof THREE.HemisphereLight)) return
    const daylight = { lamp:sun.color.clone(), power:sun.intensity, high:fill.color.clone(),
      low:fill.groundColor.clone(), fill:fill.intensity }
    return { group, apply(i:number) {
      const pick = looks[i]
      const mood = pick.id==='day' ? daylight : pick
      sun.color.set(mood.lamp)
      sun.intensity = mood.power
      fill.color.set(mood.high)
      fill.groundColor.set(mood.low)
      fill.intensity = mood.fill
    }}
  }
  let rig:ReturnType<typeof lights>
  let fog:THREE.Fog|undefined
  let clear:{fog:THREE.Color,near:number,far:number}|undefined
  function show(i:number) {
    if (dirty) {
      bind()
      if (!rig?.group?.parent) rig = lights()
    }
    if (scene.fog instanceof THREE.Fog && scene.fog.name!=='Water' && scene.fog!==fog) {
      fog = scene.fog
      clear = {fog:fog.color.clone(),near:fog.near,far:fog.far}
      applied = -1
    }
    if (applied===i) return
    const pick = looks[i]
    rig?.apply(i)
    const weather = pick.id === 'day' ? clear : pick
    if (fog && weather) {
      fog.color.set(weather.fog)
      fog.near = weather.near
      fog.far = weather.far
    }
    const lake = scene.getObjectByName('Lake')
    if (lake instanceof THREE.Mesh && lake.material instanceof THREE.ShaderMaterial) {
      const u = lake.material.uniforms
      u.glitterTint?.value.set(pick.glitter)
      u.lakeTint?.value.set(pick.water)
    }
    weights.set(0,0,0,0).setComponent(i,1)
    applied = i
  }

  function close() {
    if (preview < 0) return
    preview = -1
    mount.removeAttribute('data-direction')
    if (panel) panel.hidden = true
  }
  const changed = (event:{child:THREE.Object3D}) => {
    if (['Valley','Lake','Clouds','High country','Wildflowers'].includes(event.child.name)) dirty = true
  }
  scene.addEventListener('childadded',changed)
  scene.addEventListener('childremoved',changed)
  window.addEventListener('blur',close,{signal:events.signal})
  window.addEventListener('summer:walk',e=>{
    const {code,down,captured} = (e as CustomEvent).detail ?? {}
    if (captured===false || mount.hasAttribute('data-hand') || playing) return close()
    if (!down || !panel) return
    if (code==='KeyV') {
      preview = preview<0 ? (pending<0 ? saved : pending) : (preview+1)%looks.length
      mount.setAttribute('data-direction','')
      panel.hidden = false
    } else if (preview<0) return
    else if (/^Digit[1-4]$/.test(code)) preview = Number(code.slice(-1))-1
    else if (code==='MouseLeft') {
      if (preview!==saved || pending>=0) {
        pending = preview
        deadline = performance.now()+2500
        import.meta.hot?.send('summer:hand-edit',{op:'mood',mood:looks[preview].id})
      }
      return close()
    } else if (['Tab','Escape','KeyB','KeyF'].includes(code)) return close()
    else return
    panel.querySelectorAll('header span').forEach((el,n)=>el.setAttribute('aria-current',String(n===preview)))
  },{signal:events.signal})

  return {
    update(play:boolean, mood:unknown) {
      playing = play
      const next = Math.max(0,looks.findIndex(x=>x.id===mood))
      if (play || next!==saved) close()
      if (next!==saved || next===pending || performance.now()>deadline) pending = -1
      saved = next
      show(preview>=0 ? preview : pending>=0 ? pending : saved)
    },
    state:()=>looks[saved].id,
    dispose(){
      events.abort()
      scene.removeEventListener('childadded',changed)
      scene.removeEventListener('childremoved',changed)
      close()
      panel?.remove()
      if (applied>0) show(0)
      for (const release of patched.values()) release()
      patched.clear()
    },
  }
}
