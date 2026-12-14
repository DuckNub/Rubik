import * as THREE from 'three';
import { FilesetResolver, HandLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm';

// 21-landmark hand skeleton connections for 3D Depth-Mask Occlusion
const HAND_BONES = [
  // Thumb (thickest capsules so the thumb cleanly occludes the cube face during pinch)
  [1, 2, 0.25], [2, 3, 0.23], [3, 4, 0.21],
  // Index finger
  [5, 6, 0.19], [6, 7, 0.17], [7, 8, 0.15],
  // Middle, Ring, Pinky
  [9, 10, 0.18], [10, 11, 0.16], [11, 12, 0.14],
  [13, 14, 0.17], [14, 15, 0.15], [15, 16, 0.13],
  [17, 18, 0.16], [18, 19, 0.14], [19, 20, 0.12],
  // Palm bridge
  [0, 1, 0.30], [0, 5, 0.34], [5, 9, 0.32], [9, 13, 0.30], [13, 17, 0.28], [0, 17, 0.32],
];

const UP_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * HandTracker — Mobile-optimized MediaPipe Hands (~28 FPS GPU inference + 60 FPS smoothing),
 * Rear Camera default (no mirror), and 3D Depth-Mask Hand Occlusion (renderOrder = -1).
 */
export class HandTracker {
  constructor() {
    this.videoEl = null;
    this.scene = null;
    this.stream = null;
    this.handLandmarker = null;
    this.modelReady = false;

    this.facingMode = 'environment'; // Rear camera default
    this.mirrored = false;
    this.handMode = '1-hand';        // '1-hand' | '2-hand'
    this.occlusionEnabled = true;

    // Throttling AI inference to ~28 FPS (35ms) while rendering stays at 60 FPS
    this.inferIntervalMs = 35;
    this.lastInferTime = 0;

    // 3D Hand Depth-Mask Occluder Group
    this.occluderGroup = new THREE.Group();
    this.occluderGroup.name = 'HandDepthOccluder';
    this.occluderGroup.renderOrder = -1;
    this.occluderGroup.visible = false;
    this.boneMeshes = [];
    this.jointMeshes = [];
    this._buildOccluderMeshes();

    // Smoothed 60FPS output state
    this.rawHands = [];
    this.smoothIndexPx = new THREE.Vector2(-200, -200);
    this.smoothPinchPx = new THREE.Vector2(-200, -200);
    this.smoothPalmWorld = new THREE.Vector3(0, 0, 0);
    this.prevPalmWorld = new THREE.Vector3(0, 0, 0);
    this.smoothPalmVelocity = new THREE.Vector3(0, 0, 0);
    this.smoothPalmQuat = new THREE.Quaternion();
    this.hasInitializedSmooth = false;

    // Reusable scratch vectors to prevent GC spikes on mobile
    this._ray = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this._hitPt = new THREE.Vector3();
    this._jointWorld = Array.from({ length: 21 }, () => new THREE.Vector3());
    this._mid = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._instVelocity = new THREE.Vector3();
  }

  _buildOccluderMeshes() {
    const depthOnlyMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
    });

    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, false);
    const sphGeo = new THREE.SphereGeometry(1, 10, 10);

    this.boneMeshes = HAND_BONES.map(([a, b, radius]) => {
      const mesh = new THREE.Mesh(cylGeo, depthOnlyMat);
      mesh.renderOrder = -1;
      this.occluderGroup.add(mesh);
      return { mesh, a, b, radius };
    });

    this.jointMeshes = Array.from({ length: 21 }, (_, idx) => {
      const mesh = new THREE.Mesh(sphGeo, depthOnlyMat);
      mesh.renderOrder = -1;
      const r = idx <= 4 ? 0.23 : (idx === 0 ? 0.34 : 0.16);
      mesh.scale.set(r, r, r);
      this.occluderGroup.add(mesh);
      return mesh;
    });
  }

  async init(videoEl, scene) {
    this.videoEl = videoEl;
    this.scene = scene;

    if (this.scene && !this.occluderGroup.parent) {
      this.scene.add(this.occluderGroup);
    }

    await this._startVideoStream(this.facingMode);
    await this._loadMediaPipeModel();
  }

  async _startVideoStream(facing) {
    this.stopCamera();
    this.facingMode = facing;
    this.mirrored = facing === 'user';

    if (this.videoEl) {
      this.videoEl.classList.toggle('mirrored', this.mirrored);
    }

    const constraints = {
      audio: false,
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30, max: 30 },
      },
    };

    this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.videoEl.srcObject = this.stream;
    await this.videoEl.play();
    this.videoEl.classList.add('active');
  }

  stopCamera() {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
      this.videoEl.classList.remove('active');
    }
    this.rawHands = [];
    this.hasInitializedSmooth = false;
    this.occluderGroup.visible = false;
  }

  async _loadMediaPipeModel() {
    if (this.modelReady && this.handLandmarker) return;

    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
    );

    const numHands = this.handMode === '1-hand' ? 1 : 2;
    const baseModelUrl =
      'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

    try {
      this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: baseModelUrl,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands,
        minHandDetectionConfidence: 0.52,
        minHandPresenceConfidence: 0.52,
        minTrackingConfidence: 0.5,
      });
    } catch (_) {
      // Fallback to CPU delegate if WebGL delegate is unavailable on older devices
      this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: baseModelUrl,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands,
        minHandDetectionConfidence: 0.52,
        minHandPresenceConfidence: 0.52,
        minTrackingConfidence: 0.5,
      });
    }

    this.modelReady = true;
  }

  async switchCamera() {
    const nextFacing = this.facingMode === 'environment' ? 'user' : 'environment';
    await this._startVideoStream(nextFacing);
    this.hasInitializedSmooth = false;
    return this.facingMode;
  }

  async setHandMode(mode) {
    this.handMode = mode === '2-hand' ? '2-hand' : '1-hand';
    if (this.handLandmarker) {
      const numHands = this.handMode === '1-hand' ? 1 : 2;
      await this.handLandmarker.setOptions({ numHands });
    }
    return this.handMode;
  }

  setOcclusion(enabled) {
    this.occlusionEnabled = Boolean(enabled);
    if (!this.occlusionEnabled) {
      this.occluderGroup.visible = false;
    }
    return this.occlusionEnabled;
  }

  _landmarkToScreen(lm) {
    const vw = (this.videoEl && this.videoEl.videoWidth) || 640;
    const vh = (this.videoEl && this.videoEl.videoHeight) || 480;
    const sw = window.innerWidth;
    const sh = window.innerHeight;

    const videoAspect = vw / vh;
    const screenAspect = sw / sh;
    const u = this.mirrored ? (1 - lm.x) : lm.x;
    const v = lm.y;

    let x;
    let y;
    if (screenAspect > videoAspect) {
      const renderedH = sw / videoAspect;
      x = u * sw;
      y = v * renderedH - (renderedH - sh) * 0.5;
    } else {
      const renderedW = sh * videoAspect;
      x = u * renderedW - (renderedW - sw) * 0.5;
      y = v * sh;
    }

    return {
      x,
      y,
      ndcX: (x / sw) * 2 - 1,
      ndcY: -(y / sh) * 2 + 1,
    };
  }

  _computeHandQuaternion(worldLm) {
    const signX = this.mirrored ? -1 : 1;
    const toVec = (p) => new THREE.Vector3(p.x * signX, -p.y, -p.z);

    const wrist = toVec(worldLm[0]);
    const vIndex = toVec(worldLm[5]).sub(wrist);
    const vPinky = toVec(worldLm[17]).sub(wrist);

    const yAxis = vIndex.clone().add(vPinky).multiplyScalar(0.5);
    if (yAxis.lengthSq() < 1e-6) return new THREE.Quaternion();
    yAxis.normalize();

    const zAxis = new THREE.Vector3().crossVectors(vIndex, vPinky);
    if (zAxis.lengthSq() < 1e-6) return new THREE.Quaternion();
    zAxis.normalize();

    const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();
    zAxis.crossVectors(xAxis, yAxis).normalize();

    const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
    return new THREE.Quaternion().setFromRotationMatrix(basis);
  }

  _analyzeSingleHand(landmarks, worldLandmarks) {
    const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const palmSize = Math.max(0.04, dist2(landmarks[0], landmarks[9]));

    let curled = 0;
    let extended = 0;
    for (const [tip, pip] of [[8, 6], [12, 10], [16, 14], [20, 18]]) {
      const dTip = dist2(landmarks[tip], landmarks[0]);
      const dPip = dist2(landmarks[pip], landmarks[0]);
      if (dTip < dPip * 1.08) curled++;
      else if (dTip > dPip * 1.24) extended++;
    }

    const pinchNorm = dist2(landmarks[4], landmarks[8]) / palmSize;
    const isPinch = pinchNorm < 0.46;
    const isFist = curled >= 3 && !isPinch;
    const isOpen = extended >= 3 && !isPinch;

    const screenPts = landmarks.map((lm) => this._landmarkToScreen(lm));
    const palmNorm = {
      x: (landmarks[0].x + landmarks[5].x + landmarks[9].x + landmarks[17].x) * 0.25,
      y: (landmarks[0].y + landmarks[5].y + landmarks[9].y + landmarks[17].y) * 0.25,
    };
    const palmScreen = this._landmarkToScreen(palmNorm);

    const indexScreen = screenPts[8];
    const pinchScreen = {
      x: (screenPts[4].x + screenPts[8].x) * 0.5,
      y: (screenPts[4].y + screenPts[8].y) * 0.5,
      ndcX: (screenPts[4].ndcX + screenPts[8].ndcX) * 0.5,
      ndcY: (screenPts[4].ndcY + screenPts[8].ndcY) * 0.5,
    };

    return {
      landmarks,
      screenPts,
      palmScreen,
      indexScreen,
      pinchScreen,
      isPinch,
      isFist,
      isOpen,
      quat: this._computeHandQuaternion(worldLandmarks || landmarks),
    };
  }

  _updateDepthOccluder(hand, cubeGroup, camera) {
    if (!this.occlusionEnabled || !hand || !cubeGroup || !camera) {
      this.occluderGroup.visible = false;
      return;
    }

    this.occluderGroup.visible = true;

    // Anchor index finger tip (8) near the front face of the Rubik's cube so:
    // - Thumb (landmarks 1..4, closer to camera) sits IN FRONT of the cube -> cuts mask!
    // - Rear fingers (larger Z) stay BEHIND the cube -> occluded naturally!
    const distToCube = camera.position.distanceTo(cubeGroup.position);
    const anchorDist = Math.max(2.2, distToCube - 1.52);

    const lms = hand.landmarks;
    const refZ = lms[8].z || 0;

    for (let i = 0; i < 21; i++) {
      const sp = hand.screenPts[i];
      this._ndc.set(sp.ndcX, sp.ndcY);
      this._ray.setFromCamera(this._ndc, camera);

      const relZ = (lms[i].z - refZ) * 9.5;
      const depth = Math.max(1.4, anchorDist + relZ);
      this._jointWorld[i].copy(this._ray.ray.origin).addScaledVector(this._ray.ray.direction, depth);
      this.jointMeshes[i].position.copy(this._jointWorld[i]);
    }

    for (const bone of this.boneMeshes) {
      const pA = this._jointWorld[bone.a];
      const pB = this._jointWorld[bone.b];
      this._mid.addVectors(pA, pB).multiplyScalar(0.5);
      this._dir.subVectors(pB, pA);

      const len = this._dir.length();
      if (len < 1e-4) {
        bone.mesh.visible = false;
        continue;
      }

      bone.mesh.visible = true;
      bone.mesh.position.copy(this._mid);
      bone.mesh.scale.set(bone.radius, len, bone.radius);
      this._dir.divideScalar(len);
      bone.mesh.quaternion.setFromUnitVectors(UP_AXIS, this._dir);
    }
  }

  /**
   * Updates AI inference (throttled ~28Hz) and 60Hz smooth interpolation.
   * Returns { hasHand, mode, isFist, isPinch, isOpen, indexScreenPos, pinchScreenPos, palmWorldPos, palmQuat, palmVelocity, secondaryHand }
   */
  update(dt, cubeGroup, camera) {
    const now = performance.now();

    // Run MediaPipe inference at ~28 FPS to prevent mobile GPU overheating/lag
    if (
      this.modelReady &&
      this.handLandmarker &&
      this.videoEl &&
      this.videoEl.readyState >= 2 &&
      now - this.lastInferTime >= this.inferIntervalMs
    ) {
      this.lastInferTime = now;
      try {
        const result = this.handLandmarker.detectForVideo(this.videoEl, now);
        const parsed = [];
        if (result && result.landmarks) {
          for (let i = 0; i < result.landmarks.length; i++) {
            parsed.push(
              this._analyzeSingleHand(
                result.landmarks[i],
                result.worldLandmarks ? result.worldLandmarks[i] : null
              )
            );
          }
        }
        this.rawHands = parsed;
      } catch (_) {
        // Ignore occasional transient frame decode error
      }
    }

    if (!this.rawHands || this.rawHands.length === 0) {
      this.hasInitializedSmooth = false;
      this.occluderGroup.visible = false;
      this.smoothPalmVelocity.set(0, 0, 0);
      return {
        hasHand: false,
        mode: this.handMode,
        isFist: false,
        isPinch: false,
        isOpen: false,
        indexScreenPos: null,
        pinchScreenPos: null,
        palmWorldPos: null,
        palmQuat: null,
        palmVelocity: this.smoothPalmVelocity,
        secondaryHand: null,
      };
    }

    // Select primary hand & optional secondary hand in 2-hand mode
    let primary = this.rawHands[0];
    let secondary = null;

    if (this.handMode === '2-hand' && this.rawHands.length >= 2 && cubeGroup && camera) {
      const cubeScreen = cubeGroup.position.clone().project(camera);
      const [h0, h1] = this.rawHands;
      const d0 = Math.hypot(h0.palmScreen.ndcX - cubeScreen.x, h0.palmScreen.ndcY - cubeScreen.y);
      const d1 = Math.hypot(h1.palmScreen.ndcX - cubeScreen.x, h1.palmScreen.ndcY - cubeScreen.y);

      if (h0.isFist && !h1.isFist) {
        primary = h0;
        secondary = h1;
      } else if (h1.isFist && !h0.isFist) {
        primary = h1;
        secondary = h0;
      } else if (d0 <= d1) {
        primary = h0;
        secondary = h1;
      } else {
        primary = h1;
        secondary = h0;
      }
    }

    // Update 3D Depth-Mask Occluder at full 60FPS
    const occluderHand = secondary && secondary.isPinch ? secondary : primary;
    this._updateDepthOccluder(occluderHand, cubeGroup, camera);

    // Project palm screen coordinate onto Z=0 interaction plane
    let targetWorldPos = this.smoothPalmWorld.clone();
    if (camera) {
      this._ndc.set(primary.palmScreen.ndcX, primary.palmScreen.ndcY);
      this._ray.setFromCamera(this._ndc, camera);
      if (this._ray.ray.intersectPlane(this._plane, this._hitPt)) {
        targetWorldPos.set(this._hitPt.x, this._hitPt.y + 0.15, 0);
      }
    }

    // 60FPS Exponential smoothing
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const alpha = 1 - Math.exp(-22 * safeDt);

    if (!this.hasInitializedSmooth) {
      this.smoothIndexPx.set(primary.indexScreen.x, primary.indexScreen.y);
      this.smoothPinchPx.set(primary.pinchScreen.x, primary.pinchScreen.y);
      this.smoothPalmWorld.copy(targetWorldPos);
      this.prevPalmWorld.copy(targetWorldPos);
      this.smoothPalmQuat.copy(primary.quat);
      this.smoothPalmVelocity.set(0, 0, 0);
      this.hasInitializedSmooth = true;
    } else {
      this.smoothIndexPx.lerp(
        new THREE.Vector2(primary.indexScreen.x, primary.indexScreen.y),
        alpha
      );
      this.smoothPinchPx.lerp(
        new THREE.Vector2(primary.pinchScreen.x, primary.pinchScreen.y),
        alpha
      );

      this.prevPalmWorld.copy(this.smoothPalmWorld);
      this.smoothPalmWorld.lerp(targetWorldPos, alpha);
      this.smoothPalmQuat.slerp(primary.quat, alpha);

      // Compute smoothed world-space velocity for throwing physics
      this._instVelocity
        .subVectors(this.smoothPalmWorld, this.prevPalmWorld)
        .divideScalar(safeDt);
      this.smoothPalmVelocity.lerp(this._instVelocity, 1 - Math.exp(-14 * safeDt));
    }

    const sw = window.innerWidth || 1;
    const sh = window.innerHeight || 1;

    const indexScreenPos = {
      x: this.smoothIndexPx.x,
      y: this.smoothIndexPx.y,
      ndcX: (this.smoothIndexPx.x / sw) * 2 - 1,
      ndcY: -(this.smoothIndexPx.y / sh) * 2 + 1,
    };

    const pinchScreenPos = {
      x: this.smoothPinchPx.x,
      y: this.smoothPinchPx.y,
      ndcX: (this.smoothPinchPx.x / sw) * 2 - 1,
      ndcY: -(this.smoothPinchPx.y / sh) * 2 + 1,
    };

    const secondaryData = secondary
      ? {
          isPinch: secondary.isPinch,
          isFist: secondary.isFist,
          isOpen: secondary.isOpen,
          indexScreenPos: secondary.indexScreen,
          pinchScreenPos: secondary.pinchScreen,
        }
      : null;

    return {
      hasHand: true,
      mode: this.handMode,
      isFist: primary.isFist,
      isPinch: primary.isPinch,
      isOpen: primary.isOpen,
      indexScreenPos,
      pinchScreenPos,
      palmWorldPos: this.smoothPalmWorld,
      palmQuat: this.smoothPalmQuat,
      palmVelocity: this.smoothPalmVelocity,
      secondaryHand: secondaryData,
    };
  }
}