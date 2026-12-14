import * as THREE from 'three';
import { soundFX } from './cube.js';

/**
 * CubePhysics — Smooth 60FPS Hand-Grabbing, Throwing with Gravity/Bounce,
 * Virtual Table Landing, Out-of-Bounds Detection & Magnetic Arc Recall.
 */
export class CubePhysics {
  constructor(cubeGroup, options = {}) {
    this.cubeGroup = cubeGroup;
    this.camera = options.camera || null;
    this.shadowMesh = options.shadowMesh || null;

    this.tableY = options.tableY ?? -2.05;
    this.cubeHalfSize = options.cubeHalfSize ?? 1.5;
    this.restPos = new THREE.Vector3(0, this.tableY + this.cubeHalfSize, 0);
    this.defaultRestQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0.32, -Math.PI / 5, 0)
    );

    this.gravity = -22.5;
    this.restitution = 0.42;
    this.floorFriction = 0.84;

    // Internal physical states: 'table' | 'holding' | 'flying' | 'recalling'
    this.mode = 'table';

    this.velocity = new THREE.Vector3();
    this.angularVelocity = new THREE.Vector3();

    this.targetPos = this.restPos.clone();
    this.targetQuat = this.defaultRestQuat.clone();

    // Recall arc state
    this.recallDuration = 0.58;
    this.recallElapsed = 0;
    this.recallStartPos = new THREE.Vector3();
    this.recallStartQuat = new THREE.Quaternion();

    // Initialize cube transform cleanly on the virtual table
    this.cubeGroup.position.copy(this.restPos);
    this.cubeGroup.quaternion.copy(this.defaultRestQuat);

    this._tmpProj = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpAxis = new THREE.Vector3();
  }

  setCamera(camera) {
    this.camera = camera;
  }

  setShadowMesh(mesh) {
    this.shadowMesh = mesh;
  }

  /**
   * Called continuously while appState === 'HOLDING'.
   * Smoothly guides the cube to follow the hand position and 360° orientation.
   */
  grab(handPos, handQuat) {
    this.mode = 'holding';
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);

    if (handPos) {
      this.targetPos.set(
        THREE.MathUtils.clamp(handPos.x, -3.4, 3.4),
        THREE.MathUtils.clamp(handPos.y, this.tableY + this.cubeHalfSize + 0.15, 3.4),
        THREE.MathUtils.clamp(handPos.z, -2.5, 2.2)
      );
    }
    if (handQuat) {
      this.targetQuat.copy(handQuat).normalize();
    }
  }

  /**
   * Used for 1-hand open palm or touch drag orbit while staying on/above the table.
   */
  orbitByDelta(dxRad, dyRad) {
    const qY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dxRad);
    const qX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), dyRad);
    this.targetQuat.premultiply(qY).premultiply(qX).normalize();
  }

  /**
   * Releases the cube with momentum from the hand so the user can toss/throw it.
   */
  releaseWithThrow(handVelocity) {
    this.mode = 'flying';
    if (handVelocity) {
      this.velocity.copy(handVelocity);
      // Clamp maximum throw speed so physics stays visually readable
      const speed = this.velocity.length();
      const maxSpeed = 16.5;
      if (speed > maxSpeed) {
        this.velocity.multiplyScalar(maxSpeed / speed);
      }
      // Derive natural tumbling spin from throw direction
      this.angularVelocity.set(
        THREE.MathUtils.clamp(-this.velocity.y * 0.45, -7, 7),
        THREE.MathUtils.clamp(this.velocity.x * 0.55, -7, 7),
        THREE.MathUtils.clamp(-this.velocity.x * 0.35, -7, 7)
      );
    } else {
      this.velocity.set(0, -0.5, 0);
      this.angularVelocity.set(0, 0, 0);
    }
  }

  /**
   * Smoothly pulls the cube back along a graceful elevated arc to the center of the table.
   */
  recallToCenter() {
    this.mode = 'recalling';
    this.recallElapsed = 0;
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);

    this.recallStartPos.copy(this.cubeGroup.position);
    this.recallStartQuat.copy(this.cubeGroup.quaternion);

    // Clamp recall start so even far-away throws return swiftly into view
    const maxDist = 11;
    if (this.recallStartPos.length() > maxDist) {
      this.recallStartPos.setLength(maxDist);
    }

    this.targetPos.copy(this.restPos);
    this.targetQuat.copy(this.defaultRestQuat);
    soundFX.playBeep();
  }

  /**
   * Returns true if the cube has been thrown outside the visible camera frame.
   */
  isOutOfBounds(cameraOverride = null) {
    const cam = cameraOverride || this.camera;
    const p = this.cubeGroup.position;

    // Hard world-space bounds fallback
    if (Math.abs(p.x) > 4.6 || p.y < this.tableY - 2.5 || p.y > 5.8 || p.z < -8.5 || p.z > 4.5) {
      return true;
    }

    if (cam) {
      this._tmpProj.copy(p).project(cam);
      if (
        Math.abs(this._tmpProj.x) > 1.15 ||
        Math.abs(this._tmpProj.y) > 1.15 ||
        this._tmpProj.z > 1.0 ||
        this._tmpProj.z < -1.0
      ) {
        return true;
      }
    }
    return false;
  }

  _updateShadow() {
    if (!this.shadowMesh) return;
    const p = this.cubeGroup.position;
    const restY = this.tableY + this.cubeHalfSize;
    const heightAboveTable = Math.max(0, p.y - restY);

    this.shadowMesh.position.set(p.x, this.tableY, p.z);
    const scale = Math.max(0.32, 1.0 - heightAboveTable * 0.13);
    this.shadowMesh.scale.set(scale, scale, 1);

    if (this.shadowMesh.material) {
      this.shadowMesh.material.opacity = Math.max(0.1, 0.85 - heightAboveTable * 0.17);
    }
  }

  /**
   * Advances physics by dt (seconds).
   * Returns current physical status: 'IDLE' | 'HOLDING' | 'FLYING'.
   */
  update(dt) {
    const clampedDt = Math.min(0.05, Math.max(0.0001, dt));
    const lerpFactor = 1 - Math.exp(-15 * clampedDt);
    const slerpFactor = 1 - Math.exp(-14 * clampedDt);
    const floorY = this.tableY + this.cubeHalfSize;

    if (this.mode === 'holding') {
      this.cubeGroup.position.lerp(this.targetPos, lerpFactor);
      this.cubeGroup.quaternion.slerp(this.targetQuat, slerpFactor);
      this._updateShadow();
      return 'HOLDING';
    }

    if (this.mode === 'recalling') {
      this.recallElapsed += clampedDt;
      const t = Math.min(1, this.recallElapsed / this.recallDuration);
      const eased = 1 - Math.pow(1 - t, 3);

      this.cubeGroup.position.lerpVectors(this.recallStartPos, this.restPos, eased);
      // Add an appealing parabolic arc lift during flight
      this.cubeGroup.position.y += Math.sin(t * Math.PI) * 1.45;
      this.cubeGroup.quaternion.slerpQuaternions(this.recallStartQuat, this.defaultRestQuat, eased);

      if (t >= 1) {
        this.cubeGroup.position.copy(this.restPos);
        this.cubeGroup.quaternion.copy(this.defaultRestQuat);
        this.targetPos.copy(this.restPos);
        this.targetQuat.copy(this.defaultRestQuat);
        this.mode = 'table';
        soundFX.playThud(0.28);
      }

      this._updateShadow();
      return this.mode === 'table' ? 'IDLE' : 'FLYING';
    }

    if (this.mode === 'flying') {
      this.velocity.y += this.gravity * clampedDt;
      this.cubeGroup.position.addScaledVector(this.velocity, clampedDt);

      // Integrate tumbling rotation
      const angSpeed = this.angularVelocity.length();
      if (angSpeed > 0.001) {
        this._tmpAxis.copy(this.angularVelocity).divideScalar(angSpeed);
        this._tmpQuat.setFromAxisAngle(this._tmpAxis, angSpeed * clampedDt);
        this.cubeGroup.quaternion.premultiply(this._tmpQuat).normalize();
      }

      // Collision with virtual table plane (only if cube is still over the table area)
      const p = this.cubeGroup.position;
      const overTable = Math.abs(p.x) < 4.4 && p.z > -6.5 && p.z < 3.6;

      if (overTable && p.y <= floorY) {
        p.y = floorY;
        const impactSpeed = Math.abs(this.velocity.y);

        if (impactSpeed > 1.35) {
          soundFX.playThud(Math.min(1.0, impactSpeed / 11));
          this.velocity.y = impactSpeed * this.restitution;
          this.velocity.x *= this.floorFriction;
          this.velocity.z *= this.floorFriction;
          this.angularVelocity.multiplyScalar(0.62);
        } else {
          if (impactSpeed > 0.4) soundFX.playThud(0.2);
          this.velocity.y = 0;
          this.velocity.x *= Math.pow(0.08, clampedDt);
          this.velocity.z *= Math.pow(0.08, clampedDt);
          this.angularVelocity.multiplyScalar(Math.pow(0.05, clampedDt));

          if (Math.hypot(this.velocity.x, this.velocity.z) < 0.14) {
            this.velocity.set(0, 0, 0);
            this.angularVelocity.set(0, 0, 0);
            this.targetPos.copy(p);
            this.targetQuat.copy(this.cubeGroup.quaternion);
            this.mode = 'table';
          }
        }
      }

      this._updateShadow();
      return this.mode === 'table' ? 'IDLE' : 'FLYING';
    }

    // 'table' mode: smoothly hold rest position and allow silky orbit slerp
    this.cubeGroup.position.lerp(this.targetPos, 1 - Math.exp(-10 * clampedDt));
    this.cubeGroup.quaternion.slerp(this.targetQuat, slerpFactor);
    this._updateShadow();
    return 'IDLE';
  }
}