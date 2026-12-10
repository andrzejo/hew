import RAPIER from '@dimforge/rapier3d-compat'
import { Vector3, type BufferGeometry, type Matrix4 } from 'three'
import { horizontalBasis, type V3 } from '../tools/cameraWalkMath'
import type { FlyKey } from './flyNavigation'

const RADIUS = 0.3
const HEIGHT = 1.8
const EYE_HEIGHT = 1.65
const EYE_OFFSET = EYE_HEIGHT - HEIGHT / 2
const SKIN = 0.005
const MAX_STEP_HEIGHT = 0.5
const MIN_STEP_DEPTH = 0.15
const WALK_SPEED = 2
const GRAVITY = 9.81
const TERMINAL_SPEED = 30
const UP = { x: 0, y: 0, z: 1 }

let initialization: Promise<void> | undefined

export function initFirstPersonPhysics(): Promise<void> {
  initialization ??= RAPIER.init().catch((error: unknown) => {
    initialization = undefined
    throw error
  })
  return initialization
}

export type CollisionMesh = (geometry: BufferGeometry, matrix: Matrix4) => void

export class FirstPersonNavigation {
  private readonly world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  private readonly controller = this.world.createCharacterController(SKIN)
  private readonly player: RAPIER.Collider
  private readonly surfaces: RAPIER.Collider[] = []
  private verticalSpeed = 0
  private highestSurface = 0

  constructor() {
    this.player = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(HEIGHT / 2 - RADIUS, RADIUS)
        .setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }),
    )
    this.controller.setUp(UP)
    this.controller.enableAutostep(MAX_STEP_HEIGHT, MIN_STEP_DEPTH, false)
    this.controller.enableSnapToGround(0.08)
  }

  updateSurfaces(visit: (add: CollisionMesh) => void, eye: V3): void {
    for (const surface of this.surfaces) this.world.removeCollider(surface, false)
    this.surfaces.length = 0
    const point = new Vector3()
    let floor = 0
    this.highestSurface = 0
    visit((geometry, matrix) => {
      const positions = geometry.getAttribute('position')
      if (!positions || positions.count < 3) return
      const vertices = new Float32Array(positions.count * 3)
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(matrix)
        const offset = i * 3
        vertices[offset] = point.x
        vertices[offset + 1] = point.y
        vertices[offset + 2] = point.z
        floor = Math.min(floor, point.z)
        this.highestSurface = Math.max(this.highestSurface, point.z)
      }
      const index = geometry.getIndex()
      const triangles = index
        ? Uint32Array.from(index.array)
        : Uint32Array.from({ length: positions.count }, (_, i) => i)
      if (triangles.length < 3) return
      this.surfaces.push(this.world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, triangles)))
    })
    // At or below the lowest visible surface, so it cannot hide a real basement.
    floor = Math.min(floor, eye[2] - EYE_OFFSET - HEIGHT / 2 - SKIN)
    this.surfaces.push(this.world.createCollider(
      new RAPIER.ColliderDesc(new RAPIER.HalfSpace(UP)).setTranslation(0, 0, floor),
    ))
    this.world.updateSceneQueries()
  }

  spawn(eye: V3): V3 {
    this.verticalSpeed = 0
    if (this.place(eye)) return eye
    // An orbit camera can start with the bottom of the capsule through the floor.
    const raisedEye: V3 = [eye[0], eye[1], eye[2] + EYE_HEIGHT]
    if (this.place(raisedEye)) return raisedEye
    // Start the fall above the model if both nearby positions intersect it.
    const aboveModel: V3 = [eye[0], eye[1], this.highestSurface + EYE_HEIGHT + 2 * SKIN]
    this.place(aboveModel)
    return aboveModel
  }

  private place(eye: V3): boolean {
    const position = { x: eye[0], y: eye[1], z: eye[2] - EYE_OFFSET }
    this.player.setTranslation(position)
    this.world.updateSceneQueries()
    return this.world.intersectionWithShape(
      position, this.player.rotation(), this.player.shape, undefined, undefined, this.player,
    ) === null
  }

  step(dt: number, yaw: number, held: ReadonlySet<FlyKey>, sprint: boolean): V3 {
    const forwardInput = Number(held.has('forward')) - Number(held.has('back'))
    const rightInput = Number(held.has('right')) - Number(held.has('left'))
    const { forward, right } = horizontalBasis(yaw)
    const speed = WALK_SPEED * (sprint ? 2 : 1)
    const stride = speed * dt / Math.max(1, Math.hypot(forwardInput, rightInput))
    const dx = (forwardInput * forward[0] + rightInput * right[0]) * stride
    const dy = (forwardInput * forward[1] + rightInput * right[1]) * stride

    this.verticalSpeed = Math.max(-TERMINAL_SPEED, this.verticalSpeed - GRAVITY * dt)
    this.controller.computeColliderMovement(this.player, { x: dx, y: dy, z: this.verticalSpeed * dt })
    const movement = this.controller.computedMovement()
    if (this.controller.computedGrounded()) this.verticalSpeed = 0
    const position = this.player.translation()
    const next = { x: position.x + movement.x, y: position.y + movement.y, z: position.z + movement.z }
    this.player.setTranslation(next)
    this.world.updateSceneQueries()
    return [next.x, next.y, next.z + EYE_OFFSET]
  }

  dispose(): void {
    this.world.removeCharacterController(this.controller)
    this.world.free()
  }
}
