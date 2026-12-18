import * as THREE from 'three'

export namespace combat {
  // Weapon types
  export enum WeaponType {
    KATANA = 'katana',
    SWORD = 'sword',
    AXE = 'axe',
    SPEAR = 'spear'
  }

  // Weapon properties interface
  export interface WeaponProperties {
    type: WeaponType
    damage: number
    range: number
    swingSpeed: number
    slashAnimation: string
  }

  // Default katana properties
  export const katana: WeaponProperties = {
    type: WeaponType.KATANA,
    damage: 25,
    range: 3,
    swingSpeed: 0.8,
    slashAnimation: 'katana_slash'
  }

  // Default sword properties
  export const sword: WeaponProperties = {
    type: WeaponType.SWORD,
    damage: 20,
    range: 4,
    swingSpeed: 1.0,
    slashAnimation: 'sword_slash'
  }

  // Boss properties interface
  export interface BossProperties {
    maxHealth: number
    currentHealth: number
    name: string
    displayName: string
    modelKey: string
    defeated: boolean
    deathSequence: string
  }

  // Boss fight class
  export class BossFight {
    public boss: THREE.Mesh | null = null
    public properties: BossProperties
    public onDefeated: ((boss: BossProperties) => void) | null = null

    constructor(name: string, maxHealth: number, modelKey: string, position: THREE.Vector3) {
      this.properties = {
        maxHealth: maxHealth,
        currentHealth: maxHealth,
        name: name,
        displayName: name,
        modelKey: modelKey,
        defeated: false,
        deathSequence: 'death'
      }

      // Create boss mesh (placeholder)
      const bossGeometry = new THREE.BoxGeometry(2, 3, 2)
      const bossMaterial = new THREE.MeshStandardMaterial({
        color: 0xff0000,
        roughness: 0.5,
        metalness: 0.3
      })
      this.boss = new THREE.Mesh(bossGeometry, bossMaterial)
      this.boss.position.copy(position)
      this.boss.name = 'boss_' + name
      this.boss.castShadow = true
      this.boss.receiveShadow = true
    }

    // Apply damage to boss
    public takeDamage(amount: number): boolean {
      this.properties.currentHealth -= amount

      if (this.properties.currentHealth <= 0 && !this.properties.defeated) {
        this.defeated()
        return true
      }
      return false
    }

    // Boss defeated - trigger death sequence
    private defeated(): void {
      this.properties.defeated = true
      this.properties.currentHealth = 0

      // Trigger death sequence
      if (this.onDefeated) {
        this.onDefeated(this.properties)
      }
    }

    // Get current health percentage
    public getHealthPercent(): number {
      return this.properties.currentHealth / this.properties.maxHealth
    }
  }

  // Weapon class
  export class Weapon {
    public type: WeaponType
    public damage: number
    public range: number
    public swingSpeed: number
    public mesh: THREE.Mesh | null = null
    public swingProgress: number = 0
    public isSwinging: boolean = false

    constructor(properties: WeaponProperties) {
      this.type = properties.type
      this.damage = properties.damage
      this.range = properties.range
      this.swingSpeed = properties.swingSpeed

      // Create weapon mesh
      const weaponGeometry = new THREE.BoxGeometry(0.5, 2, 0.1)
      const weaponMaterial = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: 0.9,
        roughness: 0.4
      })
      this.mesh = new THREE.Mesh(weaponGeometry, weaponMaterial)
      if (this.mesh) {
        this.mesh.name = 'weapon_' + this.type
      }
    }

    // Start swing animation
    public startSwing(): void {
      this.isSwinging = true
      this.swingProgress = 0
    }

    // Update swing animation
    public updateSwing(dt: number): void {
      if (!this.isSwinging) return

      this.swingProgress += dt * this.swingSpeed

      // Complete swing cycle
      if (this.swingProgress >= Math.PI * 2) {
        this.isSwinging = false
        this.swingProgress = 0
      }
    }

    // Check if swing hits an entity
    public checkHit(target: { position: THREE.Vector3, radius?: number }): boolean {
      if (!this.mesh || !this.isSwinging) return false

      const weaponPos = this.mesh.position
      const targetPos = target.position
      const distance = weaponPos.distanceTo(targetPos)

      // Simple hit detection within range
      const effectiveRange = this.range + (target.radius || 0)
      return distance < effectiveRange
    }
  }

  // Special effects class
  export class CombatEffects {
    private particleSystems: THREE.Group[] = []

    // Create explosion effect at position
    public createExplosion(position: THREE.Vector3, color: THREE.Color = new THREE.Color(0xff6600), size: number = 2): THREE.Group {
      const group = new THREE.Group()
      group.position.copy(position)

      const particleCount = 50
      const geometry = new THREE.BufferGeometry()
      const positions = new Float32Array(particleCount * 3)
      const colors = new Float32Array(particleCount * 3)
      const sizes = new Float32Array(particleCount)

      for (let i = 0; i < particleCount; i++) {
        const i3 = i * 3
        // Random position around origin
        const theta = Math.random() * Math.PI * 2
        const phi = Math.acos(2 * Math.random() - 1)
        const radius = Math.random() * size
        positions[i3] = radius * Math.sin(phi) * Math.cos(theta)
        positions[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta)
        positions[i3 + 2] = radius * Math.cos(phi)

        // Orange/red color
        colors[i3] = color.r
        colors[i3 + 1] = color.g
        colors[i3 + 2] = color.b

        // Size
        sizes[i] = Math.random() * 0.5 + 0.2
      }

      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1))

      const material = new THREE.ShaderMaterial({
        uniforms: {
          time: { value: 0 },
          color: { value: color }
        },
        vertexShader: `
          attribute float size;
          varying float vSize;
          varying vec3 vColor;
          void main() {
            vSize = size;
            vColor = color;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = size * 30.0;
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          uniform float time;
          void main() {
            float alpha = 1.0 - smoothstep(0.0, 2.0, time);
            gl_FragColor = vec4(vColor, alpha);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthTest: true
      })

      const particles = new THREE.Points(geometry, material)
      group.add(particles)

      // Animate explosion
      let time = 0
      const animate = () => {
        time += 0.016
        material.uniforms.time.value = time
        if (time < 2.0) {
          requestAnimationFrame(animate)
        }
      }
      requestAnimationFrame(animate)

      this.particleSystems.push(group)
      return group
    }

    // Update effects each frame
    public update(delta: number): void {
      this.particleSystems.forEach(system => {
        // Systems automatically manage their lifecycle
      })
    }
  }

  // Finisher types
  export enum FinisherType {
    SLASH = 'slash',
    THRUST = 'thrust',
    EXECUTION = 'execution',
    BLAST = 'blast'
  }

  // Finisher result interface
  export interface FinisherResult {
    type: FinisherType
    damage: number
    cameraShake: number
    effect: THREE.Object3D | null
  }

  // Perform a finishing move on a defeated target
  export function performFinisher(
    weapon: Weapon,
    target: THREE.Mesh,
    bossFight: BossFight | null
  ): FinisherResult {
    const result: FinisherResult = {
      type: FinisherType.SLASH,
      damage: weapon.damage * 2,
      cameraShake: 5,
      effect: null
    }

    // Determine finisher type based on situation
    if (bossFight && bossFight.properties.defeated) {
      result.type = FinisherType.EXECUTION
      result.damage = bossFight.properties.maxHealth
    }

    // Create visual effect
    if (result.damage > 50) {
      result.effect = new THREE.AxesHelper(5)
    }

    return result
  }

  // Boss perspective camera
  export class BossPerspectiveCamera {
    private camera: THREE.PerspectiveCamera
    private originalFov: number
    private targetBoss: THREE.Mesh
    private isActive: boolean = false
    private transitionProgress: number = 0
    private onComplete: ((success: boolean) => void) | null = null

    constructor(bossMesh: THREE.Mesh, originalCamera: THREE.PerspectiveCamera) {
      this.originalFov = originalCamera.fov
      this.targetBoss = bossMesh

      this.camera = new THREE.PerspectiveCamera(
        75,
        window.innerWidth / window.innerHeight,
        0.1,
        1000
      )
      this.camera.position.set(0, 2, 5)
      this.camera.lookAt(bossMesh.position)
    }

    // Activate boss perspective
    public activate(): void {
      this.isActive = true
      this.transitionProgress = 0
      console.log('Boss perspective activated')
    }

    // Deactivate and return to original camera
    public deactivate(): void {
      this.isActive = false
      this.transitionProgress = 1
      console.log('Boss perspective deactivated')
    }

    // Update transition
    public update(delta: number): void {
      if (!this.isActive) return
      this.transitionProgress += delta * 2
      if (this.transitionProgress >= 1) {
        this.transitionProgress = 1
        this.deactivate()
      }
    }
  }
}