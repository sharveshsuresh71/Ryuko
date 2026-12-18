import type { ViteDevServer } from 'vite'
import { randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const controls = 'summer.sketch.controls.v1'
const maxRoutes = 24
const maxBytes = 32768

// Only persisted game controls and times. Never accept a path or raw HTML.
function record(entries:Map<string,string>, data:unknown) {
  if (!Array.isArray(data) || data.length !== 2) return false
  let [key,value] = data
  if (typeof key !== 'string' || key.length > 800 || typeof value !== 'string' || value.length > 160) return false
  if (key === controls) {
    let settings
    try { settings = JSON.parse(value) } catch { return false }
    if (typeof settings?.muted !== 'boolean') return false
    const { volume, muted, sensitivity } = settings
    if (!Number.isFinite(volume) || volume < 0 || volume > 1 ||
        !Number.isFinite(sensitivity) || sensitivity < .25 || sensitivity > 3) return false
    value = JSON.stringify({volume, muted, sensitivity})
  } else {
    const race = key.startsWith('summer.run.')
    const rowing = /^summer\.rowing\.v1\.(sprint|slalom|circuit)$/.test(key)
    if (race ? !/^summer\.run\.\[[-\w"\[\]{},.:]+\]$/.test(key) : !rowing && key !== 'summer.swing.relay.v1') return false
    const seconds = Number(value)
    if (!(seconds > 0 && seconds <= (rowing ? 120 : 86400))) return false
    if (Number(entries.get(key)) <= seconds) return false
    value = String(seconds)
    if (race) {
      entries.delete(key)
      const routes = [...entries.keys()].filter(id=>id.startsWith('summer.run.'))
      if (routes.length >= maxRoutes) entries.delete(routes[0])
    }
  }
  if (value === entries.get(key)) return false
  entries.set(key,value)
  return true
}

// Side data lives outside the level, checkpoints and hot-reload graph.
// The dev server uses its existing websocket. Production exports omit this.
export function sketchProfile(server:ViteDevServer) {
  const entries = new Map<string,string>()
  const dir = resolve(realpathSync(server.config.root),'.summer','cache')
  const path = resolve(dir,'sketch-profile.json')

  function safe(create:boolean) {
    const parent = resolve(dir,'..')
    if (realpathSync(parent) !== parent || !lstatSync(parent).isDirectory()) return false
    if (create && !lstatSync(dir,{throwIfNoEntry:false})) mkdirSync(dir,{mode:0o700})
    if (!lstatSync(dir,{throwIfNoEntry:false})?.isDirectory() || realpathSync(dir) !== dir) return false
    const file = lstatSync(path,{throwIfNoEntry:false})
    return !file ? create : file.isFile() && file.nlink === 1 && file.size <= maxBytes
  }

  try {
    if (safe(false)) {
      const saved = JSON.parse(readFileSync(path,'utf8'))
      if (Array.isArray(saved)) for (const entry of saved) record(entries,entry)
    }
  } catch { /* An unreadable cache must not prevent opening the game. */ }

  let pending: ReturnType<typeof setTimeout> | undefined
  function flush() {
    if (pending) clearTimeout(pending)
    pending = undefined
    try {
      if (!safe(true)) return
      const tmp = resolve(dir,randomUUID()+'.tmp')
      const content = JSON.stringify([...entries])
      if (content.length > maxBytes) return
      writeFileSync(tmp,content,{flag:'wx', mode:0o600})
      if (safe(true)) renameSync(tmp,path)
    } catch { /* Read-only projects still keep session settings. */ }
  }

  server.ws.on('summer:preference', data => {
    if (!record(entries,data)) return
    // A native volume drag sends many updates. Keep the last value.
    if (data[0] === controls) pending ??= setTimeout(flush,100)
    else flush()
  })
  server.httpServer?.once('close', () => { if (pending) flush() })
  return () => Buffer.from(JSON.stringify([...entries])).toString('base64')
}
