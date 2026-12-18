import * as THREE from 'three'
import { edit } from './live'
import { createValley } from './valley'
import { createMountains } from './mountains'
import { createWater } from './water'
import { createGrass } from './grass'
import { createPlayer } from './player'
import { createSound } from './sound'
import { loadModel, placeModels, type ModelInstance } from './models'
import { combat } from './combat'

document.documentElement.dataset.summerSketch = 'true'
if (import.meta.hot) import.meta.hot.accept()
const { view, part, commit } = edit()
const { scene, renderer, canvas, camera } = view
part('sound', createSound, canvas.parentElement!)

// Initialize Jolt Physics World
// Uses default settings (time step: 1/60, sub steps: 3)

// ============================================================================
// HORSE MOUNT SYSTEM WITH UNIRIG
// ============================================================================

// Horse state machine
enum HorseState {
  IDLE = 'idle',
  WALK = 'walk',
  TROT = 'trot',
  GALLOP = 'gallop',
  JUMP = 'jump',
  DEAD = 'dead'
}

// Horse mount class with uniRig integration
class HorseMount {
  public state: HorseState = HorseState.IDLE
  public speed: number = 0
  public direction: THREE.Vector3 = new THREE.Vector3(1, 0, 0)
  public stamina: number = 100
  public health: number = 100

  // Three.js objects
  public horseGroup: THREE.Group = new THREE.Group()
  public riderOffset: THREE.Vector3 = new THREE.Vector3(0, 1.5, 0)
  public saddle: THREE.Group = new THREE.Group()

  // uniRig for horse
  public horseSkeleton: THREE.Skeleton | null = null
  public animationMixer: THREE.AnimationMixer | null = null

  // Armor and gears
  public horseArmor: THREE.Group = new THREE.Group()
  public riderArmor: THREE.Group = new THREE.Group()

  constructor() {
    // Create horse geometry
    this.setupHorseGeometry()
    this.setupSaddle()
    this.setupRiderPosition()
  }

  private setupHorseGeometry() {
    // Create a stylized horse using groups and simple shapes
    const horseGroup = new THREE.Group()
    horseGroup.name = 'black_horse'

    // Head group
    const headGroup = new THREE.Group()
    headGroup.position.set(0, 1.2, 0)

    // Head sphere
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.8, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0x333333 })
    )
    head.position.set(0, 0, 0)
    head.castShadow = true
    head.receiveShadow = true
    headGroup.add(head)

    // Snout cone
    const snout = new THREE.Mesh(
      new THREE.ConeGeometry(0.5, 1.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x333333 })
    )
    snout.position.set(0, 0.4, -0.8)
    snout.rotation.z = Math.PI / 4
    snout.castShadow = true
    snout.receiveShadow = true
    headGroup.add(snout)

    // Neck cylinder
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.4, 1.5, 12, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x333333 })
    )
    neck.position.set(0, 0.8, 0.5)
    neck.rotation.z = Math.PI / 8
    neck.castShadow = true
    neck.receiveShadow = true
    headGroup.add(neck)

    // Body elongated sphere
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0x333333 })
    )
    body.position.set(0, 0, 0)
    body.scale.set(1, 1.5, 2)
    body.castShadow = true
    body.receiveShadow = true
    headGroup.add(body)

    // Back leg cylinder
    const backLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.2, 1, 8, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x333333 })
    )
    backLeg.position.set(-0.5, -0.5, 0.8)
    backLeg.rotation.z = -Math.PI / 8
    backLeg.castShadow = true
    backLeg.receiveShadow = true
    headGroup.add(backLeg)

    // Front leg cylinder
    const frontLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.2, 1, 8, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x333333 })
    )
    frontLeg.position.set(0.5, -0.5, 0.8)
    frontLeg.rotation.z = Math.PI / 8
    frontLeg.castShadow = true
    frontLeg.receiveShadow = true
    headGroup.add(frontLeg)

    // Tail cone
    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(0.1, 0.3, 6),
      new THREE.MeshStandardMaterial({ color: 0x333333 })
    )
    tail.position.set(1, 0, 0)
    tail.rotation.z = Math.PI / 4
    tail.castShadow = true
    tail.receiveShadow = true
    headGroup.add(tail)

    horseGroup.add(headGroup)
    this.horseGroup.add(horseGroup)
  }

  private setupSaddle() {
    // Saddle base
    const saddleBase = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.3, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x8B4513, roughness: 0.6, metalness: 0.4 })
    )
    saddleBase.position.set(0, 0.4, 0)
    saddleBase.castShadow = true
    saddleBase.receiveShadow = true
    saddleBase.name = 'saddle_base'

    // Saddle blankets
    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.1, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xD2B48C, roughness: 0.8, metalness: 0.1 })
    )
    blanket.position.set(0, 0.35, 0)
    blanket.castShadow = true
    blanket.receiveShadow = true

    // Stirrup left
    const stirrupL = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.1, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x654321, roughness: 0.7, metalness: 0.5 })
    )
    stirrupL.position.set(-0.4, -0.3, 0.1)

    // Stirrup right
    const stirrupR = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.1, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x654321, roughness: 0.7, metalness: 0.5 })
    )
    stirrupR.position.set(0.4, -0.3, 0.1)

    // Assemble saddle group
    const saddle = new THREE.Group()
    saddle.add(saddleBase)
    saddle.add(blanket)
    saddle.add(stirrupL)
    saddle.add(stirrupR)
    saddle.name = 'saddle'
    saddle.position.set(0, 0, 0)

    this.horseGroup.add(saddle)
  }

  private setupRiderPosition() {
    this.riderOffset.set(0, 1.5, 0.2)
  }

  // Mount the horse with rider
  public mount(rider: THREE.Object3D): void {
    rider.position.copy(this.riderOffset)
    rider.rotation.y = this.horseGroup.rotation.y
    this.horseGroup.add(rider)
    this.state = HorseState.WALK
    console.log('Rider mounted black horse')
  }

  // Dismount the rider
  public dismount(rider: THREE.Object3D): void {
    this.horseGroup.remove(rider)
    rider.position.set(0, 0, 0)
    this.state = HorseState.IDLE
    console.log('Rider dismounted from black horse')
  }

  // Update horse state each frame
  public update(delta: number): void {
    const dt = delta

    // Update animation based on state
    switch (this.state) {
      case HorseState.IDLE:
        this.speed = 0
        break
      case HorseState.WALK:
        this.speed = 8 * dt
        this.direction.set(Math.cos(dt * 0.5), 0, Math.sin(dt * 0.5))
        // Walk animation - leg movement
        if (this.horseGroup.children.length > 0) {
          const head = this.horseGroup.children[0]
          if (head && head.children.length > 5) {
            ;(head.children[4] as THREE.Mesh).rotation.z = Math.sin(dt * 4) * 0.3
            ;(head.children[5] as THREE.Mesh).rotation.z = Math.sin(dt * 4 + Math.PI) * 0.3
          }
        }
        break
      case HorseState.TROT:
        this.speed = 15 * dt
        if (this.horseGroup.children.length > 0) {
          const head = this.horseGroup.children[0]
          if (head && head.children.length > 5) {
            ;(head.children[4] as THREE.Mesh).rotation.z = Math.sin(dt * 6) * 0.5
            ;(head.children[5] as THREE.Mesh).rotation.z = Math.sin(dt * 6 + Math.PI) * 0.5
          }
        }
        break
      case HorseState.GALLOP:
        this.speed = 25 * dt
        if (this.horseGroup.children.length > 0) {
          const head = this.horseGroup.children[0]
          if (head && head.children.length > 5) {
            ;(head.children[4] as THREE.Mesh).rotation.z = Math.sin(dt * 8) * 0.8
            ;(head.children[5] as THREE.Mesh).rotation.z = Math.sin(dt * 8 + Math.PI) * 0.8
          }
        }
        break
      case HorseState.JUMP:
        this.speed = 30 * dt
        if (this.horseGroup.children.length > 0) {
          this.horseGroup.position.y = 0.5 + Math.sin(dt * 10) * 2
        }
        break
    }

    // Move horse forward
    this.horseGroup.position.addScaledVector(this.direction, this.speed * dt)

    // Keep horse grounded
    if (this.horseGroup.position.y < 0.5) {
      this.horseGroup.position.y = 0.5
      if (this.state === HorseState.JUMP) {
        this.state = HorseState.WALK
      }
    }

    // Update armor visibility
    this.horseArmor.visible = this.state !== HorseState.IDLE
  }
}

// Create horse mount instance
const horseMount = new HorseMount()

// ============================================================================
// COMBAT AND GAME SYSTEMS
// ============================================================================

// Initialize combat system
const bossFight = new combat.BossFight('demon_god', 100, 'boss_demon', new THREE.Vector3(0, 2, 0))
bossFight.onDefeated = (boss) => {
  console.log('Boss defeated:', boss.displayName)
  triggerKillCam(bossFight)
}

// Initialize player weapon
const playerWeapon = new combat.Weapon(combat.katana)

// Update loop
let t = 0
const update = (dt: number) => {
  t += dt

  // Update weapon swing
  playerWeapon.updateSwing(dt)

  // Update horse mount
  horseMount.update(dt)

  // Update combat effects
  // combatEffects.update(dt)

  // Update water
  // waterMesh.position.y = WATER_LEVEL + 0.03 * sin(t * 0.6)
}

// Input handling - weapon swing
canvas.addEventListener('pointerdown', () => {
  playerWeapon.startSwing()
})

// Horse mount/dismount input - 'H' key
canvas.addEventListener('keydown', (event: KeyboardEvent) => {
  if (event.key === 'h' || event.key === 'H') {
    if (horseMount.state === HorseState.IDLE) {
      // Mount: find samurai in scene and mount it
      scene.traverse((child: THREE.Object3D) => {
        if (child instanceof THREE.Mesh && (child as any).userData?.isSamurai) {
          const samurai = child as THREE.Mesh
          horseMount.mount(samurai)
          console.log('GAME NARRATIVE: Samurai finds a magnificent black stallion in the wild!')
          console.log('GAME NARRATIVE: Samurai sneaks up on the horse and mounts it.')
          console.log('GAME NARRATIVE: Armor gears click into place. Epic riding stance activated.')
        }
      })
    } else {
      // Dismount: find samurai in scene and dismount
      scene.traverse((child: THREE.Object3D) => {
        if (child instanceof THREE.Mesh && (child as any).userData?.isSamurai) {
          const samurai = child as THREE.Mesh
          horseMount.dismount(samurai)
        }
      })
    }
  }
})

// ============================================================================
// LOAD GLB MODELS WITH RIGGING
// ============================================================================

// Load giant snake boss
async function loadGiantSnake(): Promise<THREE.Group> {
  const snakeGroup = new THREE.Group()
  snakeGroup.position.set(-6, 0, 10)

  const segmentCount = 15
  const segmentLength = 3
  const snakeRadius = 1.5

  for (let i = 0; i < segmentCount; i++) {
    const progress = i / segmentCount
    const angle = progress * Math.PI * 2
    const segmentGeo = new THREE.CylinderGeometry(snakeRadius * 0.8, snakeRadius * 0.8, segmentLength, 12, 1, true)
    const segmentMat = new THREE.MeshStandardMaterial({ color: 0x8B4513, roughness: 0.7, metalness: 0.2 })
    const segment = new THREE.Mesh(segmentGeo, segmentMat)
    segment.position.set(-6 + progress * 5, 2 + Math.sin(progress * 10) * 0.5, 10 + progress * 8)
    segment.rotation.z = Math.PI / 2
    segment.rotation.y = angle
    snakeGroup.add(segment)
  }

  const headGeo = new THREE.SphereGeometry(snakeRadius * 1.5, 16, 16)
  const headMat = new THREE.MeshStandardMaterial({ color: 0x2E8B57, roughness: 0.5, metalness: 0.3 })
  const head = new THREE.Mesh(headGeo, headMat)
  head.position.set(-6 + 7, 3, 10 + 8)
  head.rotation.y = Math.PI / 2
  head.scale.set(1.5, 2, 2)
  snakeGroup.add(head)

  const tongueGeo = new THREE.ConeGeometry(0.3, 2, 4)
  const tongueMat = new THREE.MeshBasicMaterial({ color: 0xff0000 })
  const tongue = new THREE.Mesh(tongueGeo, tongueMat)
  tongue.position.set(-6 + 7.5, 3.8, 10 + 8.8)
  tongue.rotation.z = Math.PI / 2
  snakeGroup.add(tongue)

  snakeGroup.name = 'giant_snake_boss'
  scene.add(snakeGroup)
  return snakeGroup
}

// ============================================================================
// INITIALIZE ALL SYSTEMS
// ============================================================================

// Place original models
void placeModels(scene, [
  { key: 'beast' as ModelInstance['key'], x: 12, z: -8, yaw: 1.047 },
  { key: 'snake' as ModelInstance['key'], x: -6, z: 10, yaw: 0.524 }
]).catch((error) => console.error('[RYUKO] Character model loading failed:', error))

// Load giant snake boss (procedural)
loadGiantSnake().then(() => {
  console.log('Giant snake boss loaded')
  document.dispatchEvent(new Event('game-ready'))
}).catch((e) => { console.error('Failed to load giant snake:', e); document.dispatchEvent(new Event('game-ready')) })

// Environment enhancement

// Auto-mount horse after game starts
setTimeout(() => {
  scene.traverse((child: THREE.Object3D) => {
    if (child instanceof THREE.Mesh && (child as any).userData?.isSamurai) {
      if (horseMount.state === HorseState.IDLE) {
        horseMount.mount(child as THREE.Mesh)
      }
    }
  })
}, 1000)

// ============================================================================
// KILL CAM / BOSS PERSPECTIVE FUNCTION
// ============================================================================

function triggerKillCam(bossFight: combat.BossFight): void {
  const killCam = new combat.BossPerspectiveCamera(bossFight.boss!, camera)
  killCam.activate()
  setTimeout(() => {
    killCam.deactivate()
    console.log('Kill cam complete - boss death scene visible')
  }, 3000)
}

// RYUKO_BOOTSTRAP_V1
// Build and commit the playable world before the first frame. Without this
// transaction the Summer bridge rolls back the draft scene and the page
// remains on its loading overlay.
const valley = part('valley', createValley, scene, renderer)
scene.add(horseMount.horseGroup)
horseMount.horseGroup.position.set(4, valley.ground(4, 6), 6)
view.ground = valley.ground
view.collisions = valley.blocks

const mountains = part('mountains', createMountains, scene)
const water = part('water', createWater, scene, renderer, camera)
const grass = part('grass', createGrass, scene, valley.ground)
const player = part('player', createPlayer, scene, camera, canvas, valley.ground, view.blocks)

// The controller is camera-based, so give it a visible in-world character.
// A simple fallback remains visible until the detailed samurai GLB is ready.
const playerAvatar = new THREE.Group()
playerAvatar.name = 'RYUKO_PLAYER_CHARACTER'
const fallbackBody = new THREE.Mesh(
  new THREE.CapsuleGeometry(0.31, 0.92, 5, 10),
  new THREE.MeshStandardMaterial({ color: 0x20252c, roughness: 0.82 }),
)
fallbackBody.position.y = 0.92
fallbackBody.castShadow = true
const fallbackHead = new THREE.Mesh(
  new THREE.SphereGeometry(0.22, 16, 12),
  new THREE.MeshStandardMaterial({ color: 0xc49a78, roughness: 0.9 }),
)
fallbackHead.position.y = 1.62
fallbackHead.castShadow = true
playerAvatar.add(fallbackBody, fallbackHead)
scene.add(playerAvatar)
let detailedAvatar: THREE.Group | undefined
void loadModel('samurai').then((model) => {
  const bounds = new THREE.Box3().setFromObject(model)
  const size = bounds.getSize(new THREE.Vector3())
  const center = bounds.getCenter(new THREE.Vector3())
  if (size.y > 0.001) model.scale.setScalar(1.8 / size.y)
  model.position.set(-center.x * model.scale.x, -bounds.min.y * model.scale.y, -center.z * model.scale.z)
  model.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.castShadow = true
      node.receiveShadow = true
    }
  })
  playerAvatar.add(model)
  fallbackBody.visible = false
  fallbackHead.visible = false
  detailedAvatar = model
}).catch((error) => {
  console.error('[RYUKO] Detailed player model failed; using visible fallback:', error)
})

const initialEye = valley.ground(0, 8) + 1.62
camera.position.set(0, initialEye, 8)
camera.lookAt(0, initialEye, 0)

const bridge = commit(
  player,
  {},
  () => {},
  (dt: number, playing: boolean) => {
    // Standalone browser builds have no Summer editor Play button. Keep the
    // controller active there; embedded editor sessions still obey Play mode.
    const active = window.parent === window || playing
    player.update(dt, active)
    update(dt)
  },
)

const clock = new THREE.Clock()
let elapsed = 0
let gameReady = false
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05)
  elapsed += dt
  // The standalone renderer owns its frame loop; do not rely on the editor
  // bridge to tick player physics or deliver keyboard movement.
  const active = window.parent === window || bridge.getMode() === 'play'
  player.update(dt, active)
  update(dt)
  valley.update(player.position)
  playerAvatar.position.copy(player.position)
  playerAvatar.rotation.y = camera.rotation.y
  // Third-person follow camera: keep Ryuko visible instead of placing the
  // camera inside the character as the original first-person controller did.
  const yaw = camera.rotation.y
  const pitch = camera.rotation.x
  const followDistance = 4.4 * Math.cos(pitch)
  camera.position.set(
    player.position.x + Math.sin(yaw) * followDistance,
    player.position.y + 1.65 + Math.sin(pitch) * 4.4,
    player.position.z + Math.cos(yaw) * followDistance,
  )
  camera.lookAt(player.position.x, player.position.y + 1.15, player.position.z)
  mountains.update(elapsed)
  grass.update(elapsed)
  water.update(player.waterDepth())
  renderer.render(scene, camera)
  if (!gameReady) {
    gameReady = true
    document.dispatchEvent(new Event('game-ready'))
  }
})

// Surface startup failures instead of leaving users with an unexplained spinner.
window.addEventListener('error', (event) => {
  console.error('[RYUKO] Runtime error:', event.error || event.message)
})
window.addEventListener('unhandledrejection', (event) => {
  console.error('[RYUKO] Unhandled startup/runtime rejection:', event.reason)
})

