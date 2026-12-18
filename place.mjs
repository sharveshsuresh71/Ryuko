// One call edits the live level once. Separate multiple actions with --.
import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'

const usage = `Usage: node place.mjs house|tower|bridge [x z] ['#rrggbb'] [cottage|brick|timber|stone|industrial]
  paint ID '#rrggbb' | move ID x z | resite ID | turn ID degrees | replace ID house|tower|bridge
  style ID cottage|brick|timber|stone|industrial
  texture ID base|walls|wood|roof fieldstone|plaster|planks|rooftiles|brick|metal|concrete|paving
  prop NAME JSON_PIECES [land|water] | reshape ID JSON_PIECES
  race sprint|slalom|circuit [count] [seconds] [radius] | race off
  @ targets the building in view. Example: node place.mjs replace @ tower -- turn @ 90`
const kinds = new Set(['house','tower','bridge'])
const styles = new Set(['cottage','brick','timber','stone','industrial'])
const color = value => /^#[\da-f]{6}$/i.test(value)
const number = value => value?.trim() && Number.isFinite(Number(value))
// Keep these horizontal clearances in sync with the runtime and action::spot.
// Distances include offset pieces, regardless of the turn of the whole prop.
const radii = new WeakMap()
function radius(kind, pieces) {
  if (kind !== 'prop') return kind === 'bridge' ? 5.55 : 4.05
  if (!Array.isArray(pieces) || !pieces.length) fail('Invalid prop geometry.')
  if (radii.has(pieces)) return radii.get(pieces)
  let r = .6
  for (const p of pieces) {
    if (!Array.isArray(p) || ![p[1],p[3],p[4],p[6]].every(Number.isFinite)) fail('Invalid prop geometry.')
    r = Math.max(r, Math.hypot(p[1],p[3]) + .5*Math.hypot(p[4],p[6]) + .28)
  }
  radii.set(pieces,r)
  return r
}
function fail(message = usage) {
  console.error(message)
  process.exit(1)
}

// In the editor the daemon runs its embedded copy with data on stdin.
// Produce a plan only. Rust owns the atomic write and the Undo receipt.
const request = process.argv[1] === 'summer-plan' ? JSON.parse(readFileSync(0,'utf8')) : null
let aim = { x: 3.6, z: -10.6, yaw: .16 }
try {
  const spot = request ? request.aim : JSON.parse(process.env.SUMMER_SKETCH_AIM || readFileSync('.summer/aim.json', 'utf8'))
  if (spot && [spot.x, spot.z, spot.yaw].every(Number.isFinite)) aim = spot
} catch (error) {
  if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error
}

const file = 'levels/main.level.json'
const original = request ? request.original : readFileSync(file, 'utf8')
const level = JSON.parse(original)
if (!level || typeof level !== 'object' || Array.isArray(level)) fail('Invalid level')
const builds = level.builds ??= []
if (!Array.isArray(builds)) fail('Invalid level builds')

function clear(x,z,r,current) {
  return builds.every(b => !b || b === current || Math.hypot(x-b.x,z-b.z) >= r+radius(b.kind,b.pieces))
}

function drySite(kind, current) {
  const site = aim.sites?.find(([x,z,yaw]) => [x,z,yaw].every(Number.isFinite) &&
    clear(x,z,radius(kind),current))
  if (!site) fail('No dry, open site nearby. Choose an explicit position.')
  return site
}

function add(kind, args) {
  const style = styles.has(args.at(-1)) ? args.pop() : undefined
  const paint = color(args.at(-1)) ? args.pop() : undefined
  if (args.length && (args.length !== 2 || !args.every(number))) fail()
  let { yaw } = aim
  let [x, z] = args.length ? args.map(Number) : [aim.x, aim.z]
  if (!args.length && kind === 'bridge' && 'bridge' in aim) {
    if (!aim.bridge) fail('No walkable bridge approach in view. Aim along an open shoreline.')
    ;[x,z,yaw] = aim.bridge
    if (!clear(x,z,radius(kind))) fail('Bridge site occupied.')
  } else if (!args.length && kind !== 'bridge' && Array.isArray(aim.sites)) {
    ;[x,z,yaw] = drySite(kind)
  } else if (!args.length) {
    if (kind === 'bridge' && aim.water) [x,z,yaw] = aim.water
    // Auto-space around the marker. Explicit coordinates always win.
    const step = radius(kind) + 5.55
    let n = 0
    while (!clear(x,z,radius(kind))) {
      if (n > builds.length * 3) fail('Specify an open location with x z.')
      const offset = (++n % 2 ? 1 : -1) * Math.ceil(n / 2) * step
      x = aim.x + offset * Math.cos(yaw)
      z = aim.z - offset * Math.sin(yaw)
    }
  }
  if (request && (Math.hypot(x,z)>100 || !clear(x,z,radius(kind))))
    fail('Position occupied or too far. Use an open site in view.')
  const build = { id:randomUUID(), kind, x, z, yaw, color:paint, style }
  builds.push(build)
  return build
}

const finishes = new Set(['fieldstone','plaster','planks','rooftiles','brick','metal','concrete','paving'])
function shape(text) {
  let parts
  try { parts = JSON.parse(text) } catch { fail('Expected a JSON array of pieces.') }
  if (!Array.isArray(parts) || !parts.length || parts.length > 96) fail('Use 1 to 96 pieces per prop.')
  for (const piece of parts) {
    if (!Array.isArray(piece) || piece.length < 8 || piece.length > 10) fail('Expected [shape,x,y,z,w,h,d,finish,yaw?,solid?].')
    const [type,x,y,z,w,h,d,finish,yaw=0,solid=true] = piece
    if (!['box','ball','cylinder','cone'].includes(type) ||
        ![x,y,z,w,h,d,yaw].every(Number.isFinite) || Math.max(Math.abs(x),Math.abs(y),Math.abs(z),w,h,d)>50 ||
        Math.min(w,h,d)<=0 || !(finishes.has(finish) || color(finish)) || typeof solid !== 'boolean') fail('Invalid piece: '+JSON.stringify(piece))
  }
  return parts
}

function race(args) {
  const [layout,count='7',seconds='0',radius='1.25'] = args
  if (layout === 'off' && args.length === 1) level.rings = false
  else {
    if (args.length>4 || !['sprint','slalom','circuit'].includes(layout) || ![count,seconds,radius].every(number) ||
        !Number.isInteger(+count) || +count<3 || +count>16 || +seconds<0 || +seconds>120 || +radius<.7 || +radius>2.5) fail(usage)
    if (level.swing) level.swing = false
    level.rings = { layout, count:+count, seconds:+seconds, radius:+radius }
  }
  return {rings:level.rings}
}

function edit([op, ...args]) {
  if (op === 'race') return race(args)
  if (op === 'prop') {
    const [name,json,anchor='land'] = args
    if (args.length>3 || !/^[a-z0-9_-]{1,48}$/i.test(name) || !['land','water'].includes(anchor)) fail(usage)
    const pieces = shape(json)
    const r = radius('prop',pieces)
    const spots = anchor === 'water' ? [aim.water,...(aim.waterSites || [])] : [aim.land,...(aim.sites || [])]
    const spot = spots.find(s => Array.isArray(s) && s.length===3 && s.every(Number.isFinite) &&
      Math.hypot(s[0],s[1])<=100 && (!aim.eye || Math.hypot(s[0]-aim.eye[0],s[1]-aim.eye[2])>=r) &&
      clear(s[0],s[1],r))
    if (!spot) fail('No free '+anchor+' in view. Ask the creator to look at a clear spot.')
    const [x,z,yaw] = spot
    const prop = {id:randomUUID(),kind:'prop',name,pieces,x,z,yaw,anchor}
    builds.push(prop)
    return prop
  }
  if (kinds.has(op)) return add(op, args)
  if (!['reshape','resite','move','turn','paint','color','replace','style','texture'].includes(op)) fail()
  const [target, value, z] = args
  const id = target === '@' ? aim.focus?.id : target === 'last' ? added : target
  if (!id) fail('Aim at a building or specify its ID.')
  const matches = builds.filter(b => b?.id === id)
  if (matches.length !== 1 || !(kinds.has(matches[0].kind) || matches[0].kind === 'prop')) fail('Expected one matching building ID.')
  const build = matches[0]
  if (build.kind === 'prop' && !['move','turn','paint','color','reshape'].includes(op)) fail('Use reshape for a custom prop.')
  if (op === 'reshape') {
    if (build.kind !== 'prop' || args.length !== 2) fail(usage)
    build.pieces = shape(value)
  } else if (op === 'resite') {
    if (args.length !== 1 || build.kind === 'bridge') fail('Use resite ID for a house or tower.')
    ;[build.x,build.z,build.yaw] = drySite(build.kind,build)
  } else if (op === 'move') {
    if (args.length !== 3 || !number(value) || !number(z)) fail()
    build.x = Number(value)
    build.z = Number(z)
  } else if (op === 'texture') {
    if (args.length !== 3 || !['base','walls','wood','roof'].includes(value) ||
        !['fieldstone','plaster','planks','rooftiles','brick','metal','concrete','paving'].includes(z)) fail()
    if (build.kind === 'bridge' && !['wood','base'].includes(value)) fail('Bridge zones are wood and base.')
    build.finishes = { ...build.finishes, [value]: z }
  } else if (args.length !== 2) fail()
  else if (op === 'turn') {
    if (!number(value) || !Number.isFinite(build.yaw ?? 0)) fail()
    build.yaw = (build.yaw ?? 0) + Number(value) % 360 * Math.PI / 180
  } else if (op === 'style') {
    if (!styles.has(value)) fail()
    build.style = value
    delete build.finishes
  } else if (op === 'replace') {
    if (!kinds.has(value)) fail()
    build.kind = value
  } else {
    if (!color(value)) fail()
    if (build.kind === 'prop') {
      for (const piece of build.pieces) piece[7] = value
    } else build.color = value
  }
  return build
}

const commands = request ? request.commands : [[]]
if (!request) for (const arg of process.argv.slice(2)) {
  if (arg === '--') commands.push([])
  else commands.at(-1).push(arg)
}
let added
const changed = [...new Set(commands.map(command => {
  const result = edit(command)
  if (kinds.has(command[0]) || command[0] === 'prop') added = result.id
  return result
}))]
const output = JSON.stringify(changed.length === 1 ? changed[0] : changed, (key,value) => key === 'pieces' ? value.length : value)
if (request) {
  console.log(JSON.stringify({level,output}))
} else {
  if (readFileSync(file, 'utf8') !== original) fail('The level changed during the edit. Retry with the latest level.')
  const temp = file + '.' + randomUUID() + '.tmp'
  writeFileSync(temp, JSON.stringify(level, null, 2) + '\n', { flag:'wx' })
  renameSync(temp, file)
  console.log(output)
}
