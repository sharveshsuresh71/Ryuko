import { sketchProfile } from './profile-store'
import type { Plugin } from 'vite'
import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync, lstatSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'

// Only bridge the part key, optional level ID and hit point, never mesh
// names or arbitrary scene userData from the game.
function readFocus(value: unknown) {
  if (!value || typeof value !== 'object') return
  const {part,id,point} = value as Record<string,unknown>
  if (typeof part !== 'string' || !/^[a-zA-Z0-9_-]{1,40}$/.test(part)) return
  if (id !== undefined && (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id))) return
  if (!Array.isArray(point) || point.length !== 3 ||
      !point.every(n => Number.isFinite(n) && Math.abs(n) < 10000)) return
  return {part,id,point}
}

function validSite(v:unknown): v is [number,number,number] {
  return Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) &&
    Math.hypot(v[0],v[1])<=105 && Math.abs(v[2])<=Math.PI*2
}

// The scene can change after a preview. Recheck the same footprint the
// live planner used before accepting a hand placement.
function clearance(build:{kind:string,pieces?:unknown[]}) {
  if (build.kind!=='prop') return build.kind==='bridge' ? 5.55 : 4.05
  if (!Array.isArray(build.pieces) || !build.pieces.length) throw Error()
  let radius = .6
  for (const p of build.pieces) {
    if (!Array.isArray(p) || ![p[1],p[3],p[4],p[6]].every(Number.isFinite)) throw Error()
    radius = Math.max(radius,Math.hypot(p[1],p[3])+.5*Math.hypot(p[4],p[6])+.28)
  }
  return radius
}

// Hand edits use the same level and watcher as chat. Undo only the exact
// revision this client wrote, never a later change from a person or agent.
function handEdits(root:string) {
  const path = resolve(root,'levels/main.level.json')
  const histories = new WeakMap<object, {before:string, after:string}[]>()
  function read() {
    if (realpathSync(path) !== resolve(realpathSync(root),'levels/main.level.json')) throw Error()
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.size > 1024*1024) throw Error()
    return readFileSync(path,'utf8')
  }
  return (message:unknown,client:object) => {
    if (!message || typeof message !== 'object') throw Error()
    const {op,id,kind,x,z,yaw,style,mood} = message as Record<string,unknown>
    const stack = histories.get(client) ?? []
    const before = read()
    const level = JSON.parse(before)
    const builds = level.builds ??= []
    if (!Array.isArray(builds)) throw Error()
    let after:string, notice:string
    if (op === 'undo') {
      const undo = stack.at(-1)
      if (!undo || before !== undo.after) return {text:'No hand edit to undo', canUndo:false}
      after = undo.before
      notice = 'Undone'
    } else {
      if (op !== 'mood' && (typeof style !== 'string' || !['cottage','timber','stone','industrial','brick'].includes(style))) throw Error()
      if (op === 'mood') {
        if (typeof mood !== 'string' || !['day','sunset','mist','aurora'].includes(mood)) throw Error()
        level.mood = mood
        notice = 'Light changed'
      } else if (op === 'place') {
        if (typeof kind !== 'string' || !['house','bridge','tower'].includes(kind) ||
            typeof x!=='number' || typeof z!=='number' || typeof yaw!=='number' ||
            ![x,z,yaw].every(Number.isFinite) || Math.hypot(x,z)>105 || Math.abs(yaw)>64) throw Error()
        const radius = clearance({kind})
        if (builds.some(b => b && Math.hypot(x-b.x,z-b.z) < radius+clearance(b)))
          return { text:'That spot is occupied' }
        builds.push({id:randomUUID(),kind,x,z,yaw,style})
        notice = 'Placed'
      } else if (op === 'finish' && typeof id==='string') {
        const item = builds.find(b=>b?.id===id)
        if (!item || !['house','bridge','tower'].includes(item.kind)) throw Error()
        item.style = style
        delete item.finishes
        notice = 'Finish applied'
      } else throw Error()
      after = JSON.stringify(level,null,2)+'\n'
      if (after === before) return {text:'Already applied',canUndo:!!stack.length}
    }
    const tmp = path+'.'+randomUUID()+'.tmp'
    if (read() !== before) return {text:'The scene changed. Try again.'}
    writeFileSync(tmp,after,{flag:'wx'})
    renameSync(tmp,path)
    if (op==='undo') stack.pop()
    else {
      stack.push({before,after})
      if (stack.length>16) stack.shift()
    }
    histories.set(client,stack)
    const canUndo = stack.at(-1)?.after === after
    return {text:notice, canUndo}
  }
}

// A local target for place.mjs and chat. Nothing here ships in a game export.
export function aimPlugin(): Plugin {
  let initialProfile: (() => string) | undefined
  return {
    name: 'summer-point', apply: 'serve',
    // Three and its addons are native ES modules. Discovering a new addon
    // during a live edit must not invalidate Vite's prebundle and reload the page.
    config() {
      return {
        optimizeDeps: { exclude: ['three'] },
        server: { watch: { ignored: ['**/.summer/cache/**'] } }
      }
    },
    // If main imports a file the agent has not saved yet, Vite temporarily
    // drops the entry's self-accept boundary. Retry that module when the
    // missing file arrives, without navigating away from the last good world.
    hotUpdate({ modules, timestamp }) {
      if (this.environment.name !== 'client') return
      const entry = modules.find(mod => mod.url === '/src/main.ts' && mod.isSelfAccepting === false)
      if (!entry) return
      for (const mod of modules) this.environment.moduleGraph.invalidateModule(mod, new Set(), timestamp, true)
      this.environment.hot.send({
        type: 'update',
        updates: [{type:'js-update', path:entry.url, acceptedPath:entry.url, timestamp}],
      })
      return []
    },
    transformIndexHtml() {
      if (!initialProfile) return []
      return [{tag:'meta',attrs:{name:'summer-sketch-profile',content:initialProfile()}}]
    },
    configureServer(server) {
      initialProfile = sketchProfile(server)
      const dir = resolve(server.config.root, '.summer')
      const handEdit = handEdits(server.config.root)
      server.ws.on('summer:hand-edit', (message, client) => {
        try { client.send('summer:hand-result',handEdit(message,client)) }
        catch { client.send('summer:hand-result',{text:'Couldn’t save. Your level is unchanged.'}) }
      })
      server.ws.on('summer:edit-frame', data => {
        const {kind,ms} = data ?? {}
        if (!['level','code','texture'].includes(kind) || !Number.isSafeInteger(ms) || ms < 0) return
        server.config.logger.info('[sketch] first edit ' + kind + ' at ' + ms + ' ms')
      })
      server.ws.on('summer:aim', (data, client) => {
        const {x,z,yaw,eye,direction,source} = data ?? {}
        if (source !== 'view') return
        for (const v of [eye,direction]) {
          if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) return
        }
        if (![x,z,yaw].every(Number.isFinite) || Math.hypot(x,z) > 180) return
        const focus = readFocus(data.focus)
        const sites = Array.isArray(data.sites) ? data.sites.slice(0,5).filter(validSite) : []
        const land = validSite(data.land) ? data.land : undefined
        const water = validSite(data.water) ? data.water : undefined
        const waterSites = Array.isArray(data.waterSites) ? data.waterSites.slice(0,4).filter(validSite) : []
        const bridge = validSite(data.bridge) ? data.bridge : null
        const tmp = resolve(dir, randomUUID() + '.tmp')
        try {
          mkdirSync(dir, {recursive:true})
          writeFileSync(tmp, JSON.stringify({x,z,yaw,eye,direction,source,focus,sites,land,water,waterSites,bridge}), {flag:'wx'})
          renameSync(tmp, resolve(dir, 'aim.json'))
        } catch {
          client.send('summer:aim-error', {})
        }
      })
    },
  }
}
