import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// =============================================================================
// Shared Lightweight Web Audio Synthesizer (Click / Thud / Beep / Solved)
// =============================================================================
class SoundFX {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      const sr = this.ctx.sampleRate;
      const length = Math.floor(sr * 0.16);
      this.noiseBuffer = this.ctx.createBuffer(1, length, sr);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.028));
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  playTurn(isWide = false, isMagnetic = true) {
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchJitter = 0.94 + Math.random() * 0.12;

    // Crisp plastic friction click
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime((isWide ? 1480 : 2150) * pitchJitter, now);
    filter.Q.setValueAtTime(3.2, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.052);

    // Subtle MagLev magnet snap for GAN / MoYu skins
    if (isMagnetic) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520 * pitchJitter, now + 0.02);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.055);

      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.11, now + 0.02);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

      osc.connect(og);
      og.connect(this.ctx.destination);
      osc.start(now + 0.02);
      osc.stop(now + 0.065);
    }
  }

  playThud(intensity = 0.7) {
    this.unlock();
    if (!this.ctx) return;
    const power = Math.max(0.12, Math.min(1.0, intensity));
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125 + power * 45, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.42 * power, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.125);
  }

  playBeep() {
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.055);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playSolved() {
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const t = now + i * 0.085;
      osc.frequency.setValueAtTime(freq, t);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);

      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  }
}

export const soundFX = new SoundFX();

// =============================================================================
// Premium Speedcube Skins & Presets (GAN 14 UV, MoYu WRM V9, Classic, Neon)
// =============================================================================
export const CUBE_PRESETS = [
  { size: 3, skin: 'gan', label: '3x3 GAN UV' },
  { size: 3, skin: 'moyu', label: '3x3 MoYu WRM' },
  { size: 3, skin: 'classic', label: '3x3 Cổ điển' },
  { size: 3, skin: 'neon', label: '3x3 Neon' },
  { size: 2, skin: 'gan', label: '2x2 GAN UV' },
  { size: 4, skin: 'moyu', label: '4x4 MoYu' },
];

const SKIN_CONFIGS = {
  gan: {
    name: 'GAN 14 MagLev UV',
    isMagnetic: true,
    bodyColor: 0xf4f6f8,         // Primary ivory-white GAN internal plastic
    bodyRoughness: 0.14,
    bodyMetalness: 0.06,
    coreColor: 0x38bdf8,         // GAN signature sky-blue magnetic core
    stickerRoughness: 0.08,      // Ultra-glossy UV coated finish
    stickerMetalness: 0.06,
    stickerScale: 0.89,          // Full stickerless GAN UV coverage
    stickerRadius: 0.18,
    emissiveBoost: 0.0,
    colors: {
      '+y': 0xffffff, // Pure White
      '-y': 0xffef00, // Fluorescent GAN Yellow
      '+x': 0xe11d48, // Vivid GAN Crimson Red
      '-x': 0xff6b00, // Fluorescent GAN Orange
      '+z': 0x00c853, // Bright GAN Emerald Green
      '-z': 0x0066ff, // Electric GAN Blue
    },
  },
  moyu: {
    name: 'MoYu WeiLong WRM V9',
    isMagnetic: true,
    bodyColor: 0x3b1d5e,         // MoYu WRM signature deep purple-indigo core plastic
    bodyRoughness: 0.24,
    bodyMetalness: 0.12,
    coreColor: 0xa855f7,         // Purple MagLev core
    stickerRoughness: 0.18,      // Frosted competition satin finish
    stickerMetalness: 0.04,
    stickerScale: 0.88,
    stickerRadius: 0.16,
    emissiveBoost: 0.0,
    colors: {
      '+y': 0xf8fafc, // Crisp Competition White
      '-y': 0xfacc15, // Warm MoYu Yellow
      '+x': 0xdc2626, // Competition Scarlet Red
      '-x': 0xf97316, // Bright MoYu Tangerine
      '+z': 0x16a34a, // Competition Leaf Green
      '-z': 0x1d4ed8, // Deep MoYu Cobalt Blue
    },
  },
  classic: {
    name: 'Classic Rubik 1980',
    isMagnetic: false,
    bodyColor: 0x111827,         // Classic matte black ABS plastic
    bodyRoughness: 0.42,
    bodyMetalness: 0.08,
    coreColor: 0x1f2937,
    stickerRoughness: 0.24,
    stickerMetalness: 0.02,
    stickerScale: 0.80,          // Distinct black borders around vinyl stickers
    stickerRadius: 0.11,
    emissiveBoost: 0.0,
    colors: {
      '+y': 0xffffff,
      '-y': 0xffd500,
      '+x': 0xb91c1c,
      '-x': 0xea580c,
      '+z': 0x15803d,
      '-z': 0x1e40af,
    },
  },
  neon: {
    name: 'Cyberpunk Neon',
    isMagnetic: true,
    bodyColor: 0x090d16,         // Matte carbon black
    bodyRoughness: 0.35,
    bodyMetalness: 0.25,
    coreColor: 0x22d3ee,
    stickerRoughness: 0.15,
    stickerMetalness: 0.1,
    stickerScale: 0.83,
    stickerRadius: 0.14,
    emissiveBoost: 0.48,         // Luminous glowing neon tiles
    colors: {
      '+y': 0xe0f2fe, // Ice Neon White
      '-y': 0xfef08a, // Laser Yellow
      '+x': 0xff1e6e, // Neon Hot Pink-Red
      '-x': 0xff7b00, // Cyber Orange
      '+z': 0x00ff9d, // Matrix Neon Green
      '-z': 0x00b8ff, // Tron Electric Blue
    },
  },
};

const FACE_CODES = {
  '+y': 'W', '-y': 'Y',
  '+x': 'R', '-x': 'O',
  '+z': 'G', '-z': 'B',
};

const LOCAL_FACE_NORMALS = {
  '+x': new THREE.Vector3(1, 0, 0),
  '-x': new THREE.Vector3(-1, 0, 0),
  '+y': new THREE.Vector3(0, 1, 0),
  '-y': new THREE.Vector3(0, -1, 0),
  '+z': new THREE.Vector3(0, 0, 1),
  '-z': new THREE.Vector3(0, 0, -1),
};

// =============================================================================
// RubiksCube Class — Supports 2x2, 3x3, 4x4 + Clean GPU Disposal on Rebuild
// =============================================================================
export class RubiksCube {
  constructor(options = {}) {
    this.group = new THREE.Group();
    this.group.name = 'RubiksCubeRoot';
    this.group.renderOrder = 2;

    this.pivot = new THREE.Group();
    this.pivot.name = 'RubiksPivot';
    this.group.add(this.pivot);

    this.size = 3;
    this.skin = 'gan';
    this.totalWidth = 3.0;       // Normalized world size across 2x2, 3x3, 4x4
    this.cubieStep = 1.0;
    this.cubieSize = 0.96;

    this.cubies = [];
    this.hitBox = null;
    this.coreMesh = null;
    this.highlightGroup = null;
    this.hlBoxMat = null;
    this.hlEdgeMat = null;

    this.moveHistory = [];       // Exact stack for autoSolve inverse playback
    this.displayHistory = [];    // Human-readable notation list
    this.moveQueue = [];
    this.activeTurn = null;
    this.isTurning = false;
    this.isAutoBusy = false;
    this.hasBeenScrambled = false;

    this.onMove = options.onMove || null;
    this.onSolved = options.onSolved || null;

    this.rebuild(options.size || 3, options.skin || 'gan');
  }

  /**
   * Completely destroys every old geometry/material/mesh from GPU memory before
   * creating the new N x N cube so two cubes can NEVER overlap or leak memory.
   */
  _disposeChildren() {
    this.moveQueue = [];
    this.activeTurn = null;
    this.isTurning = false;
    this.isAutoBusy = false;
    this.hasBeenScrambled = false;
    this.moveHistory = [];
    this.displayHistory = [];

    // Re-parent anything stuck in pivot so it gets disposed too
    while (this.pivot.children.length > 0) {
      this.group.add(this.pivot.children[0]);
    }
    this.pivot.position.set(0, 0, 0);
    this.pivot.rotation.set(0, 0, 0);
    this.pivot.quaternion.identity();

    const geometries = new Set();
    const materials = new Set();

    const toRemove = this.group.children.filter((child) => child !== this.pivot);
    for (const rootObj of toRemove) {
      rootObj.traverse((node) => {
        if (node.geometry) geometries.add(node.geometry);
        if (node.material) {
          if (Array.isArray(node.material)) {
            node.material.forEach((m) => materials.add(m));
          } else {
            materials.add(node.material);
          }
        }
      });
      this.group.remove(rootObj);
    }

    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());

    this.cubies = [];
    this.hitBox = null;
    this.coreMesh = null;
    this.highlightGroup = null;
    this.hlBoxMat = null;
    this.hlEdgeMat = null;
  }

  _createRoundedSquareShape(size, radius) {
    const s = size * 0.5;
    const r = Math.min(radius, s * 0.48);
    const shape = new THREE.Shape();
    shape.moveTo(-s + r, -s);
    shape.lineTo(s - r, -s);
    shape.quadraticCurveTo(s, -s, s, -s + r);
    shape.lineTo(s, s - r);
    shape.quadraticCurveTo(s, s, s - r, s);
    shape.lineTo(-s + r, s);
    shape.quadraticCurveTo(-s, s, -s, s - r);
    shape.lineTo(-s, -s + r);
    shape.quadraticCurveTo(-s, -s, -s + r, -s);
    return shape;
  }

  _indexToCoord(idx) {
    return (idx - (this.size - 1) * 0.5) * this.cubieStep;
  }

  _coordToIndex(val) {
    const raw = Math.round(val / this.cubieStep + (this.size - 1) * 0.5);
    return Math.max(0, Math.min(this.size - 1, raw));
  }

  rebuild(size = 3, skin = 'gan') {
    this._disposeChildren();

    this.size = [2, 3, 4].includes(size) ? size : 3;
    this.skin = SKIN_CONFIGS[skin] ? skin : 'gan';
    const cfg = SKIN_CONFIGS[this.skin];

    // Normalize overall physical size to 3.0 units for consistent physics & AR feel
    this.cubieStep = this.totalWidth / this.size;
    const gap = this.skin === 'classic' ? 0.045 : 0.028;
    this.cubieSize = this.cubieStep * (1 - gap);

    const bevelRadius = this.cubieSize * (this.skin === 'gan' ? 0.135 : 0.11);
    const cubieGeo = new RoundedBoxGeometry(this.cubieSize, this.cubieSize, this.cubieSize, 2, bevelRadius);

    const tileSize = this.cubieSize * cfg.stickerScale;
    const tileGeo = new THREE.ShapeGeometry(
      this._createRoundedSquareShape(tileSize, tileSize * cfg.stickerRadius),
      4
    );

    const bodyMat = new THREE.MeshStandardMaterial({
      color: cfg.bodyColor,
      roughness: cfg.bodyRoughness,
      metalness: cfg.bodyMetalness,
    });

    const stickerMats = {};
    for (const [faceKey, hex] of Object.entries(cfg.colors)) {
      stickerMats[faceKey] = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: cfg.stickerRoughness,
        metalness: cfg.stickerMetalness,
        emissive: cfg.emissiveBoost > 0 ? new THREE.Color(hex) : new THREE.Color(0x000000),
        emissiveIntensity: cfg.emissiveBoost,
      });
    }

    // Internal Magnetic Core Sphere (visible subtly between seams when twisting!)
    const coreGeo = new THREE.SphereGeometry(this.totalWidth * 0.34, 14, 14);
    const coreMat = new THREE.MeshStandardMaterial({
      color: cfg.coreColor,
      roughness: 0.25,
      metalness: 0.35,
      emissive: new THREE.Color(cfg.coreColor),
      emissiveIntensity: this.skin === 'neon' ? 0.45 : 0.15,
    });
    this.coreMesh = new THREE.Mesh(coreGeo, coreMat);
    this.coreMesh.renderOrder = 2;
    this.group.add(this.coreMesh);

    // Optional GAN / MoYu Center Logo Cap on White (+y) center (for odd N=3)
    const sOff = this.cubieSize * 0.5 + 0.004;
    const last = this.size - 1;

    const addSticker = (cubie, faceKey, pos, rot) => {
      const m = new THREE.Mesh(tileGeo, stickerMats[faceKey]);
      m.position.set(pos[0], pos[1], pos[2]);
      m.rotation.set(rot[0], rot[1], rot[2]);
      m.renderOrder = 2;
      cubie.add(m);
      cubie.userData.stickers[faceKey] = FACE_CODES[faceKey];
    };

    // Build only outer shell cubies (skips hidden inner pieces on 4x4 for higher FPS!)
    for (let x = 0; x < this.size; x++) {
      for (let y = 0; y < this.size; y++) {
        for (let z = 0; z < this.size; z++) {
          const isShell = x === 0 || x === last || y === 0 || y === last || z === 0 || z === last;
          if (!isShell) continue;

          const cubie = new THREE.Group();
          cubie.position.set(
            this._indexToCoord(x),
            this._indexToCoord(y),
            this._indexToCoord(z)
          );
          cubie.userData = { gx: x, gy: y, gz: z, stickers: {} };

          const body = new THREE.Mesh(cubieGeo, bodyMat);
          body.renderOrder = 2;
          cubie.add(body);

          if (y === last) addSticker(cubie, '+y', [0, sOff, 0], [-Math.PI / 2, 0, 0]);
          if (y === 0)    addSticker(cubie, '-y', [0, -sOff, 0], [Math.PI / 2, 0, 0]);
          if (x === last) addSticker(cubie, '+x', [sOff, 0, 0], [0, Math.PI / 2, 0]);
          if (x === 0)    addSticker(cubie, '-x', [-sOff, 0, 0], [0, -Math.PI / 2, 0]);
          if (z === last) addSticker(cubie, '+z', [0, 0, sOff], [0, 0, 0]);
          if (z === 0)    addSticker(cubie, '-z', [0, 0, -sOff], [0, Math.PI, 0]);

          // Signature subtle metallic center emblem ring on White center for GAN / MoYu
          if (this.size === 3 && x === 1 && y === 2 && z === 1 && (this.skin === 'gan' || this.skin === 'moyu')) {
            const ringGeo = new THREE.RingGeometry(tileSize * 0.17, tileSize * 0.25, 18);
            const ringMat = new THREE.MeshBasicMaterial({
              color: this.skin === 'gan' ? 0x0284c7 : 0x7e22ce,
              side: THREE.DoubleSide,
            });
            const emblem = new THREE.Mesh(ringGeo, ringMat);
            emblem.position.set(0, sOff + 0.003, 0);
            emblem.rotation.x = -Math.PI / 2;
            emblem.renderOrder = 2;
            cubie.add(emblem);
          }

          this.group.add(cubie);
          this.cubies.push(cubie);
        }
      }
    }

    // Invisible outer bounding box for fast direct raycasting
    const boxSize = this.totalWidth + 0.04;
    const hitGeo = new THREE.BoxGeometry(boxSize, boxSize, boxSize);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.hitBox = new THREE.Mesh(hitGeo, hitMat);
    this.group.add(this.hitBox);

    // Slice Highlight Frame
    this.highlightGroup = new THREE.Group();
    this.highlightGroup.visible = false;
    this.highlightGroup.renderOrder = 3;

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    this.hlBoxMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const hlBox = new THREE.Mesh(unitBox, this.hlBoxMat);
    hlBox.renderOrder = 3;
    this.highlightGroup.add(hlBox);

    const hlEdgeGeo = new THREE.EdgesGeometry(unitBox);
    this.hlEdgeMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.95,
    });
    const hlEdges = new THREE.LineSegments(hlEdgeGeo, this.hlEdgeMat);
    hlEdges.renderOrder = 3;
    this.highlightGroup.add(hlEdges);

    this.group.add(this.highlightGroup);

    if (this.onMove) this.onMove(this.getHistoryStrings(), 0);
  }

  /**
   * Raycasts directly onto the cube surface to find which cubie & face was touched.
   */
  getHitInfo(raycaster) {
    if (!this.hitBox) return null;
    const hits = raycaster.intersectObject(this.hitBox, false);
    if (!hits || hits.length === 0) return null;

    const hit = hits[0];
    const localPoint = this.group.worldToLocal(hit.point.clone());
    const localNormal = hit.face.normal.clone().round();

    const gx = this._coordToIndex(localPoint.x);
    const gy = this._coordToIndex(localPoint.y);
    const gz = this._coordToIndex(localPoint.z);

    let uAxis = new THREE.Vector3(1, 0, 0);
    let vAxis = new THREE.Vector3(0, 1, 0);
    if (Math.abs(localNormal.x) > 0.5) {
      uAxis.set(0, 0, 1);
      vAxis.set(0, 1, 0);
    } else if (Math.abs(localNormal.y) > 0.5) {
      uAxis.set(1, 0, 0);
      vAxis.set(0, 0, 1);
    }

    return {
      worldPoint: hit.point.clone(),
      localPoint,
      localNormal,
      grid: { x: gx, y: gy, z: gz },
      uAxis,
      vAxis,
    };
  }

  /**
   * Converts a 2D NDC drag vector from a hit point on the cube into an exact
   * { axis, index, dir, layerDepth, indices } rotation command.
   */
  computeDragMove(hitInfo, swipeNdcX, swipeNdcY, camera, layerDepth = 1) {
    if (!hitInfo) return null;
    const swipe = new THREE.Vector2(swipeNdcX, swipeNdcY);
    if (swipe.lengthSq() < 1e-6) return null;
    swipe.normalize();

    const p0 = hitInfo.worldPoint.clone().project(camera);
    const uWorld = hitInfo.uAxis.clone().applyQuaternion(this.group.quaternion);
    const vWorld = hitInfo.vAxis.clone().applyQuaternion(this.group.quaternion);

    const pu = hitInfo.worldPoint.clone().addScaledVector(uWorld, 0.5).project(camera);
    const pv = hitInfo.worldPoint.clone().addScaledVector(vWorld, 0.5).project(camera);

    const su = new THREE.Vector2(pu.x - p0.x, pu.y - p0.y).normalize();
    const sv = new THREE.Vector2(pv.x - p0.x, pv.y - p0.y).normalize();

    const dotU = swipe.dot(su);
    const dotV = swipe.dot(sv);

    let moveDirLocal;
    if (Math.abs(dotU) >= Math.abs(dotV)) {
      moveDirLocal = hitInfo.uAxis.clone().multiplyScalar(dotU >= 0 ? 1 : -1);
    } else {
      moveDirLocal = hitInfo.vAxis.clone().multiplyScalar(dotV >= 0 ? 1 : -1);
    }

    const omega = new THREE.Vector3().crossVectors(hitInfo.localNormal, moveDirLocal);
    let axis = 'x';
    let dir = 1;
    if (Math.abs(omega.x) > 0.5) {
      axis = 'x';
      dir = omega.x > 0 ? 1 : -1;
    } else if (Math.abs(omega.y) > 0.5) {
      axis = 'y';
      dir = omega.y > 0 ? 1 : -1;
    } else {
      axis = 'z';
      dir = omega.z > 0 ? 1 : -1;
    }

    const index = hitInfo.grid[axis];
    const effectiveDepth = this.size <= 2 ? 1 : Math.max(1, Math.min(2, layerDepth));
    const indices = this._resolveLayerIndices(index, effectiveDepth);

    return { axis, index, dir, layerDepth: indices.length, indices };
  }

  _resolveLayerIndices(index, layerDepth) {
    const clampedIdx = Math.max(0, Math.min(this.size - 1, index));
    if (layerDepth <= 1 || this.size <= 2) {
      return [clampedIdx];
    }
    // Wide 2-layer turn: expand inward toward cube center
    const mid = (this.size - 1) * 0.5;
    if (clampedIdx >= mid) {
      const prev = Math.max(0, clampedIdx - 1);
      return prev === clampedIdx ? [clampedIdx] : [prev, clampedIdx];
    } else {
      const next = Math.min(this.size - 1, clampedIdx + 1);
      return next === clampedIdx ? [clampedIdx] : [clampedIdx, next];
    }
  }

  _getNotation(axis, indices, dir) {
    const isWide = indices.length >= 2;
    const maxIdx = this.size - 1;
    const touchesHigh = indices.includes(maxIdx);
    const touchesLow = indices.includes(0);

    let base = '';
    let isCW = false;

    if (axis === 'x') {
      if (touchesHigh) { base = isWide ? 'r' : 'R'; isCW = dir === -1; }
      else if (touchesLow) { base = isWide ? 'l' : 'L'; isCW = dir === 1; }
      else { base = 'M'; isCW = dir === 1; }
    } else if (axis === 'y') {
      if (touchesHigh) { base = isWide ? 'u' : 'U'; isCW = dir === -1; }
      else if (touchesLow) { base = isWide ? 'd' : 'D'; isCW = dir === 1; }
      else { base = 'E'; isCW = dir === 1; }
    } else {
      if (touchesHigh) { base = isWide ? 'f' : 'F'; isCW = dir === -1; }
      else if (touchesLow) { base = isWide ? 'b' : 'B'; isCW = dir === 1; }
      else { base = 'S'; isCW = dir === -1; }
    }

    return isCW ? base : `${base}'`;
  }

  /**
   * Highlights the exact 1-layer or 2-layer slice being targeted.
   * Accepts either a raycast hitInfo or an explicit move object { axis, index, layerDepth }.
   */
  highlightLayer(hitInfo, layerDepth = 1) {
    if (!this.highlightGroup || !hitInfo) {
      this.clearHighlight();
      return;
    }

    let axis;
    let indices;

    if (hitInfo.axis && hitInfo.indices) {
      axis = hitInfo.axis;
      indices = hitInfo.indices;
    } else if (hitInfo.axis && typeof hitInfo.index === 'number') {
      axis = hitInfo.axis;
      indices = this._resolveLayerIndices(hitInfo.index, layerDepth);
    } else if (hitInfo.localNormal && hitInfo.grid) {
      // Default preview when pinching before dragging: highlight touched face slice
      const n = hitInfo.localNormal;
      axis = Math.abs(n.x) > 0.5 ? 'x' : (Math.abs(n.y) > 0.5 ? 'y' : 'z');
      indices = this._resolveLayerIndices(hitInfo.grid[axis], layerDepth);
    } else {
      this.clearHighlight();
      return;
    }

    const fullSpan = this.totalWidth + 0.14;
    const thickness = indices.length * this.cubieStep + 0.08;
    const avgIdx = indices.reduce((a, b) => a + b, 0) / indices.length;
    const centerCoord = this._indexToCoord(avgIdx);

    this.highlightGroup.scale.set(
      axis === 'x' ? thickness : fullSpan,
      axis === 'y' ? thickness : fullSpan,
      axis === 'z' ? thickness : fullSpan
    );
    this.highlightGroup.position.set(
      axis === 'x' ? centerCoord : 0,
      axis === 'y' ? centerCoord : 0,
      axis === 'z' ? centerCoord : 0
    );

    const isWide = indices.length >= 2;
    const hex = isWide ? 0xfbbf24 : 0x22d3ee;
    this.hlBoxMat.color.setHex(hex);
    this.hlEdgeMat.color.setHex(hex);
    this.highlightGroup.visible = true;
  }

  clearHighlight() {
    if (this.highlightGroup) {
      this.highlightGroup.visible = false;
    }
  }

  /**
   * Queues a smooth 90-degree rotation of 1 layer or 2 layers.
   */
  rotateLayer(axis, index, dir, layerDepth = 1, recordHistory = true, options = {}) {
    const indices = this._resolveLayerIndices(index, layerDepth);
    const notation = this._getNotation(axis, indices, dir);

    this.moveQueue.push({
      axis,
      index,
      indices,
      dir: dir >= 0 ? 1 : -1,
      layerDepth: indices.length,
      notation,
      recordHistory,
      duration: options.duration ?? 0.175,
      isManual: options.isManual ?? false,
      onComplete: options.onComplete || null,
    });

    this._startNextTurn();
  }

  _startNextTurn() {
    if (this.activeTurn || this.moveQueue.length === 0) return;

    const next = this.moveQueue.shift();
    this.isTurning = true;

    this.pivot.position.set(0, 0, 0);
    this.pivot.rotation.set(0, 0, 0);
    this.pivot.quaternion.identity();
    this.pivot.updateMatrixWorld(true);

    const prop = 'g' + next.axis;
    const targetCubies = this.cubies.filter((c) => next.indices.includes(c.userData[prop]));
    targetCubies.forEach((c) => this.pivot.attach(c));

    const cfg = SKIN_CONFIGS[this.skin];
    soundFX.playTurn(next.indices.length >= 2, cfg.isMagnetic);

    this.activeTurn = {
      ...next,
      targetCubies,
      elapsed: 0,
      targetAngle: next.dir * (Math.PI * 0.5),
    };
  }

  _snapCubie(cubie) {
    const gx = this._coordToIndex(cubie.position.x);
    const gy = this._coordToIndex(cubie.position.y);
    const gz = this._coordToIndex(cubie.position.z);

    cubie.position.set(
      this._indexToCoord(gx),
      this._indexToCoord(gy),
      this._indexToCoord(gz)
    );
    cubie.userData.gx = gx;
    cubie.userData.gy = gy;
    cubie.userData.gz = gz;

    // Orthogonalize rotation matrix to exact multiples of 90 degrees
    const mat = new THREE.Matrix4().makeRotationFromQuaternion(cubie.quaternion);
    const e = mat.elements;
    for (let col = 0; col < 3; col++) {
      const i = col * 4;
      const ax = Math.abs(e[i]);
      const ay = Math.abs(e[i + 1]);
      const az = Math.abs(e[i + 2]);
      if (ax >= ay && ax >= az) {
        e[i] = Math.sign(e[i]) || 1; e[i + 1] = 0; e[i + 2] = 0;
      } else if (ay >= ax && ay >= az) {
        e[i] = 0; e[i + 1] = Math.sign(e[i + 1]) || 1; e[i + 2] = 0;
      } else {
        e[i] = 0; e[i + 1] = 0; e[i + 2] = Math.sign(e[i + 2]) || 1;
      }
    }
    cubie.quaternion.setFromRotationMatrix(mat).normalize();
  }

  _recordMove(move) {
    const prev = this.moveHistory[this.moveHistory.length - 1];
    const sameLayer =
      prev &&
      prev.axis === move.axis &&
      prev.indices.length === move.indices.length &&
      prev.indices.every((v, i) => v === move.indices[i]);

    if (sameLayer && prev.dir === -move.dir) {
      this.moveHistory.pop();
    } else {
      this.moveHistory.push({
        axis: move.axis,
        index: move.index,
        indices: [...move.indices],
        dir: move.dir,
        layerDepth: move.layerDepth,
        notation: move.notation,
      });
    }

    // Compact notation strip
    const lastStr = this.displayHistory[this.displayHistory.length - 1];
    const base = move.notation.replace("'", '');
    if (lastStr === move.notation) {
      this.displayHistory[this.displayHistory.length - 1] = `${base}2`;
    } else if (lastStr && lastStr.replace("'", '') === base && lastStr !== `${base}2`) {
      this.displayHistory.pop();
    } else {
      this.displayHistory.push(move.notation);
      if (this.displayHistory.length > 48) this.displayHistory.shift();
    }

    if (this.onMove) {
      this.onMove(this.getHistoryStrings(), this.moveHistory.length);
    }
  }

  isSolved() {
    const last = this.size - 1;
    const checks = [
      { axis: 'x', val: last, worldDir: new THREE.Vector3(1, 0, 0) },
      { axis: 'x', val: 0,    worldDir: new THREE.Vector3(-1, 0, 0) },
      { axis: 'y', val: last, worldDir: new THREE.Vector3(0, 1, 0) },
      { axis: 'y', val: 0,    worldDir: new THREE.Vector3(0, -1, 0) },
      { axis: 'z', val: last, worldDir: new THREE.Vector3(0, 0, 1) },
      { axis: 'z', val: 0,    worldDir: new THREE.Vector3(0, 0, -1) },
    ];
    const tmp = new THREE.Vector3();

    for (const chk of checks) {
      let expected = null;
      const prop = 'g' + chk.axis;
      for (const cubie of this.cubies) {
        if (cubie.userData[prop] !== chk.val) continue;
        let found = null;
        for (const [fKey, code] of Object.entries(cubie.userData.stickers)) {
          tmp.copy(LOCAL_FACE_NORMALS[fKey]).applyQuaternion(cubie.quaternion);
          if (tmp.dot(chk.worldDir) > 0.85) {
            found = code;
            break;
          }
        }
        if (!found) return false;
        if (expected === null) expected = found;
        else if (found !== expected) return false;
      }
    }
    return true;
  }

  scramble(moves = 20) {
    if (this.isAutoBusy || this.isTurning) return false;
    soundFX.unlock();
    this.isAutoBusy = true;

    const axes = ['x', 'y', 'z'];
    let lastAxis = null;

    for (let i = 0; i < moves; i++) {
      const avail = axes.filter((a) => a !== lastAxis);
      const axis = avail[Math.floor(Math.random() * avail.length)];
      lastAxis = axis;

      const index = Math.floor(Math.random() * this.size);
      const dir = Math.random() < 0.5 ? 1 : -1;
      const layerDepth = this.size >= 3 && Math.random() < 0.22 ? 2 : 1;

      this.rotateLayer(axis, index, dir, layerDepth, true, {
        duration: 0.082,
        isManual: false,
        onComplete:
          i === moves - 1
            ? () => {
                this.isAutoBusy = false;
                this.hasBeenScrambled = true;
              }
            : null,
      });
    }
    return true;
  }

  autoSolve() {
    if (this.isAutoBusy || this.isTurning) return false;
    soundFX.unlock();

    if (this.moveHistory.length === 0) {
      return false;
    }

    this.isAutoBusy = true;
    const inverseSteps = [...this.moveHistory].reverse().map((m) => ({
      axis: m.axis,
      index: m.index,
      dir: -m.dir,
      layerDepth: m.layerDepth,
    }));

    this.moveHistory = [];

    inverseSteps.forEach((step, idx) => {
      const isLast = idx === inverseSteps.length - 1;
      this.rotateLayer(step.axis, step.index, step.dir, step.layerDepth, false, {
        duration: 0.115,
        isManual: false,
        onComplete: () => {
          const indices = this._resolveLayerIndices(step.index, step.layerDepth);
          const note = this._getNotation(step.axis, indices, step.dir);
          this.displayHistory.push(note);
          if (this.displayHistory.length > 48) this.displayHistory.shift();

          if (isLast) {
            this.isAutoBusy = false;
            this.hasBeenScrambled = false;
            this.displayHistory = [];
            soundFX.playSolved();
            if (this.onMove) this.onMove([], 0);
            if (this.onSolved) this.onSolved(true);
          } else if (this.onMove) {
            this.onMove(this.getHistoryStrings(), inverseSteps.length - idx - 1);
          }
        },
      });
    });

    return true;
  }

  update(dt) {
    if (!this.activeTurn) return;

    this.activeTurn.elapsed += dt;
    const t = Math.min(1, this.activeTurn.elapsed / this.activeTurn.duration);
    const eased = 1 - Math.pow(1 - t, 3); // Cubic ease-out

    this.pivot.rotation[this.activeTurn.axis] = this.activeTurn.targetAngle * eased;

    if (t >= 1) {
      this.pivot.rotation[this.activeTurn.axis] = this.activeTurn.targetAngle;
      this.pivot.updateMatrixWorld(true);

      this.activeTurn.targetCubies.forEach((cubie) => {
        this.group.attach(cubie);
        this._snapCubie(cubie);
      });

      this.pivot.rotation.set(0, 0, 0);
      this.pivot.quaternion.identity();

      const completed = this.activeTurn;
      this.activeTurn = null;
      this.isTurning = false;

      if (completed.recordHistory) {
        this._recordMove(completed);
      }

      if (completed.isManual && this.hasBeenScrambled && this.isSolved()) {
        this.hasBeenScrambled = false;
        this.moveHistory = [];
        soundFX.playSolved();
        if (this.onSolved) this.onSolved(false);
      }

      if (completed.onComplete) {
        completed.onComplete();
      }

      this._startNextTurn();
    }
  }

  getHistoryStrings() {
    return [...this.displayHistory];
  }

  getMoveCount() {
    return this.moveHistory.length;
  }

  isBusy() {
    return this.isTurning || this.isAutoBusy || this.moveQueue.length > 0;
  }
}