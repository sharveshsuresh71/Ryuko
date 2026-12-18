// ============================================================================
// JOLT PHYSICS - Main Physics System (Simplified)
// ============================================================================
// A lightweight physics system integrated with Three.js.
// Provides rigid body dynamics, collisions, and simulation similar to Jolt Physics.
// ============================================================================

import * as THREE from 'three'

// ============================================================================
// PHYSICS CONFIGURATION
// ============================================================================

// Physics world settings
export const GRAVITY = new THREE.Vector3(0, -9.81, 0)
export const TIME_STEP = 1 / 60
export const SUB_STEPS = 3

// Physics body types
export enum BodyType {
  DYNAMIC = 'dynamic',
  STATIC = 'static',
  KINEMATIC = 'kinematic',
}

// Shape types
export enum ShapeType {
  SPHERE = 'sphere',
  BOX = 'box',
  CYLINDER = 'cylinder',
}

// Physics body description
export interface PhysicsBodyDesc {
  bodyType: BodyType
  shapeType: ShapeType
  size: THREE.Vector3 // radius for sphere, half-extents for box, radius+height for cylinder
  mass: number
  position: THREE.Vector3
  rotation: THREE.Quaternion
  friction?: number
  restitution?: number
  name?: string
}

// Physics body result
export interface PhysicsBody {
  id: number
  mesh: THREE.Mesh
  bodyType: BodyType
  position: THREE.Vector3
  rotation: THREE.Quaternion
  velocity: THREE.Vector3
  angularVelocity: THREE.Vector3
  force: THREE.Vector3
  torque: THREE.Vector3
  isAwake: boolean
  isSleeping: boolean
}

// ============================================================================
// PHYSICS WORLD CLASS
// ============================================================================

export class PhysicsWorld {
  private accumulatedTime: number = 0
  private bodies: Map<number, PhysicsBody> = new Map()
  private bodyIdCounter: number = 0
  private fixedTimeStep: number
  private maxSubSteps: number

  constructor() {
    this.fixedTimeStep = TIME_STEP
    this.maxSubSteps = SUB_STEPS
  }

  // Create a new physics body
  createBody(desc: PhysicsBodyDesc): PhysicsBody {
    const id = this.bodyIdCounter++

    // Create Three.js mesh based on shape type
    let mesh: THREE.Mesh
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      friction: desc.friction ?? 0.5,
      restitution: desc.restitution ?? 0.2,
    })

    switch (desc.shapeType) {
      case ShapeType.SPHERE: {
        const radius = desc.size.x
        const geometry = new THREE.SphereGeometry(radius, 16, 16)
        mesh = new THREE.Mesh(geometry, material)
        mesh.scale.set(radius, radius, radius)
        break
      }
      case ShapeType.BOX: {
        const halfExtents = new THREE.Vector3(
          desc.size.x,
          desc.size.y,
          desc.size.z
        )
        const geometry = new THREE.BoxGeometry(
          halfExtents.x * 2,
          halfExtents.y * 2,
          halfExtents.z * 2
        )
        mesh = new THREE.Mesh(geometry, material)
        break
      }
      case ShapeType.CYLINDER: {
        const radius = desc.size.x
        const height = desc.size.y
        const geometry = new THREE.CylinderGeometry(radius, radius, height, 16, 1, true)
        mesh = new THREE.Mesh(geometry, material)
        break
      }
      default:
        const geometry = new THREE.BoxGeometry(1, 1, 1)
        mesh = new THREE.Mesh(geometry, material)
    }

    // Set initial position and rotation
    mesh.position.copy(desc.position)
    mesh.rotation.copy(desc.rotation.toArray())
    mesh.castShadow = true
    mesh.receiveShadow = true

    // Create physics body object
    const body: PhysicsBody = {
      id,
      mesh,
      bodyType: desc.bodyType,
      position: desc.position.clone(),
      rotation: desc.rotation.clone(),
      velocity: new THREE.Vector3(0, 0, 0),
      angularVelocity: new THREE.Vector3(0, 0, 0),
      force: new THREE.Vector3(0, 0, 0),
      torque: new THREE.Vector3(0, 0, 0),
      isAwake: true,
      isSleeping: false,
    }

    // If kinematic or dynamic, mark as awake
    if (desc.bodyType !== BodyType.STATIC) {
      body.isAwake = true
    }

    // Add to world
    this.bodies.set(id, body)

    return body
  }

  // Remove a physics body
  removeBody(bodyId: number): boolean {
    const body = this.bodies.get(bodyId)
    if (!body) return false

    // Remove from Three.js scene
    if (body.mesh && body.mesh.scene) {
      body.mesh.scene.remove(body.mesh)
    }

    // Delete the body
    this.bodies.delete(bodyId)
    return true
  }

  // Update the physics simulation
  update(deltaTime: number): void {
    this.accumulatedTime += deltaTime

    // Fixed-step simulation
    while (this.accumulatedTime >= this.fixedTimeStep) {
      this.simulate(this.fixedTimeStep)
      this.accumulatedTime -= this.fixedTimeStep
    }

    // Interpolate positions for rendering
    this.syncBodies()
  }

  // Internal simulation step
  private simulate(step: number): void {
    // Apply gravity to all dynamic bodies
    for (const body of this.bodies.values()) {
      if (body.bodyType === BodyType.DYNAMIC && body.isAwake) {
        // Apply gravity force
        body.velocity.addScaledVector(GRAVITY, step)

        // Apply velocity damping (friction)
        const damping = 0.1
        body.velocity.multiplyScalar(1 - damping * step)

        // Limit velocity to prevent tunneling
        const maxVelocity = 50
        const velocityLen = body.velocity.length()
        if (velocityLen > maxVelocity) {
          body.velocity.multiplyScalar(maxVelocity / velocityLen)
        }
      }
    }

    // Update body positions from mesh
    for (const body of this.bodies.values()) {
      if (body.isAwake) {
        // Simple position integration
        body.position.addScaledVector(body.velocity, step)

        // Simple rotation integration
      }
    }
  }

  // Sync physics bodies with Three.js meshes
  private syncBodies(): void {
    for (const body of this.bodies.values()) {
      if (body.mesh) {
        // Sync position
        body.mesh.position.copy(body.position)

        // Sync rotation
        body.mesh.rotation.set(
          body.rotation.x,
          body.rotation.y,
          body.rotation.z
        )
      }
    }
  }

  // Get a body by ID
  getBody(id: number): PhysicsBody | undefined {
    return this.bodies.get(id)
  }

  // Get all bodies
  getAllBodies(): PhysicsBody[] {
    return Array.from(this.bodies.values())
  }

  // Check collision between two bodies (simple AABB check)
  checkCollision(bodyA: PhysicsBody, bodyB: PhysicsBody): boolean {
    const posA = bodyA.mesh.position
    const posB = bodyB.mesh.position

    // Simple distance check
    const distance = posA.distanceTo(posB)

    // Get approximate sizes
    const sizeA = bodyA.mesh.geometry?.boundary.box?.max?.clone().sub(
      bodyA.mesh.geometry?.boundary.box?.min
    ) ?? new THREE.Vector3(1, 1, 1)
    const sizeB = bodyB.mesh.geometry?.boundary.box?.max?.clone().sub(
      bodyB.mesh.geometry?.boundary.box?.min
    ) ?? new THREE.Vector3(1, 1, 1)

    // Check if spheres overlap
    const combinedRadius = sizeA.length() / 2 + sizeB.length() / 2
    return distance < combinedRadius
  }

  // Raycast from a point in a direction
  raycast(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number
  ): { body: PhysicsBody | null; point: THREE.Vector3 | null; normal: THREE.Vector3 | null } | null {
    let closestBody: PhysicsBody | null = null
    let closestPoint: THREE.Vector3 | null = null
    let closestNormal: THREE.Vector3 | null = null
    let closestDistance = maxDistance

    for (const body of this.bodies.values()) {
      if (!body.mesh) continue

      // Simple sphere-ray intersection
      const toBody = new THREE.Vector3()
      body.mesh.position.sub(origin, toBody)

      // Project onto direction
      const proj = toBody.dot(direction.normalize())

      // If projection is behind the ray, skip
      if (proj < 0) continue

      // If projection is beyond max distance, skip
      if (proj > maxDistance) continue

      // Calculate closest point
      const closestPointLocal = new THREE.Vector3()
      direction.multiplyScalar(proj, closestPointLocal)
      origin.add(closestPointLocal, closestPointLocal)

      // Check distance from closest point to body center
      const distance = closestPointLocal.distanceTo(body.mesh.position)

      // Get body size
      const size = body.mesh.geometry?.boundary.box?.max?.clone().sub(
        body.mesh.geometry?.boundary.box?.min
      ) ?? new THREE.Vector3(1, 1, 1)
      const radius = Math.max(size.x, size.y, size.z) / 2

      // If within radius, consider as collision
      if (distance < radius && proj > 0 && proj < maxDistance) {
        if (proj < closestDistance) {
          closestDistance = proj
          closestBody = body
          // Calculate normal
          const normal = new THREE.Vector3()
          body.mesh.position.sub(closestPointLocal, normal).normalize()
          closestPoint = closestPointLocal.clone()
          closestNormal = normal
        }
      }
    }

    if (closestBody) {
      return {
        body: closestBody,
        point: closestPoint,
        normal: closestNormal,
      }
    }

    return null
  }
}

// Create default physics world instance
export const physicsWorld = new PhysicsWorld()

// Export types
export type { PhysicsBodyDesc, PhysicsBody, BodyType, ShapeType }