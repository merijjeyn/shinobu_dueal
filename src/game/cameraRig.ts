/**
 * CameraRig — third-person duel camera. Sits behind the player relative to
 * the enemy (classic soft lock-on), eases yaw/distance, frames both fighters,
 * and supports trauma-based shake. Also provides a slow cinematic orbit for
 * the character-select screen.
 */

import * as THREE from 'three';

export class CameraRig {
  private yaw = 0;
  private trauma = 0;
  private pos = new THREE.Vector3(0, 7, 16);
  private look = new THREE.Vector3();
  private t = 0;

  constructor(private camera: THREE.PerspectiveCamera) {}

  shake(amount: number) {
    this.trauma = Math.min(1.2, this.trauma + amount);
  }

  /** cinematic orbit around the arena (menu / select screen) */
  updateOrbit(dt: number) {
    this.t += dt;
    const a = this.t * 0.07;
    const target = new THREE.Vector3(Math.cos(a) * 26, 9.5, Math.sin(a) * 26);
    this.pos.lerp(target, 1 - Math.pow(0.02, dt));
    this.look.lerp(new THREE.Vector3(0, 1.5, 0), 1 - Math.pow(0.02, dt));
    this.apply(dt);
  }

  updateFight(dt: number, playerPos: THREE.Vector3, enemyPos: THREE.Vector3) {
    this.t += dt;
    // desired yaw: camera on the opposite side of the enemy
    const dx = playerPos.x - enemyPos.x;
    const dz = playerPos.z - enemyPos.z;
    const desiredYaw = Math.atan2(dx, dz);
    let diff = desiredYaw - this.yaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.yaw += diff * Math.min(1, 2.2 * dt);

    const sep = Math.hypot(dx, dz);
    const dist = THREE.MathUtils.clamp(7 + sep * 0.3, 7.5, 13);
    // low-ish camera + raised look target keeps the night horizon (moon,
    // torii, shards) in the top band of the frame instead of 100% floor
    const height = 4.3 + sep * 0.14;

    const target = new THREE.Vector3(
      playerPos.x + Math.sin(this.yaw) * dist,
      playerPos.y + height,
      playerPos.z + Math.cos(this.yaw) * dist
    );
    this.pos.lerp(target, 1 - Math.pow(0.001, dt));

    const lookTarget = new THREE.Vector3(
      playerPos.x * 0.62 + enemyPos.x * 0.38,
      playerPos.y * 0.6 + 1.9,
      playerPos.z * 0.62 + enemyPos.z * 0.38
    );
    this.look.lerp(lookTarget, 1 - Math.pow(0.001, dt));
    this.apply(dt);
  }

  /** camera yaw for camera-relative movement input */
  getYaw(): number {
    return this.yaw;
  }

  private apply(dt: number) {
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    const s = this.trauma * this.trauma;
    const time = this.t * 47;
    const off = new THREE.Vector3(
      (Math.sin(time * 1.1) + Math.sin(time * 2.3) * 0.5) * 0.22 * s,
      (Math.cos(time * 1.7) + Math.sin(time * 2.9) * 0.5) * 0.18 * s,
      0
    );
    this.camera.position.copy(this.pos).add(off);
    this.camera.lookAt(this.look);
    this.camera.rotation.z += (Math.sin(time * 1.3) * 0.012) * s;
  }
}
