// First-person controls: pointer lock, walking, gravity and voxel collision.

import * as THREE from 'three';
import { CONFIG } from './config.js';

const P = CONFIG.player;

export class Player {
  constructor(camera, canvas) {
    this.camera = camera;
    this.canvas = canvas;
    this.position = new THREE.Vector3(0.5, 6, 0.5);
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.keys = new Set();
    this.enabled = false;
    this.locked = false;
    this.onLockChange = null;
    this.onRestart = null;
    this.camera.rotation.order = 'YXZ';
    this.bindInput();
  }

  spawnAt(world, lookAt = new THREE.Vector3(0, 0, 0)) {
    const { x, y, z } = world.spawn;
    this.position.set(x, y + 0.05, z);
    this.velocity.set(0, 0, 0);
    this.onGround = false;
    const dx = lookAt.x - this.position.x;
    const dz = lookAt.z - this.position.z;
    this.yaw = Math.atan2(-dx, -dz);
    this.pitch = -0.06;
    this.syncCamera();
  }

  bindInput() {
    window.addEventListener('keydown', (event) => {
      if (event.repeat) return;
      this.keys.add(event.code);
      if (event.code === 'Space' && this.enabled) event.preventDefault();
      if (event.code === 'KeyR' && this.onRestart) this.onRestart();
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (this.onLockChange) this.onLockChange(this.locked);
    });

    document.addEventListener('mousemove', (event) => {
      if (!this.locked || !this.enabled) return;
      this.yaw -= event.movementX * P.mouseSensitivity;
      this.pitch -= event.movementY * P.mouseSensitivity;
      this.pitch = Math.max(-P.pitchLimit, Math.min(P.pitchLimit, this.pitch));
    });
  }

  requestLock() {
    if (document.pointerLockElement !== this.canvas) {
      const result = this.canvas.requestPointerLock();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    }
  }

  releaseLock() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  update(dt, world) {
    if (!this.enabled) return;

    const keys = this.keys;
    const forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    const strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const speed = sprint ? P.sprintSpeed : P.walkSpeed;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let wishX = -sin * forward + cos * strafe;
    let wishZ = -cos * forward - sin * strafe;
    const length = Math.hypot(wishX, wishZ);
    if (length > 1e-4) {
      wishX = (wishX / length) * speed;
      wishZ = (wishZ / length) * speed;
    } else {
      wishX = 0;
      wishZ = 0;
    }

    const grip = 1 - Math.exp(-P.acceleration * dt);
    this.velocity.x += (wishX - this.velocity.x) * grip;
    this.velocity.z += (wishZ - this.velocity.z) * grip;

    if (keys.has('Space') && this.onGround) {
      this.velocity.y = P.jumpSpeed;
      this.onGround = false;
    }

    this.velocity.y -= P.gravity * dt;
    if (this.velocity.y < -P.terminalVelocity) this.velocity.y = -P.terminalVelocity;

    this.moveAxis('x', this.velocity.x * dt, world);
    this.moveAxis('z', this.velocity.z * dt, world);
    this.moveAxis('y', this.velocity.y * dt, world);

    this.syncCamera();
  }

  moveAxis(axis, delta, world) {
    if (delta === 0) return;
    const before = this.position[axis];
    this.position[axis] = before + delta;
    if (this.collides(world)) {
      this.position[axis] = before;
      if (axis === 'y') {
        if (delta < 0) this.onGround = true;
        this.velocity.y = 0;
      } else {
        this.velocity[axis] = 0;
      }
    } else if (axis === 'y' && delta < 0) {
      this.onGround = false;
    }
  }

  collides(world) {
    const r = P.radius;
    const x0 = Math.floor(this.position.x - r);
    const x1 = Math.floor(this.position.x + r);
    const z0 = Math.floor(this.position.z - r);
    const z1 = Math.floor(this.position.z + r);
    const y0 = Math.floor(this.position.y + 0.001);
    const y1 = Math.floor(this.position.y + P.height);
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          if (world.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  get eyePosition() {
    return new THREE.Vector3(
      this.position.x,
      this.position.y + P.eyeHeight,
      this.position.z,
    );
  }

  syncCamera() {
    this.camera.position.set(
      this.position.x,
      this.position.y + P.eyeHeight,
      this.position.z,
    );
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  reset(world) {
    this.spawnAt(world);
    this.enabled = false;
  }
}
