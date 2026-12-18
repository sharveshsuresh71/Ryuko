import * as THREE from 'three'

// World Builder surfaces. Metres per repeat, mean sRGB and roughness from
// surfaces.json. RG is the tangent normal and B is relief, not normal Z.
const library = {
  fieldstone: [2,0x897f6d,.688], plaster: [2,0xd9d5d2,.548],
  planks: [2,0x7e634e,.701], rooftiles: [2.6,0x8f5232,.85],
  brick: [2,0x82614c,.937], metal: [1,0x3f3f40,.354],
  concrete: [2,0x898684,.989], paving: [1.96,0x958e83,.74],
} as const

type Finish = keyof typeof library
const zones = ['base','walls','wood','roof'] as const
export type Finishes = Partial<Record<typeof zones[number],Finish>>
const loader = new THREE.TextureLoader()
function load(name:Finish) {
  const [meters,average,roughness] = library[name]
  const response = new THREE.Vector4(1,1,1,0)
  const mean = new THREE.Color(average)
  let pending = 2
  function texture(kind:'albedo'|'shape') {
    const map = loader.load('./summer/materials/'+name+'_'+kind+'.png', () => {
      if (--pending === 0) response.set(mean.r,mean.g,mean.b,1)
    })
    if (kind === 'albedo') map.colorSpace = THREE.SRGBColorSpace
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.anisotropy = name==='planks' ? 8 : 4
    return map
  }
  // Keep some diffuse light on iron in scenes without a reflected sky.
  const metal = name === 'metal' ? .58 : 0
  const relief = metal ? .18 : name === 'plaster' ? .46 : .78
  return { albedo:texture('albedo'), shape:texture('shape'), response, meters, roughness, metal, relief }
}
const cache = new Map<Finish,ReturnType<typeof load>>()
// Shared across buildings, props and the rowboat. Meshes dispose only
// their own materials. The module owns the lifetime of the texture pair.
export function finishMaps(name:Finish) {
  const value = cache.get(name) ?? load(name)
  cache.set(name,value)
  return value
}

// Use surface() for models with authored UVs, surfaceBox() for metre-scale blocks.
export function surface(name:Finish, tint:THREE.ColorRepresentation = 0xffffff) {
  const tile = finishMaps(name)
  const m = new THREE.MeshStandardMaterial({
    color:tint, map:tile.albedo, normalMap:tile.shape, roughness:tile.roughness,
    metalness:tile.metal, normalScale:new THREE.Vector2(tile.relief,tile.relief),
  })
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>',
      THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;',
        'mapN.z = sqrt(max(.001, 1. - dot(mapN.xy,mapN.xy))); mapN.xy *= normalScale;'))
  }
  return m
}

export function surfaceBox(name:Finish, width:number, height:number, depth:number, tint?:THREE.ColorRepresentation) {
  const geometry = new THREE.BoxGeometry(width,height,depth)
  const {normal,uv} = geometry.attributes
  const repeat = library[name][0]
  for (let i=0;i<uv.count;i++) {
    const w = normal.getX(i) ? depth : width
    const h = normal.getY(i) ? depth : height
    const u = uv.getX(i)*w/repeat, v = uv.getY(i)*h/repeat
    if (name === 'planks' && h > w) uv.setXY(i,v,-u)
    else uv.setXY(i,u,v)
  }
  return new THREE.Mesh(geometry,surface(name,tint))
}

const styles:Record<string,Finish[]> = {
  cottage: ['fieldstone','plaster','planks','rooftiles'],
  brick: ['fieldstone','brick','planks','rooftiles'],
  timber: ['fieldstone','planks','planks','rooftiles'],
  stone: ['paving','fieldstone','planks','metal'],
  industrial: ['paving','concrete','metal','metal'],
}

// Only the valley has a finish picker. A custom game that imports this
// module pays for the finishes it uses. Existing meshes always call finishMaps()
// immediately, including while the optional background warmup is pending.
export function warmMaterials() {
  styles.cottage.forEach(finishMaps)
  const warm = setTimeout(() => (Object.keys(library) as Finish[]).forEach(finishMaps), 1200)
  return () => clearTimeout(warm)
}
if (import.meta.hot) import.meta.hot.dispose(() => {
  for (const {albedo,shape} of cache.values()) { albedo.dispose(); shape.dispose() }
})

// Repaint in place while the user compares looks. Keep one program and
// material per building, even when a door swings or construction is active.
type Bindings = Record<string, THREE.IUniform>
const bindings = new WeakMap<THREE.MeshStandardMaterial, Bindings>()
export function textureBuilding(material:THREE.MeshStandardMaterial, style='cottage', overrides?:Finishes, paint?:THREE.Color[]) {
  const palette = Object.hasOwn(styles,style) ? styles[style] : styles.cottage
  const surfaces = palette.map((name,i) => {
    const chosen = overrides?.[zones[i]]
    return finishMaps(chosen && Object.hasOwn(library,chosen) ? chosen : name)
  })
  Object.assign(material,{ summerTextures:surfaces.flatMap(({albedo,shape})=>[albedo,shape]) })
  const uniforms = bindings.get(material) ?? {}
  const bind = (name:string,value:unknown) => {
    if (uniforms[name]) uniforms[name].value = value
    else uniforms[name] = { value }
  }
  bind('finishPaint',paint ?? Array.from({length:9},()=>new THREE.Color()))
  bind('finishMeters',surfaces.map(tile=>tile.meters))
  surfaces.forEach((tile,i) => {
    bind('base'+i,tile.albedo)
    bind('relief'+i,tile.shape)
    bind('average'+i,tile.response)
    const natural = overrides?.[zones[i]] ? .75 : [ .33,.34,.08,.05 ][i]
    bind('tile'+i,new THREE.Vector4(tile.roughness,tile.metal,tile.relief,natural))
  })
  if (bindings.has(material)) return
  bindings.set(material,uniforms)
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    let declarations = '', sample = ''
    zones.forEach((_,i) => {
      declarations += `uniform sampler2D base${i}, relief${i};
        uniform vec4 average${i}, tile${i};\n`
      sample += `if (abs(vFinish - ${i+1}.) < .5) {
        vec4 info = average${i}, tile = tile${i};
        vec3 texel = texture2D(base${i}, vMeters).rgb;
        vec3 shape = texture2D(relief${i}, vMeters).rgb;
        vec3 detail = clamp(texel / info.rgb, vec3(.09), vec3(2.9));
        vec3 painted = diffuseColor.rgb * detail;
        vec3 color = mix(painted, texel, tile.w);
        float relief = (shape.b-.5)*tile.z;
        diffuseColor.rgb = mix(diffuseColor.rgb, color*(.98+.3*relief), info.w);
        grain = (shape.rg * 2.-1.) * tile.z * info.w;
        finishRoughness = clamp(tile.x-.16*relief,.26,1.);
        finishMetal = tile.y;
      }\n`
    })
    const varyings = 'varying vec2 vMeters; varying float vFinish;\n'
    shader.vertexShader = `
      attribute vec3 finishUv;
      attribute vec2 finishStyle;
      uniform vec3 finishPaint[9];
      uniform float finishMeters[4];
    ` + varyings + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vColor.rgb *= finishPaint[int(finishStyle.y)];
      vFinish = finishStyle.x;
      vMeters = finishUv.xy;
      if (vFinish >= 1. && vFinish <= 4.) {
        float repeatSize = finishMeters[int(vFinish)-1];
        vMeters /= repeatSize;
        // Wrap each drum with an integer number of tiles, including after a restyle.
        if (finishUv.z > 0.) vMeters.x = finishUv.x * max(1.,floor(finishUv.z/repeatSize+.5));
      }
    `)
    shader.fragmentShader = declarations + varyings + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 grain = vec2(0.);
        float finishRoughness = roughness, finishMetal = metalness;
        ${sample}
        // The woven rug uses local metres. Fade yarn finer than a pixel.
        if (vFinish > 4.5) {
          vec2 p = vMeters + vec2(0.,.08);
          float edge = max(abs(p.x)/1.08,abs(p.y)/.89);
          vec2 loom = abs(fract(p*vec2(4.,5.))-.5);
          float thread = 1.-smoothstep(.037,.07,abs(loom.x+loom.y-.48));
          float visibleThread = 1.-smoothstep(.004,.018,max(fwidth(p.x),fwidth(p.y)));
          float yarn = sin(p.y*830.)*sin(p.x*490.)*(1.-smoothstep(.001,.006,fwidth(p.y)));
          diffuseColor.rgb *= 1.+.09*yarn+.29*thread*visibleThread;
          if (edge > .74 && edge < .86) diffuseColor.rgb *= vec3(.36,.68,.8);
          finishRoughness = .97;
        }
      `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = finishRoughness;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = finishMetal;')
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
        vec3 right = cross(dy,normal), up = cross(normal,dx);
        vec2 ux = dFdx(vMeters), uy = dFdy(vMeters);
        vec3 t = right*ux.x + up*uy.x, b = right*ux.y + up*uy.y;
        float strength = inversesqrt(max(1.e-14, max(dot(t,t),dot(b,b))));
        normal = normalize(normal + strength*(t*grain.x+b*grain.y));
      `)
  }
}
