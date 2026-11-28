// First-person controller: pointer-lock look, walking, sprinting, jumping and
// axis-separated collision against the voxel island.
import * as THREE from 'three';
import { CONFIG } from './config.js';

const PLAYER = CONFIG.player;
const EPS = 1e-4;
// The first mousemove after pointer lock sometimes reports the cursor's whole trip to the
// centre of the window; applying that would snap the view. Anything this large is discarded.
const LOCK_SPIKE = 260;

export class Player {
  constructor(world, camera, canvas) {
    this.world = world;
    this.camera = camera;
    this.canvas = canvas;

    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.yaw = Math.PI / 4;
    this.pitch = -0.08;
    this.enabled = false;
    this.onGround = false;
    this.keys = new Set();
    this.onFall = null;

    // Input forgiveness: a jump pressed just before landing (or just after stepping off)
    // still fires, which is what makes the controls feel immediate.
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.jumpHeld = false;

    this.eye = new THREE.Vector3();
    this.spawn();
    this.bindInput();
  }

  spawn() {
    const spawn = this.world.spawn;
    this.position.set(spawn.x, spawn.y + 0.05, spawn.z);
    this.velocity.set(0, 0, 0);
    this.yaw = Math.PI / 4;
    this.pitch = -0.06;
    this.onGround = false;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.jumpHeld = false;
    this.applyCamera();
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.jumpHeld = false;
    }
  }

  bindInput() {
    window.addEventListener('keydown', (event) => {
      if (!this.enabled) return;
      if (event.code === 'Space') event.preventDefault();
      if (event.repeat) return;
      this.keys.add(event.code);
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });
    window.addEventListener('blur', () => this.keys.clear());
    // A tab switch may not fire blur, and a held key would otherwise stay down for good.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.keys.clear();
    });

    document.addEventListener('mousemove', (event) => {
      if (!this.enabled || document.pointerLockElement !== this.canvas) return;
      const dx = event.movementX;
      const dy = event.movementY;
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
      if (Math.abs(dx) > LOCK_SPIKE || Math.abs(dy) > LOCK_SPIKE) return;
      this.look(dx, dy);
    });
  }

  look(dx, dy) {
    const sensitivity = PLAYER.sensitivity;
    this.yaw -= dx * sensitivity;
    this.pitch -= dy * sensitivity;
    const limit = Math.PI / 2 - 0.02;
    this.pitch = Math.min(limit, Math.max(-limit, this.pitch));
  }

  update(dt) {
    const keys = this.keys;
    const forwardInput = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    const strafeInput = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let wishX = -sin * forwardInput + cos * strafeInput;
    let wishZ = -cos * forwardInput - sin * strafeInput;
    const wishLength = Math.hypot(wishX, wishZ);
    if (wishLength > 0) {
      wishX /= wishLength;
      wishZ /= wishLength;
    }

    const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const speed = sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    const blend = 1 - Math.exp(-PLAYER.accel * dt);
    this.velocity.x += (wishX * speed - this.velocity.x) * blend;
    this.velocity.z += (wishZ * speed - this.velocity.z) * blend;

    const wantsJump = keys.has('Space');
    if (wantsJump && !this.jumpHeld) this.jumpBuffer = PLAYER.jumpBuffer;
    this.jumpHeld = wantsJump;
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.coyote = this.onGround ? PLAYER.coyoteTime : Math.max(0, this.coyote - dt);

    if (this.jumpBuffer > 0 && this.coyote > 0) {
      this.velocity.y = PLAYER.jumpSpeed;
      this.jumpBuffer = 0;
      this.coyote = 0;
      this.onGround = false;
    }
    this.velocity.y -= PLAYER.gravity * dt;

    const dx = this.velocity.x * dt;
    const dy = this.velocity.y * dt;
    const dz = this.velocity.z * dt;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / 0.3));
    for (let i = 0; i < steps; i++) {
      this.moveAxis('x', dx / steps);
      this.moveAxis('z', dz / steps);
      this.moveAxis('y', dy / steps);
    }

    // Standing check: the block under the feet is solid and we are not rising through it.
    const standing =
      this.velocity.y <= 0.001 &&
      this.world.isSolid(
        Math.floor(this.position.x),
        Math.floor(this.position.y - 0.04),
        Math.floor(this.position.z),
      );
    if (standing) {
      this.onGround = true;
      if (this.velocity.y < 0) this.velocity.y = 0;
    } else if (this.velocity.y !== 0) {
      this.onGround = false;
    }

    if (this.position.y < PLAYER.killY && this.onFall) this.onFall();

    this.applyCamera();
  }

  // Moves on one axis and pushes back out of any solid block it ends up inside.
  moveAxis(axis, delta) {
    if (delta === 0) return;
    this.position[axis] += delta;

    const { x, y, z } = this.position;
    const radius = PLAYER.radius;
    const height = PLAYER.height;
    const minX = Math.floor(x - radius + EPS);
    const maxX = Math.floor(x + radius - EPS);
    const minY = Math.floor(y + EPS);
    const maxY = Math.floor(y + height - EPS);
    const minZ = Math.floor(z - radius + EPS);
    const maxZ = Math.floor(z + radius - EPS);

    let limit = null;
    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          if (!this.world.isSolid(bx, by, bz)) continue;
          if (axis === 'x') {
            limit = delta > 0 ? Math.min(limit ?? Infinity, bx - radius) : Math.max(limit ?? -Infinity, bx + 1 + radius);
          } else if (axis === 'y') {
            limit = delta > 0 ? Math.min(limit ?? Infinity, by - height) : Math.max(limit ?? -Infinity, by + 1);
          } else {
            limit = delta > 0 ? Math.min(limit ?? Infinity, bz - radius) : Math.max(limit ?? -Infinity, bz + 1 + radius);
          }
        }
      }
    }

    if (limit !== null) {
      if (delta > 0) this.position[axis] = Math.min(this.position[axis], limit - EPS);
      else this.position[axis] = Math.max(this.position[axis], limit + EPS);
      this.velocity[axis] = 0;
      if (axis === 'y' && delta < 0) this.onGround = true;
    }
  }

  applyCamera() {
    this.camera.rotation.order = 'YXZ';
    this.eye.set(this.position.x, this.position.y + PLAYER.eyeHeight, this.position.z);
    this.camera.position.copy(this.eye);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  getLookDirection(target = new THREE.Vector3()) {
    return this.camera.getWorldDirection(target);
  }
}
