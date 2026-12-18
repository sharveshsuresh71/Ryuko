import { profile } from './profile'
// Summer's own music and mix from World Builder's world-music.ts and music.json.
// Streaming media stays under the editor's master volume and background mute.
const tracks = [
  ['Glimmering Forest Path', 'glimmering-forest-path'],
  ['Will of Wind', 'will-of-wind'],
  ['Will of Water', 'will-of-water'],
]
const settingsKey = 'summer.sketch.controls.v1'
const defaults = { volume:.5, muted:false, sensitivity:1 }
const clamp = (n:number, min:number, max:number) => Math.max(min,Math.min(max,n))

function readSettings() {
  const settings = { ...defaults }
  try {
    const saved = JSON.parse(profile.getItem(settingsKey) || '{}')
    if (Number.isFinite(saved.volume)) settings.volume = clamp(saved.volume,0,1)
    if (Number.isFinite(saved.sensitivity)) settings.sensitivity = clamp(saved.sensitivity,.25,3)
    settings.muted = saved.muted === true
  } catch { /* Settings still work in a private WebView. */ }
  return settings
}

function playlist(signal:AbortSignal, nowPlaying:(name:string) => void) {
  const decks = [new Audio(),new Audio()]
  const parts = [1,0]
  // Do not divert HTML audio until the WebView has actually allowed Web Audio.
  // This leaves the original playlist audible when gestures are owned by GPUI.
  let audio:AudioContext | undefined, filter:BiquadFilterNode | undefined
  let noise:AudioBuffer | undefined, submerged = false
  function unlock() {
    if (!window.AudioContext || document.hidden || signal.aborted) return
    try {
      audio ??= new AudioContext()
      if (audio.state === 'suspended') void audio.resume().catch(()=>{})
    } catch { /* HTML music still works. */ }
  }
  function depth(active:boolean) {
    submerged = active
    if (!audio || audio.state !== 'running') return
    if (!filter && active) {
      filter = audio.createBiquadFilter()
      filter.type = 'lowpass'
      filter.Q.value = -.5
      filter.frequency.value = 20000
      filter.connect(audio.destination)
      for (const deck of decks) {
        try { audio.createMediaElementSource(deck).connect(filter) }
        catch { /* The quieter underwater mix still works on restricted WebViews. */ }
      }
    }
    filter?.frequency.setTargetAtTime(active ? 700 : 20000,audio.currentTime,active ? .07 : .13)
  }
  // Use a single short noise bed. The controller emits steps from actual travel,
  // so walking into a wall, floating or moving the camera never plays a step.
  function rustle(wet:boolean, sprint:boolean, splash:boolean, level:number) {
    const ctx = audio
    if (!ctx || ctx.state !== 'running' || document.hidden || !level || (submerged && !splash)) return
    if (!noise) {
      noise = ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate)
      const data = noise.getChannelData(0)
      for (let i=0;i<data.length;i++) data[i] = Math.random()*2-1
    }
    const now = ctx.currentTime
    const duration = splash ? .55 : wet ? .22 : .13
    const source = ctx.createBufferSource(), shape = ctx.createBiquadFilter(), gain = ctx.createGain()
    source.buffer = noise
    shape.type = 'lowpass'
    shape.Q.value = 1.2
    shape.frequency.setValueAtTime((wet ? 2400 : 550)*(.86+Math.random()*.25),now)
    shape.frequency.exponentialRampToValueAtTime(wet ? 250 : 85,now+duration)
    gain.gain.setValueAtTime(.0001,now)
    gain.gain.exponentialRampToValueAtTime(level*(splash ? .28 : sprint ? .2 : .14),now+(splash ? .045 : .012))
    gain.gain.exponentialRampToValueAtTime(.0001,now+duration)
    source.connect(shape).connect(gain).connect(ctx.destination)
    source.onended = () => { source.disconnect(); shape.disconnect(); gain.disconnect() }
    source.start(now,Math.random()*.37,duration)
  }
  // Short plucked notes share the editor's audio context, mute and call mix.
  function spark(collected:number, final:boolean, level:number) {
    const ctx = audio
    if (!ctx || ctx.state !== 'running' || document.hidden || !level) return
    const notes = final ? [12,16,19,24] : [[0,2,4,7,9,12,16][(collected-1)%7]]
    notes.forEach((semitones,i) => {
      const wave = ctx.createOscillator(), gain = ctx.createGain()
      const now = ctx.currentTime+i*.072
      wave.type = 'sine'
      wave.frequency.value = 440 * 2 ** (semitones/12)
      gain.gain.setValueAtTime(.0001,now)
      gain.gain.exponentialRampToValueAtTime(.085*level,now+.009)
      gain.gain.exponentialRampToValueAtTime(.0001,now+.44)
      wave.connect(gain).connect(ctx.destination)
      wave.onended = () => { wave.disconnect(); gain.disconnect() }
      wave.start(now)
      wave.stop(now+.45)
    })
  }
  let live = 0, track = 0, waiting = false, timer = 0, last = 0
  let aim = 0, gain = 0, rate = .15
  const path = (index:number) => './summer/' + tracks[index][1] + '.m4a'
  const toward = (n:number, goal:number, step:number) => n + clamp(goal-n,-step,step)
  for (const deck of decks) {
    deck.volume = 0
    deck.preload = 'auto'
  }

  // Only schedule ticks while fading. The media events handle steady playback.
  function tick() {
    const now = performance.now(), dt = Math.min(1.5,(now-last)/1000)
    last = now
    gain = toward(gain,aim,rate*dt)
    decks.forEach((deck,i) => {
      parts[i] = toward(parts[i],i === live ? 1 : 0,dt/3)
      deck.volume = gain*parts[i]
      if (!gain || (!parts[i] && i !== live)) deck.pause()
    })
    if (gain === aim && (!aim || parts[live] === 1)) {
      clearInterval(timer)
      timer = 0
    }
  }
  function run() {
    if (timer || signal.aborted) return
    last = performance.now()
    timer = window.setInterval(tick,50)
  }
  async function play(next = false) {
    if (!aim || waiting || signal.aborted) return
    const to = next ? 1-live : live
    const deck = decks[to]
    if (!next && !deck.paused) return
    waiting = true
    const index = (track + Number(next)) % tracks.length
    if (deck.getAttribute('src') !== path(index)) deck.src = path(index)
    else if (next) deck.currentTime = 0
    try {
      await deck.play()
      if (!aim || signal.aborted) return deck.pause()
      live = to
      track = index
      nowPlaying(tracks[index][0])
      run()
    } catch {
      // A browser may require a real click to begin. Retry on the next gesture.
    } finally { waiting = false }
  }
  decks.forEach((deck,i) => {
    deck.addEventListener('timeupdate', () => {
      if (live !== i || !aim || deck.paused || !Number.isFinite(deck.duration)) return
      const other = decks[1-live], next = path((track+1) % tracks.length)
      if (deck.duration-deck.currentTime <= 3) void play(true)
      else if (deck.currentTime > 15 && other.paused && other.getAttribute('src') !== next) other.src = next
    }, { signal })
    deck.addEventListener('ended', () => { if (live === i) void play(true) }, { signal })
  })
  signal.addEventListener('abort', () => {
    clearInterval(timer)
    if (audio) void audio.close().catch(()=>{})
    for (const deck of decks) {
      deck.pause()
      deck.removeAttribute('src')
      deck.load()
    }
  })
  return {
    resume() { unlock(); void play() },
    depth, rustle, spark,
    skip: () => void play(true),
    level(value:number, seconds:number) {
      if (aim === value) return
      aim = value
      rate = Math.max(.01,Math.abs(gain-aim))/seconds
      if (aim && decks[live].paused) void play()
      else run()
    }
  }
}

export function createSound(mount:HTMLElement) {
  // Leave editor music and settings out of the exported game.
  if (!import.meta.hot) return { update(_active:boolean,_custom=false) {}, dispose() {} }
  const events = new AbortController(), {signal} = events
  const prefs = readSettings()
  const hud = document.createElement('div')
  hud.dataset.summerControls = ''
  hud.innerHTML = `
    <style>
      [data-summer-controls] { position:absolute; inset:0; pointer-events:none; z-index:4;
        font:500 13px/1.3 -apple-system,BlinkMacSystemFont,sans-serif; color:white; color-scheme:dark }
      [data-summer-controls] * { box-sizing:border-box }
      [data-summer-controls] [hidden] { display:none !important }
      [data-summer-controls] :is(nav,section) { position:absolute; pointer-events:auto; top:50%;
        transform:translateY(-50%); border-radius:16px; background:#100f0b77;
        backdrop-filter:blur(18px); -webkit-backdrop-filter:blur(18px);
        box-shadow:inset 0 0 0 1px #ffffff25,0 3px 15px #0002 }
      [data-summer-controls] nav { right:14px; width:46px; height:90px; padding:5px;
        display:flex; flex-direction:column; justify-content:space-between }
      [data-summer-controls] button { display:grid; place-items:center; padding:0;
        width:36px; height:36px; border:0; background:none; color:inherit; border-radius:11px; cursor:pointer }
      [data-summer-controls] button:is(:hover,[aria-expanded=true]) { background:#fff2 }
      [data-summer-controls] svg { fill:none; stroke:currentColor; stroke-width:1.75; stroke-linecap:round;
        stroke-linejoin:round; width:19px; height:19px; pointer-events:none }
      [data-summer-controls] section { right:68px; width:234px; height:162px; padding:4px 15px 8px; background:#100f0bbb }
      [data-summer-controls] header { display:flex; align-items:center; justify-content:space-between;
        border-bottom:1px solid #fff2; margin-bottom:5px }
      [data-summer-controls] label { display:grid; align-items:center; gap:6px;
        grid-template-columns:68px 1fr 40px; font-size:12px; height:32px }
      [data-summer-controls] output { text-align:right; font-size:11px }
      [data-summer-controls] section div { display:flex; justify-content:space-between;
        margin-top:5px; padding-top:5px; border-top:1px solid #fff2 }
      [data-summer-controls] section div button { width:calc(50% - 2px); height:34px;
        background:#ffffff0e; font:500 12px -apple-system,BlinkMacSystemFont,sans-serif }
      [data-summer-controls] section div button:hover { background:#fff2 }
      [data-summer-controls] section div button:active { background:#fff4 }
      [data-summer-controls] header span { white-space:nowrap; text-overflow:ellipsis; overflow:hidden }
      [data-summer-controls] output { color:#fffc; font-variant-numeric:tabular-nums }
      [data-summer-controls] input { margin:0; accent-color:#faf8f1; cursor:pointer }
      [data-summer-controls] input[type=range] { width:100%; min-width:0; display:block; height:24px }
      [data-summer-controls] footer {
        display:flex; align-items:center; gap:15px; position:absolute; bottom:10px; left:50%;
        transform:translateX(-50%); width:max-content; max-width:calc(100% - 20px);
        overflow:hidden; white-space:nowrap; padding:5px 13px; border-radius:30px; font-size:12px;
        line-height:18px; color:#fffef5ef; background:#100f0b87; box-shadow:inset 0 0 0 1px #ffffff20;
        backdrop-filter:blur(14px) saturate(150%); -webkit-backdrop-filter:blur(14px) saturate(150%) }
      [data-summer-controls] footer span { display:flex; align-items:center; gap:6px }
      [data-summer-controls] kbd { color:white; border-radius:5px; background:#ffffff1a; font:600 11px/18px -apple-system,sans-serif;
        min-width:18px; text-align:center; padding:0 4px; box-shadow:inset 0 0 0 1px #ffffff33 }
      [data-summer-controls] footer svg { width:14px; height:14px }
      [data-summer-controls] footer .muted { color:#ffc1b4 }
      #app[data-riding] [data-summer-controls] footer:not([data-typing]) { display:none }
      @media (max-width:740px) { [data-summer-controls] footer { gap:9px; font-size:11px } }
      @media (max-width:640px) { [data-summer-controls] footer .extra { display:none } }
      [data-summer-controls] button[aria-pressed=false] path:last-child { display:none }
    </style>
    <nav aria-label="World controls">
      <button type="button"><svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/><path d="M2 2l20 20"/></svg></button>
      <button type="button" title="Settings" aria-label="Settings" aria-expanded="false"><svg viewBox="0 0 24 24"><path d="M3 7h4m6 0h8M3 17h8m6 0h4"/><circle cx="10" cy="7" r="3"/><circle cx="14" cy="17" r="3"/></svg></button>
    </nav>
    <section hidden aria-label="Settings">
      <header><span>Glimmering Forest Path</span><button type="button" title="Next track" aria-label="Next track">
        <svg viewBox="0 0 24 24"><path d="M5 5v14l11-7zM19 5v14"/></svg>
      </button></header>
      <label for="sk-music">Music<input type="range" id="sk-music" min="0" max="100" step="1"><output></output></label>
      <label for="sk-speed">Look speed<input type="range" id="sk-speed" min="0.25" max="3" step="0.05"><output></output></label>
      <div>
        <button type="button" title="Start again in this world">Restart game</button>
        <button type="button" title="Reopen the world from saved files">Reload world</button>
      </div>
    </section>
    <footer aria-label="Controls"></footer>`
  mount.append(hud)
  let visible = (window as Window & {__summerScene?:boolean}).__summerScene !== false
  let playing = false, custom = false
  function display() {
    hud.hidden = playing || !visible
    if (hud.hidden) show(false)
  }
  window.addEventListener('summer:scene', e => {
    visible = (e as CustomEvent).detail === true
    display()
  }, {signal})
  const [mute,settings,next,restart,reload] = hud.querySelectorAll('button')
  const [music,speed] = hud.querySelectorAll('input')
  const [musicValue,speedValue] = hud.querySelectorAll('output')
  const panel = hud.querySelector('section')!
  const title = hud.querySelector('header span')!
  const player = playlist(signal, name => { title.textContent = name })
  const footer = hud.querySelector('footer')!
  const initial = (window as Window & { __summerHints?:{call:boolean, micMuted:boolean, typing:boolean} }).__summerHints
  let call = !!initial?.call, micMuted = !!initial?.micMuted, typing = !!initial?.typing, walking = false
  let finishable = false, canUndo = false, note = '', timer = 0
  let swimming = false, underwater = false, flying = false
  function hints() {
    footer.toggleAttribute('data-typing',typing)
    const key = (k:string, label:string, cls='') =>
      '<span class="' + cls + '">' + (k ? '<kbd>' + k + '</kbd>' : '') + label + '</span>'
    const music = key('N',prefs.muted || !prefs.volume ? 'Unmute music' : 'Mute music')
    const micIcon = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">' +
      '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3"/>' +
      (micMuted ? '<path d="M2 2l20 20" stroke-width="2.8"/>' : '') + '</svg>'
    const mic = call ? key(walking ? 'M' : '',micIcon + (micMuted ? (walking ? 'Unmute mic' : 'Mic muted') :
      (walking ? 'Mute mic' : 'Mic on')),micMuted ? 'muted' : '') : ''
    if (custom) {
      footer.innerHTML = typing ? key('Enter','Send') + key('Tab','Back to game') + mic
        : (walking ? key('Tab','Free mouse &amp; chat') : key('Click','Control game') + key('Tab','Chat'))
        + mic + key('R','Restart') + music
      return
    }
    const action = flying ? key('G','Land') + key('Space','Up') + key('C','Down')
      : swimming || underwater ? key('C','Dive') + key('Space',underwater ? 'Surface' : 'Rise')
      : key('B','Build') + (finishable ? key('F','Try finishes') : key('Shift','Run','extra')) + key('G','Fly','extra') + key('V','Light','extra')
    if (walking && note) {
      footer.replaceChildren(document.createTextNode(note))
      if (canUndo) footer.insertAdjacentHTML('beforeend',key('Z','Undo'))
      return
    }
    footer.innerHTML = walking
      ? key('Tab','Free mouse &amp; chat') + mic + action + music
      : typing ? key('Enter','Send') + key('Tab','Back to world') + mic
      : key('Click','Look around') + key('WASD','Move','extra') + key('Tab','Chat') + mic + music
  }
  function show(open:boolean) {
    panel.hidden = !open
    settings.setAttribute('aria-expanded',String(open))
  }
  function mix(seconds:number) {
    hints()
    const off = prefs.muted || !prefs.volume
    player.level(off || document.hidden ? 0 : prefs.volume * (call ? .1 : .6) * (underwater ? .56 : 1), seconds)
    mute.title = off ? 'Play music (N)' : 'Mute music (N)'
    mute.setAttribute('aria-label',mute.title)
    mute.setAttribute('aria-pressed',String(off))
    music.value = String(Math.round(off ? 0 : prefs.volume*100))
    musicValue.textContent = music.value + '%'
  }
  function sync(seconds = .2) {
    mix(seconds)
    speed.value = mount.dataset.sensitivity = String(prefs.sensitivity)
    speedValue.textContent = prefs.sensitivity.toFixed(2)+'×'
    try { profile.setItem(settingsKey,JSON.stringify(prefs)) } catch { /* Private session */ }
  }
  display()
  sync(2)
  mute.onclick = () => {
    prefs.muted = !prefs.muted && prefs.volume > 0
    prefs.volume ||= .5
    sync(prefs.muted ? .4 : 2)
  }
  settings.onclick = () => show(panel.hidden)
  restart.onclick = () => window.dispatchEvent(new CustomEvent('summer:restart'))
  reload.onclick = () => window.location.reload()
  next.onclick = () => {
    if (prefs.muted || !prefs.volume) mute.click()
    else player.skip()
  }
  music.oninput = () => { prefs.volume = music.valueAsNumber / 100; prefs.muted = false; sync() }
  speed.oninput = () => { prefs.sensitivity = speed.valueAsNumber; sync() }
  window.addEventListener('pointerdown', e => {
    if (!hud.contains(e.target as Node)) show(false)
    player.resume()
  }, { signal, capture:true })
  window.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
    if (e.target instanceof HTMLElement && e.target.matches('textarea,input[type=text],[contenteditable=true]')) return
    if (e.key === 'Escape') show(false)
    if (e.code === 'KeyN') mute.click()
    else player.resume()
  }, {signal})
  const effects = () => (prefs.muted || (!visible && !playing)) ? 0 : prefs.volume * (call ? .2 : 1)
  window.addEventListener('summer:locomotion', e => {
    const data = (e as CustomEvent).detail
    if (!data) return
    const entered = !swimming && !!data.swimming
    const surfaced = underwater && !data.underwater
    swimming = !!data.swimming
    flying = !!data.flying
    if (underwater !== !!data.underwater) {
      underwater = !!data.underwater
      player.depth(underwater)
      mix(.35)
    } else hints()
    if (entered || surfaced) player.rustle(true,false,true,effects())
  }, {signal})
  window.addEventListener('summer:oar', e => {
    const amount = (e as CustomEvent).detail
    if (Number.isFinite(amount) && amount > 0) player.rustle(true,false,false,effects()*.68*Math.min(1,amount))
  }, {signal})
  window.addEventListener('summer:spark', e => {
    const pickup = (e as CustomEvent).detail
    if (Number.isSafeInteger(pickup?.collected) && pickup.collected > 0) player.spark(pickup.collected,!!pickup.final,effects())
  }, {signal})
  window.addEventListener('summer:step', e => {
    const step = (e as CustomEvent).detail
    if (step && !swimming && !flying) player.rustle(!!step.wet,!!step.sprint,false,effects())
  }, {signal})
  window.addEventListener('summer:target', e => {
    const next = ['house','tower','bridge'].includes((e as CustomEvent).detail)
    if (next !== finishable) { finishable = next; hints() }
  }, {signal})
  function saved(message:{text:string,canUndo?:boolean}) {
    if (custom) return
    if (typeof message.canUndo === 'boolean') canUndo = message.canUndo
    note = message.text
    clearTimeout(timer)
    timer = window.setTimeout(() => { note = ''; hints() },3500)
    hints()
  }
  const hot = import.meta.hot
  hot.on('summer:hand-result',saved)
  signal.addEventListener('abort', () => {
    clearTimeout(timer)
    hot.off('summer:hand-result',saved)
  })
  window.addEventListener('summer:walk', e => {
    const input = (e as CustomEvent).detail
    if (typeof input?.captured === 'boolean') {
      walking = input.captured
      if (walking) { typing = false; show(false); player.resume() }
      hints()
    }
    if (input?.code === 'KeyN' && input.down) mute.click()
    if (!custom && input?.code === 'KeyZ' && input.down && canUndo && !mount.hasAttribute('data-hand')) {
      hot.send('summer:hand-edit',{op:'undo'})
    }
  }, {signal})
  document.addEventListener('visibilitychange', () => mix(document.hidden ? .4 : 2), {signal})
  window.addEventListener('summer:settings', e => {
    const data = (e as CustomEvent).detail
    if (!data) return
    if (data.close) show(false)
    if (data.toggleMusic) mute.click()
    if (typeof data.typing === 'boolean') typing = data.typing
    if (typeof data.micMuted === 'boolean') micMuted = data.micMuted
    if (typeof data.call === 'boolean') { call = data.call; mix(call ? .5 : 2) }
    else if (typeof data.typing === 'boolean') hints()
    if (!Array.isArray(data.pointer)) return
    const [x,y] = data.pointer
    // Native GPUI owns the mouse above passive WebKit. Keep its hit area
    // and the DOM panel in lockstep, including the rail's outer padding.
    if (typeof data.open === 'boolean') show(data.open)
    const rail = hud.querySelector('nav')!.getBoundingClientRect()
    if (x >= rail.left && x <= rail.right && y >= rail.top && y <= rail.bottom && !data.drag) {
      if (y < rail.top + rail.height/2) mute.click()
      else if (typeof data.open !== 'boolean') settings.click()
      return
    }
    const hit = document.elementFromPoint(x,y)
    if (!hit || !hud.contains(hit)) return
    if (hit instanceof HTMLInputElement && hit.type === 'range') {
      const rect = hit.getBoundingClientRect()
      const ratio = clamp((x-rect.left-7)/(rect.width-14),0,1)
      hit.valueAsNumber = Number(hit.min) + ratio*(Number(hit.max)-Number(hit.min))
      hit.dispatchEvent(new Event('input'))
    } else if (!data.drag) hit.closest<HTMLElement>('button,label,input')?.click()
  }, {signal})
  return {
    update(active:boolean, isCustom = false) {
      if (active === playing && isCustom === custom) return
      if (custom !== isCustom) {
        custom = isCustom
        speed.closest('label')!.firstChild!.textContent = custom ? 'Mouse' : 'Look speed'
        if (custom) {
          swimming = underwater = flying = finishable = canUndo = false
          note = ''
          clearTimeout(timer)
          player.depth(false)
        }
        mix(.3)
      }
      playing = active
      display()
    },
    dispose() { events.abort(); hud.remove() }
  }
}
