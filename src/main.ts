import * as THREE from 'three'
import { edit } from './live'
import { createValley } from './valley'
import { createMountains } from './mountains'
import { createWater } from './water'
import { createGrass } from './grass'
import { createPlayer, type RideInput } from './player'
import { createSound } from './sound'
import { loadModel, placeModels, type ModelInstance } from './models'
import { createWebPlayable } from './webPlayable'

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
  private elapsed = 0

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

  public mounted = false
  public heading = 0

  // The player controller owns the shared position and movement input.
  public update(delta: number, input: RideInput, ground: (x:number,z:number)=>number, blocks: (x:number,z:number,feetY?:number,eyeHeight?:number)=>boolean): number | undefined {
    const dt = Math.max(0, Math.min(delta, 0.05))
    this.elapsed += dt
    if (input.interact && input.active) {
      if (!this.mounted && Math.hypot(input.position.x-this.horseGroup.position.x,input.position.z-this.horseGroup.position.z) <= 3.2) {
        this.mounted = true
        this.heading = 0
        this.horseGroup.position.copy(input.position)
        this.state = HorseState.WALK
      } else if (this.mounted) {
        this.mounted = false
        this.state = HorseState.IDLE
        return undefined
      }
    }
    if (!this.mounted) return undefined
    if (!input.active) return this.heading
    this.heading += input.steer * 1.9 * dt
    const throttle = input.throttle
    this.speed = throttle > .05 ? (Math.abs(throttle) > .9 ? 12 : 6) : throttle < -.05 ? -3.5 : 0
    this.state = this.speed === 0 ? HorseState.IDLE : Math.abs(this.speed) > 8 ? HorseState.GALLOP : HorseState.WALK
    const forward = new THREE.Vector3(Math.sin(this.heading),0,-Math.cos(this.heading))
    const candidate = input.position.clone().addScaledVector(forward,this.speed*dt)
    candidate.y = ground(candidate.x,candidate.z)
    if (candidate.x*candidate.x + candidate.z*candidate.z <= 104*104 && !blocks(candidate.x,candidate.z,candidate.y,1.8)) {
      input.position.copy(candidate)
    } else {
      this.speed = 0
    }
    this.horseGroup.position.copy(input.position)
    this.horseGroup.rotation.y = this.heading
    const gait = this.speed === 0 ? 0 : Math.sin(this.elapsed * (Math.abs(this.speed)>8 ? 12 : 7)) * (Math.abs(this.speed)>8 ? .62 : .3)
    const body = this.horseGroup.children[0]
    if (body) {
      body.rotation.z = gait * .08
      const legs = body.children
      if (legs.length > 5) {
        ;(legs[4] as THREE.Mesh).rotation.z = gait
        ;(legs[5] as THREE.Mesh).rotation.z = -gait
      }
    }
    this.horseArmor.visible = this.mounted
    return this.heading
  }
}

// Create horse mount instance
const horseMount = new HorseMount()

// ============================================================================
// COMBAT AND GAME SYSTEMS
// ============================================================================

// Update loop
const update = (_dt: number) => {}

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

// Load giant snake boss (procedural)
// Do not dismiss the loading screen until the actual protagonist GLB has
// either loaded or failed and the first world frame has rendered.
let worldRendered = false
let snakeReady = false
let protagonistReady = false
let gameReady = false
function signalGameReady() {
  if (gameReady || !worldRendered || !snakeReady || !protagonistReady) return
  gameReady = true
  document.dispatchEvent(new Event('game-ready'))
}

loadGiantSnake().then(() => {
  console.log('Giant snake boss loaded')
  snakeReady = true
  signalGameReady()
}).catch((e) => { console.error('Failed to load giant snake:', e); snakeReady = true; signalGameReady() })

// Environment enhancement

// ============================================================================
// RYUKO_BOOTSTRAP_V1
// Build and commit the playable world before the first frame. Without this
// transaction the Summer bridge rolls back the draft scene and the page
// remains on its loading overlay.
const valley = part('valley', createValley, scene, renderer)
scene.add(horseMount.horseGroup)
horseMount.horseGroup.position.set(2, valley.ground(2, 2), 2)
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
playerAvatar.userData.isSamurai = true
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
const webPlayable = createWebPlayable({
  scene,
  camera,
  canvas,
  player,
  avatar: playerAvatar,
  ground: valley.ground,
  blocks: view.blocks,
})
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
  model.name = 'RYUKO_SAMURAI_GLB'
  model.userData.isSamurai = true
  playerAvatar.add(model)
  fallbackBody.visible = false
  fallbackHead.visible = false
  detailedAvatar = model
  protagonistReady = true
  signalGameReady()
}).catch((error) => {
  console.error('[RYUKO] Detailed player model failed; using visible fallback:', error)
  protagonistReady = true
  signalGameReady()
})

// Use the existing beast GLB as the first live enemy in the valley.
void placeModels(scene, [
  { key: 'beast' as ModelInstance['key'], x: 9, z: -5, yaw: 1.047 },
]).then(([beast]) => {
  if (beast) webPlayable.setEnemy(beast)
}).catch((error) => console.error('[RYUKO] Enemy model loading failed:', error))

const initialEye = valley.ground(0, 8) + 1.62
camera.position.set(0, initialEye, 8)
camera.lookAt(0, initialEye, 0)

const bridge = commit(
  player,
  {},
  () => {},
  // The renderer loop below owns gameplay updates; do not step movement twice.
  () => {},
)

const clock = new THREE.Clock()
let elapsed = 0
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05)
  elapsed += dt
  // The standalone renderer owns its frame loop; do not rely on the editor
  // bridge to tick player physics or deliver keyboard movement.
  const active = window.parent === window || bridge.getMode() === 'play'
  player.update(dt, active, (input) => horseMount.update(input.dt, input, valley.ground, view.blocks))
  update(dt)
  webPlayable.update(dt)
  valley.update(player.position)
  playerAvatar.position.copy(player.position)
  if (horseMount.mounted) playerAvatar.position.y += 1.45
  playerAvatar.rotation.y = horseMount.mounted ? horseMount.heading : camera.rotation.y
  // Third-person follow camera: keep Ryuko visible instead of placing the
  // camera inside the character as the original first-person controller did.
  const yaw = camera.rotation.y
  const pitch = camera.rotation.x
  const followDistance = (horseMount.mounted ? 5.2 : 4.4) * Math.cos(pitch)
  const cameraHeight = horseMount.mounted ? 3.05 : 1.65
  const targetHeight = horseMount.mounted ? 2.55 : 1.15
  camera.position.set(
    player.position.x + Math.sin(yaw) * followDistance,
    player.position.y + cameraHeight + Math.sin(pitch) * (horseMount.mounted ? 5.2 : 4.4),
    player.position.z + Math.cos(yaw) * followDistance,
  )
  camera.lookAt(player.position.x, player.position.y + targetHeight, player.position.z)
  mountains.update(elapsed)
  grass.update(elapsed)
  water.update(player.waterDepth())
  renderer.render(scene, camera)
  worldRendered = true
  signalGameReady()
})

// Surface startup failures instead of leaving users with an unexplained spinner.
window.addEventListener('error', (event) => {
  console.error('[RYUKO] Runtime error:', event.error || event.message)
})
window.addEventListener('unhandledrejection', (event) => {
  console.error('[RYUKO] Unhandled startup/runtime rejection:', event.reason)
})

