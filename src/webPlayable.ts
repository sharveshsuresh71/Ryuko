import * as THREE from 'three'

type PlayerController = {
  position: THREE.Vector3
  reset: () => void
  dodge: () => boolean
  isDodging: () => boolean
}

type WebPlayableOptions = {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  canvas: HTMLCanvasElement
  player: PlayerController
  avatar: THREE.Group
  ground: (x: number, z: number) => number
  blocks: (x:number,z:number,feetY?:number,eyeHeight?:number) => boolean
}

const style = `
#ryuko-hud{position:absolute;inset:0;z-index:8;pointer-events:none;color:#f4ead8;font:600 12px/1.35 system-ui,sans-serif;text-shadow:0 2px 5px #000;display:flex;flex-direction:column;justify-content:space-between;padding:18px;box-sizing:border-box}
#ryuko-hud *{box-sizing:border-box}
#ryuko-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
.ryuko-panel{background:linear-gradient(135deg,#171714d9,#090a0be8);border:1px solid #9d86575c;border-radius:8px;padding:10px 13px;backdrop-filter:blur(8px);min-width:160px}
#ryuko-title{font:700 14px/1.2 Georgia,serif;letter-spacing:.18em;color:#e8c98c}
.ryuko-meter{height:7px;background:#342d29;border-radius:10px;overflow:hidden;margin-top:7px}
.ryuko-fill{height:100%;width:100%;background:linear-gradient(90deg,#9d2828,#e85a42);transition:width .15s}
#ryuko-enemy-fill{background:linear-gradient(90deg,#8a1717,#ed8b45)}
#ryuko-combat-state{color:#e8c98c;font-size:10px;letter-spacing:.12em;margin-top:5px;min-height:13px}
#ryuko-objective{max-width:280px;text-align:right}
#ryuko-objective strong{display:block;color:#e8c98c;letter-spacing:.12em;margin-bottom:4px}
#ryuko-toast{position:absolute;left:50%;top:24%;transform:translateX(-50%);padding:10px 16px;background:#090a0be8;border:1px solid #b18c4c;border-radius:6px;opacity:0;transition:opacity .2s;text-align:center;max-width:85vw}
#ryuko-toast.show{opacity:1}
#ryuko-bottom{display:flex;justify-content:space-between;align-items:flex-end;gap:12px}
#ryuko-help{color:#ddd0b9;font-size:11px;max-width:430px}
#ryuko-mobile{display:none;gap:7px;align-items:flex-end;pointer-events:auto}
.ryuko-pad{display:grid;grid-template-columns:repeat(3,42px);grid-template-rows:repeat(2,42px);gap:4px}
.ryuko-btn{border:1px solid #c5a66b88;background:#171714d9;color:#f4ead8;border-radius:8px;min-width:42px;min-height:42px;font-weight:700;touch-action:none}
.ryuko-actions{display:grid;grid-template-columns:repeat(2,42px);gap:4px}
@media(max-width:700px){#ryuko-hud{padding:10px}#ryuko-top{gap:6px}.ryuko-panel{min-width:120px;padding:8px}#ryuko-title{font-size:11px}#ryuko-objective{max-width:145px;font-size:10px}#ryuko-bottom{align-items:flex-end}#ryuko-help{display:none}#ryuko-mobile{display:flex}}
`

export function createWebPlayable(options: WebPlayableOptions) {
  const { scene, canvas, player, avatar, ground, blocks } = options
  const host = canvas.parentElement ?? document.body
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative'

  const css = document.createElement('style')
  css.textContent = style
  document.head.append(css)

  const hud = document.createElement('div')
  hud.id = 'ryuko-hud'
  hud.innerHTML = `
    <div id="ryuko-top">
      <section class="ryuko-panel">
        <div id="ryuko-title">RYUKO <span style="color:#bca77e">/ WAR OF THE DEMON GODS</span></div>
        <div style="margin-top:9px">VITALITY <span id="ryuko-health-text">100 / 100</span></div>
        <div class="ryuko-meter"><div id="ryuko-health-fill" class="ryuko-fill"></div></div>
      </section>
      <section id="ryuko-objective" class="ryuko-panel">
        <strong>ACT I · THE CURSED VALLEY</strong>
        <div id="ryuko-objective-text">Hunt the demon beast in the valley.</div>
        <div id="ryuko-enemy-meter" style="margin-top:8px">DEMON BEAST · <span id="ryuko-enemy-text">100 / 100</span></div>
        <div class="ryuko-meter"><div id="ryuko-enemy-fill" class="ryuko-fill"></div></div>
        <div id="ryuko-combat-state" aria-live="polite"></div>
      </section>
    </div>
    <div id="ryuko-toast" role="status" aria-live="polite">The hunt begins.</div>
    <div id="ryuko-bottom">
      <div id="ryuko-help">WASD Move · Mouse Look · Click / F Attack · Q Dodge · R Parry · E Mount/Use · Space Jump · Shift Sprint</div>
      <div id="ryuko-mobile">
        <div class="ryuko-pad">
          <button class="ryuko-btn" data-key="KeyW" style="grid-column:2">▲</button>
          <button class="ryuko-btn" data-key="KeyA" style="grid-column:1">◀</button>
          <button class="ryuko-btn" data-key="KeyS" style="grid-column:2">▼</button>
          <button class="ryuko-btn" data-key="KeyD" style="grid-column:3;grid-row:2">▶</button>
        </div>
        <div class="ryuko-actions">
          <button class="ryuko-btn" data-key="Space">JUMP</button>
          <button class="ryuko-btn" data-attack="true">HIT</button>
          <button class="ryuko-btn" data-key="ShiftLeft">RUN</button>
          <button class="ryuko-btn" data-key="KeyE">MOUNT</button>
          <button class="ryuko-btn" data-dodge="true">DODGE</button>
          <button class="ryuko-btn" data-parry="true">PARRY</button>
        </div>
      </div>
    </div>`
  host.append(hud)

  const healthFill = hud.querySelector<HTMLElement>('#ryuko-health-fill')!
  const healthText = hud.querySelector<HTMLElement>('#ryuko-health-text')!
  const enemyFill = hud.querySelector<HTMLElement>('#ryuko-enemy-fill')!
  const enemyText = hud.querySelector<HTMLElement>('#ryuko-enemy-text')!
  const objective = hud.querySelector<HTMLElement>('#ryuko-objective-text')!
  const enemyMeter = hud.querySelector<HTMLElement>('#ryuko-enemy-meter')!
  const combatState = hud.querySelector<HTMLElement>('#ryuko-combat-state')!
  const toast = hud.querySelector<HTMLElement>('#ryuko-toast')!

  let health = 100
  let enemyHealth = 100
  let enemy: THREE.Group | null = null
  let attackCooldown = 0
  let attackWindow = 0
  let enemyAttackCooldown = 1.1
  let enemyWindup = 0
  let enemyStun = 0
  let parryWindow = 0
  let parryCooldown = 0
  let respawnTimer = 0
  let toastTimer = 0
  let defeated = false
  let disposed = false

  const sword = new THREE.Group()
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(.055, .92, .035),
    new THREE.MeshStandardMaterial({ color: 0xcbd4d9, metalness: .92, roughness: .22 }),
  )
  blade.position.y = .55
  const guard = new THREE.Mesh(
    new THREE.TorusGeometry(.105, .018, 6, 16),
    new THREE.MeshStandardMaterial({ color: 0xb58b43, metalness: .8, roughness: .3 }),
  )
  guard.rotation.x = Math.PI / 2
  guard.position.y = .12
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(.035, .035, .25, 8),
    new THREE.MeshStandardMaterial({ color: 0x29201a, roughness: .85 }),
  )
  grip.position.y = -.04
  sword.add(blade, guard, grip)
  sword.position.set(.38, 1.08, -.2)
  sword.rotation.z = -.42
  avatar.add(sword)

  function notify(message: string) {
    toast.textContent = message
    toast.classList.add('show')
    toastTimer = 2.4
  }

  function updateHud() {
    healthFill.style.width = `${Math.max(0, health)}%`
    healthText.textContent = `${Math.ceil(health)} / 100`
    enemyFill.style.width = `${Math.max(0, enemyHealth)}%`
    enemyText.textContent = `${Math.ceil(enemyHealth)} / 100`
  }

  function attack() {
    if (disposed || defeated || attackCooldown > 0 || respawnTimer > 0) return
    attackCooldown = .48
    attackWindow = .28
    sword.rotation.z = -1.5
    notify('KATANA · SLASH')
  }

  function takeEnemyHit() {
    if (!enemy || defeated) return
    enemyHealth = Math.max(0, enemyHealth - 25)
    enemy.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        const material = node.material
        if (Array.isArray(material)) material.forEach(m => { if ('emissive' in m) (m as THREE.MeshStandardMaterial).emissive.setHex(0x551111) })
        else if ('emissive' in material) (material as THREE.MeshStandardMaterial).emissive.setHex(0x551111)
      }
    })
    updateHud()
    if (enemyHealth <= 0) {
      defeated = true
      scene.remove(enemy!)
      enemy = null
      enemyMeter.style.display = 'none'
      objective.textContent = 'The valley is quiet. The first hunt is complete.'
      notify('DEMON BEAST DEFEATED · ACT I COMPLETE')
    } else {
      notify('HIT CONFIRMED · DEMON BEAST')
    }
  }

  function setEnemy(model: THREE.Group) {
    if (enemy) scene.remove(enemy)
    enemy = model
    const bounds = new THREE.Box3().setFromObject(model)
    const size = bounds.getSize(new THREE.Vector3())
    if (size.y > .001) model.scale.multiplyScalar(2.2 / size.y)
    model.position.set(9, ground(9, -5), -5)
    model.name = 'RYUKO_DEMON_BEAST'
    enemyHealth = 100
    defeated = false
    enemyMeter.style.display = ''
    objective.textContent = 'Defeat the demon beast. Close the distance and strike.'
    updateHud()
    notify('A DEMON BEAST STIRS IN THE VALLEY')
  }

  function dodge() {
    if (disposed || respawnTimer > 0) return
    if (player.dodge()) notify('RYUKO · EVASIVE STEP')
  }

  function parry() {
    if (disposed || respawnTimer > 0 || parryCooldown > 0) return
    parryWindow = .34
    parryCooldown = .82
    combatState.textContent = 'PARRY READY'
  }

  function keyEvent(code: string, down: boolean) {
    const type = down ? 'keydown' : 'keyup'
    canvas.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }))
  }

  const buttons = [...hud.querySelectorAll<HTMLButtonElement>('[data-key]')]
  const cleanupButtons: Array<() => void> = []
  for (const button of buttons) {
    const code = button.dataset.key!
    const down = (event: Event) => {
      event.preventDefault()
      const pointer = event as PointerEvent
      if (button.setPointerCapture && pointer.pointerId !== undefined) button.setPointerCapture(pointer.pointerId)
      keyEvent(code, true)
    }
    const up = (event: Event) => { event.preventDefault(); keyEvent(code, false) }
    button.addEventListener('pointerdown', down)
    button.addEventListener('pointerup', up)
    button.addEventListener('pointercancel', up)
    button.addEventListener('lostpointercapture', up)
    cleanupButtons.push(() => {
      button.removeEventListener('pointerdown', down)
      button.removeEventListener('pointerup', up)
      button.removeEventListener('pointercancel', up)
      button.removeEventListener('lostpointercapture', up)
      keyEvent(code, false)
    })
  }
  const attackButton = hud.querySelector<HTMLButtonElement>('[data-attack]')!
  const dodgeButton = hud.querySelector<HTMLButtonElement>('[data-dodge]')!
  const parryButton = hud.querySelector<HTMLButtonElement>('[data-parry]')!
  const mobileDodge = (event: Event) => { event.preventDefault(); dodge() }
  const mobileParry = (event: Event) => { event.preventDefault(); parry() }
  dodgeButton.addEventListener('pointerdown', mobileDodge)
  parryButton.addEventListener('pointerdown', mobileParry)
  const mobileAttack = (event: Event) => { event.preventDefault(); attack() }
  attackButton.addEventListener('pointerdown', mobileAttack)
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.code === 'KeyQ') { if (!event.repeat) dodge(); return }
    if (event.code === 'KeyR') { if (!event.repeat) parry(); return }
    if (event.code === 'KeyF' || event.code === 'KeyJ') {
      if (event.repeat) return
      attack()
    }
  }
  const onPointerDown = (event: PointerEvent) => {
    if (event.button === 0 && event.target === canvas) attack()
  }
  window.addEventListener('keydown', onKeyDown)
  canvas.addEventListener('pointerdown', onPointerDown)

  function update(dt: number) {
    if (disposed) return
    dt = Math.min(Math.max(dt, 0), .05)
    attackCooldown = Math.max(0, attackCooldown - dt)
    attackWindow = Math.max(0, attackWindow - dt)
    toastTimer = Math.max(0, toastTimer - dt)
    if (toastTimer === 0) toast.classList.remove('show')
    sword.rotation.z = THREE.MathUtils.damp(sword.rotation.z, -.42, 15, dt)
    parryWindow = Math.max(0, parryWindow - dt)
    parryCooldown = Math.max(0, parryCooldown - dt)
    enemyStun = Math.max(0, enemyStun - dt)
    if (attackWindow > 0 && enemy && !defeated) {
      const toEnemy = new THREE.Vector3().subVectors(enemy.position, player.position)
      const distance = Math.hypot(toEnemy.x, toEnemy.z)
      const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), avatar.rotation.y)
      if (distance < 2.8 && distance > .001 && forward.dot(new THREE.Vector3(toEnemy.x,0,toEnemy.z).normalize()) > -.15) {
        attackWindow = 0
        takeEnemyHit()
      }
    }
    if (enemy && !defeated && health > 0) {
      const dx = player.position.x - enemy.position.x
      const dz = player.position.z - enemy.position.z
      const distance = Math.hypot(dx, dz)
      if (enemyStun <= 0 && distance > 1.75) {
        const speed = distance > 8 ? 1.25 : .9
        const stepX = dx / Math.max(distance, .001) * speed * dt
        const stepZ = dz / Math.max(distance, .001) * speed * dt
        const nextX = enemy.position.x + stepX
        const nextZ = enemy.position.z + stepZ
        if (nextX*nextX + nextZ*nextZ <= 104*104 && !blocks(nextX,nextZ,enemy.position.y,1.8)) {
          enemy.position.x = nextX
          enemy.position.z = nextZ
        } else if (!blocks(nextX,enemy.position.z,enemy.position.y,1.8)) {
          enemy.position.x = nextX
        } else if (!blocks(enemy.position.x,nextZ,enemy.position.y,1.8)) {
          enemy.position.z = nextZ
        }
        enemy.position.y = ground(enemy.position.x, enemy.position.z)
        enemy.rotation.y = Math.atan2(dx, dz)
      }
      if (enemyStun > 0) {
        combatState.textContent = 'DEMON STAGGERED'
      } else if (enemyWindup > 0) {
        enemyWindup = Math.max(0, enemyWindup - dt)
        combatState.textContent = 'INCOMING STRIKE · Q DODGE / R PARRY'
        if (enemyWindup === 0 && distance < 2.35) {
          if (player.isDodging()) {
            enemyStun = .45
            enemyAttackCooldown = .9
            combatState.textContent = 'PERFECT DODGE · COUNTER WINDOW'
            notify('PERFECT DODGE · THE STRIKE MISSED')
          } else if (parryWindow > 0) {
            enemyStun = 1.15
            enemyAttackCooldown = .75
            parryWindow = 0
            combatState.textContent = 'PERFECT PARRY · COUNTER'
            enemyHealth = Math.max(0, enemyHealth - 20)
            updateHud()
            if (enemyHealth <= 0) takeEnemyHit()
            else notify('PERFECT PARRY · DEMON STAGGERED')
          } else {
            health = Math.max(0, health - 12)
            updateHud()
            notify('THE BEAST STRIKES · DODGE OR PARRY')
            if (health <= 0) {
              respawnTimer = 2
              notify('RYUKO FALLEN · RETURNING TO THE HUNT')
            }
          }
        }
      } else {
        combatState.textContent = ''
        enemyAttackCooldown -= dt
        if (distance <= 2.15 && enemyAttackCooldown <= 0) {
          enemyAttackCooldown = 1.5
          enemyWindup = .58
          combatState.textContent = 'BEAST PREPARING STRIKE'
        }
      }
    }
    if (respawnTimer > 0) {
      respawnTimer -= dt
      if (respawnTimer <= 0) {
        player.reset()
        health = 65
        enemyWindup = 0
        enemyStun = 0
        parryWindow = 0
        enemyAttackCooldown = .9
        updateHud()
        notify('RYUKO RISES · KEEP FIGHTING')
      }
    }
  }

  function dispose() {
    disposed = true
    window.removeEventListener('keydown', onKeyDown)
    canvas.removeEventListener('pointerdown', onPointerDown)
    attackButton.removeEventListener('pointerdown', mobileAttack)
    dodgeButton.removeEventListener('pointerdown', mobileDodge)
    parryButton.removeEventListener('pointerdown', mobileParry)
    cleanupButtons.forEach(fn => fn())
    avatar.remove(sword)
    hud.remove()
    css.remove()
  }

  updateHud()
  notify('THE HUNT BEGINS · FIND THE DEMON BEAST')
  return { update, setEnemy, attack, dispose }
}
