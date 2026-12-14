import * as THREE from 'three';
import { RubiksCube, CUBE_PRESETS, soundFX } from './cube.js';
import { CubePhysics } from './physics.js';
import { HandTracker } from './hand-tracking.js';
import { ArUiController } from './ui-ar.js';

// =============================================================================
// 1. SINGLE EXCLUSIVE STATE MACHINE
//    Only ONE of these 5 states is active at any point in time:
//    'IDLE' | 'UI_HOVER' | 'HOLDING' | 'TWISTING' | 'FLYING'
// =============================================================================
const VALID_STATES = new Set(['IDLE', 'UI_HOVER', 'HOLDING', 'TWISTING', 'FLYING']);
let appState = 'IDLE';

function setAppState(nextState, customHint = null) {
  if (!VALID_STATES.has(nextState)) return;
  appState = nextState;

  const stateEl = document.getElementById('state-label');
  const hintEl = document.getElementById('hint-label');
  const dotEl = document.getElementById('status-dot');

  const meta = {
    IDLE: {
      title: 'IDLE • Trên bàn',
      hint: 'Chụm vào ô màu để vặn hoặc nắm tay cầm 360°',
      color: '#22d3ee',
    },
    UI_HOVER: {
      title: 'UI_HOVER • Đang chọn nút',
      hint: 'Giữ 0.6s hoặc chụm ngón tay để kích hoạt nút',
      color: '#a78bfa',
    },
    HOLDING: {
      title: 'HOLDING • Đang cầm 360°',
      hint: 'Xoay cổ tay 360° • Vung tay & xòe ra để quăng',
      color: '#34d399',
    },
    TWISTING: {
      title: 'TWISTING • Đang vặn tầng',
      hint: 'Gạt nhẹ theo chiều muốn xoay tầng Rubik',
      color: '#fbbf24',
    },
    FLYING: {
      title: 'FLYING • Đang bay tự do',
      hint: 'Nảy trên bàn ảo • Bấm Triệu hồi nếu bay xa',
      color: '#fb7185',
    },
  }[appState];

  if (stateEl) stateEl.textContent = meta.title;
  if (hintEl) hintEl.textContent = customHint || meta.hint;
  if (dotEl) {
    dotEl.style.backgroundColor = meta.color;
    dotEl.style.boxShadow = `0 0 8px ${meta.color}`;
  }
}

// =============================================================================
// 2. DOM REFERENCES & APP SETTINGS
// =============================================================================
const videoEl = document.getElementById('webcam');
const studioBgEl = document.getElementById('studio-bg');
const canvasEl = document.getElementById('three-canvas');

const startOverlay = document.getElementById('start-overlay');
const startError = document.getElementById('start-error');
const btnStartAR = document.getElementById('btn-start-ar');
const btnStartStudio = document.getElementById('btn-start-studio');

const timerDisplay = document.getElementById('timer-display');
const moveCountEl = document.getElementById('move-count');
const fpsDisplay = document.getElementById('fps-display');
const historyStrip = document.getElementById('history-strip');
const oobBanner = document.getElementById('oob-banner');
const toastBox = document.getElementById('toast-box');
const toastText = document.getElementById('toast-text');

const btnRecall = document.getElementById('btn-recall');
const btnCubeType = document.getElementById('btn-cube-type');
const labelCubeType = document.getElementById('label-cube-type');
const btnLayerMode = document.getElementById('btn-layer-mode');
const labelLayerMode = document.getElementById('label-layer-mode');
const btnOcclusion = document.getElementById('btn-occlusion');
const labelOcclusion = document.getElementById('label-occlusion');
const btnScramble = document.getElementById('btn-scramble');
const btnSolve = document.getElementById('btn-solve');
const btnCam = document.getElementById('btn-cam');
const labelCam = document.getElementById('label-cam');
const btnHandMode = document.getElementById('btn-hand-mode');
const labelHandMode = document.getElementById('label-hand-mode');

const session = {
  started: false,
  studioMode: false,
  presetIndex: 0,       // Starts with 3x3 GAN UV
  layerDepth: 1,        // 1 = single outer slice, 2 = wide 2-layer slice
  occlusionOn: true,
  timerRunning: false,
  timerStartMs: 0,
  timerElapsedMs: 0,
  toastTimer: null,
};

function showToast(message, durationMs = 1700) {
  if (!toastBox || !toastText) return;
  toastText.textContent = message;
  toastBox.classList.add('visible');
  clearTimeout(session.toastTimer);
  session.toastTimer = setTimeout(() => {
    toastBox.classList.remove('visible');
  }, durationMs);
}

function formatTimer(ms) {
  const totalTenths = Math.floor(ms / 100);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${tenths}`;
}

function renderMoveHistory(historyList, totalCount) {
  moveCountEl.textContent = String(totalCount);
  if (!historyList || historyList.length === 0) {
    historyStrip.innerHTML = '<span style="color:#64748b;font-style:italic;font-size:11px;">Chưa có bước xoay nào</span>';
    return;
  }
  historyStrip.innerHTML = historyList
    .map((m, i) => {
      const isLatest = i === historyList.length - 1;
      const isWide = /^[rludfb]/.test(m);
      const cls = `move-chip${isWide ? ' wide' : ''}${isLatest ? ' latest' : ''}`;
      return `<span class="${cls}">${m}</span>`;
    })
    .join('');
  historyStrip.scrollLeft = historyStrip.scrollWidth;
}

// =============================================================================
// 3. MOBILE-OPTIMIZED THREE.JS RENDERER & PORTRAIT CAMERA
// =============================================================================
const renderer = new THREE.WebGLRenderer({
  canvas: canvasEl,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 65);

function updateResponsiveCamera() {
  const aspect = window.innerWidth / window.innerHeight;
  camera.aspect = aspect;
  // Dynamically adjust FOV & camera distance so portrait phones frame the cube large & centered
  if (aspect < 1) {
    camera.fov = Math.min(58, Math.max(46, 46 + (0.75 - aspect) * 24));
    const scale = Math.min(1.36, 0.92 / Math.max(0.46, aspect));
    camera.position.set(0, 3.8 * scale, 7.2 * scale);
  } else {
    camera.fov = 44;
    camera.position.set(0, 3.6, 6.8);
  }
  camera.lookAt(0, -0.35, 0);
  camera.updateProjectionMatrix();
}
updateResponsiveCamera();

// Lightweight 3-point lighting (zero heavy PMREM environment maps)
scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.38));

const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
keyLight.position.set(4.5, 9, 7);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
rimLight.position.set(-5, -2, 5);
scene.add(rimLight);

// Baked 2D Soft Radial Shadow on Virtual Table (fast 60FPS alternative to ShadowMap)
function createBakedShadowMesh(tableY) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.62)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 5.5), mat);
  mesh.rotation.x = -Math.PI * 0.5;
  mesh.position.y = tableY;
  mesh.renderOrder = 1;
  return mesh;
}

const TABLE_Y = -2.05;
const shadowMesh = createBakedShadowMesh(TABLE_Y);
scene.add(shadowMesh);

// =============================================================================
// 4. CORE MODULE INSTANCES
// =============================================================================
const initialPreset = CUBE_PRESETS[session.presetIndex];
const rubiksCube = new RubiksCube({
  size: initialPreset.size,
  skin: initialPreset.skin,
  onMove: (historyList, count) => renderMoveHistory(historyList, count),
  onSolved: (wasAuto) => {
    session.timerRunning = false;
    if (!wasAuto) {
      showToast(`🎉 Giải xong! Thành tích ${formatTimer(session.timerElapsedMs)}`, 3200);
    }
  },
});
scene.add(rubiksCube.group);

const physics = new CubePhysics(rubiksCube.group, {
  camera,
  shadowMesh,
  tableY: TABLE_Y,
  cubeHalfSize: 1.5,
});

const handTracker = new HandTracker();
const uiController = new ArUiController({
  dockId: 'hud-bottom-dock',
  cursorId: 'hand-cursor',
  ringId: 'cursor-ring-progress',
  dwellDuration: 0.6,
});

// =============================================================================
// 5. HAND INTERACTION CONTEXT (PINCH TWIST & WRIST-RELATIVE GRAB)
// =============================================================================
const raycaster = new THREE.Raycaster();
const ndcVec = new THREE.Vector2();

const handGesture = {
  // TWISTING context
  twistHitInfo: null,
  twistStartNdc: new THREE.Vector2(),
  twistCommitted: false,

  // HOLDING context (stores initial hand & cube orientation for natural 1:1 wrist rotation)
  grabHandInvQuat: new THREE.Quaternion(),
  grabCubeStartQuat: new THREE.Quaternion(),

  // 1-hand open palm orbit context
  orbitPrevNdc: null,
};

function resetTimer() {
  session.timerRunning = false;
  session.timerElapsedMs = 0;
  timerDisplay.textContent = '00:00.0';
}

function startTimerIfNeeded() {
  if (!session.timerRunning) {
    session.timerRunning = true;
    session.timerStartMs = performance.now() - session.timerElapsedMs;
  }
}

// =============================================================================
// 6. HUD BUTTONS & LAUNCH CONTROLS
// =============================================================================
btnStartAR.addEventListener('click', async () => {
  soundFX.unlock();
  btnStartAR.disabled = true;
  btnStartAR.textContent = 'Đang khởi động Camera sau...';

  try {
    await handTracker.init(videoEl, scene);
    studioBgEl.style.opacity = '0';
    session.studioMode = false;
    session.started = true;
    startOverlay.classList.add('hidden');
    labelCam.textContent = 'Cam Sau';
    setAppState('IDLE');
    showToast('📷 Camera sau AR đã bật!');
  } catch (err) {
    session.studioMode = true;
    studioBgEl.style.opacity = '1';
    startError.textContent = 'Không mở được Camera (cần chạy qua link HTTPS). Chuyển sang Nền tối Studio.';
    startError.classList.add('visible');
    setTimeout(() => {
      session.started = true;
      startOverlay.classList.add('hidden');
      setAppState('IDLE', 'Chế độ Studio • Vuốt trực tiếp lên khối');
    }, 1400);
  } finally {
    btnStartAR.disabled = false;
    btnStartAR.textContent = '📷 Bắt đầu với Camera sau AR';
  }
});

btnStartStudio.addEventListener('click', () => {
  soundFX.unlock();
  session.studioMode = true;
  studioBgEl.style.opacity = '1';
  session.started = true;
  startOverlay.classList.add('hidden');
  setAppState('IDLE', 'Nền tối Studio • Vuốt màn hình để chơi');
});

btnRecall.addEventListener('click', () => {
  soundFX.unlock();
  rubiksCube.clearHighlight();
  handGesture.twistHitInfo = null;
  handGesture.twistCommitted = false;
  physics.recallToCenter();
  oobBanner.classList.remove('visible');
  setAppState('FLYING', 'Đang triệu hồi Rubik về giữa bàn...');
});

btnCubeType.addEventListener('click', () => {
  soundFX.unlock();
  if (rubiksCube.isBusy()) return;

  session.presetIndex = (session.presetIndex + 1) % CUBE_PRESETS.length;
  const preset = CUBE_PRESETS[session.presetIndex];

  rubiksCube.rebuild(preset.size, preset.skin);
  labelCubeType.textContent = preset.label;
  resetTimer();
  physics.recallToCenter();
  setAppState('FLYING', `Đã đổi sang ${preset.label}`);
  showToast(`🧊 Đã đổi sang ${preset.label}`);
});

btnLayerMode.addEventListener('click', () => {
  soundFX.unlock();
  session.layerDepth = session.layerDepth === 1 ? 2 : 1;
  if (session.layerDepth === 2) {
    labelLayerMode.textContent = '2 Tầng';
    btnLayerMode.classList.remove('btn-cyan');
    btnLayerMode.classList.add('btn-warn');
    showToast('🥞 Chế độ xoay 2 Tầng cùng lúc (r, u, f)');
  } else {
    labelLayerMode.textContent = '1 Tầng';
    btnLayerMode.classList.remove('btn-warn');
    btnLayerMode.classList.add('btn-cyan');
    showToast('🧊 Chế độ xoay 1 Tầng (R, U, F)');
  }
});

btnOcclusion.addEventListener('click', () => {
  soundFX.unlock();
  session.occlusionOn = !session.occlusionOn;
  handTracker.setOcclusion(session.occlusionOn);

  if (session.occlusionOn) {
    labelOcclusion.textContent = 'Xuyên tay: BẬT';
    btnOcclusion.classList.remove('btn-muted');
    btnOcclusion.classList.add('btn-success');
    showToast('🖐️ Bật mặt nạ chiều sâu ngón tay 3D');
  } else {
    labelOcclusion.textContent = 'Xuyên tay: TẮT';
    btnOcclusion.classList.remove('btn-success');
    btnOcclusion.classList.add('btn-muted');
    showToast('Đã tắt xuyên ngón tay 3D');
  }
});

btnScramble.addEventListener('click', () => {
  soundFX.unlock();
  if (rubiksCube.isBusy()) return;
  resetTimer();
  const moveCount = rubiksCube.size === 2 ? 12 : (rubiksCube.size === 4 ? 26 : 20);
  if (rubiksCube.scramble(moveCount)) {
    showToast(`🎲 Đang xáo trộn (${moveCount} bước)...`);
  }
});

btnSolve.addEventListener('click', () => {
  soundFX.unlock();
  if (rubiksCube.isBusy()) return;
  if (rubiksCube.getMoveCount() === 0) {
    showToast('Khối Rubik đang ở trạng thái hoàn chỉnh!');
    return;
  }
  session.timerRunning = false;
  if (rubiksCube.autoSolve()) {
    showToast('✨ Đang tự động giải ngược từng bước...');
  }
});

btnCam.addEventListener('click', async () => {
  soundFX.unlock();
  try {
    if (session.studioMode) {
      await handTracker.init(videoEl, scene);
      session.studioMode = false;
      studioBgEl.style.opacity = '0';
      labelCam.textContent = 'Cam Sau';
      showToast('📷 Đã bật Camera sau AR');
      return;
    }
    const facing = await handTracker.switchCamera();
    labelCam.textContent = facing === 'environment' ? 'Cam Sau' : 'Cam Trước';
    showToast(facing === 'environment' ? '📷 Đã chuyển Camera sau' : '🤳 Đã chuyển Camera trước');
  } catch (_) {
    showToast('Không thể chuyển đổi camera trên thiết bị này');
  }
});

btnHandMode.addEventListener('click', async () => {
  soundFX.unlock();
  const nextMode = handTracker.handMode === '1-hand' ? '2-hand' : '1-hand';
  await handTracker.setHandMode(nextMode);
  labelHandMode.textContent = nextMode === '1-hand' ? '1 Tay' : '2 Tay';
  showToast(
    nextMode === '1-hand'
      ? '✋ Chế độ 1 Tay (tối ưu 60FPS)'
      : '🙌 Chế độ 2 Tay (1 tay cầm, 1 tay vặn)'
  );
});

// =============================================================================
// 7. DIRECT TOUCH / POINTER FALLBACK (WORKS EVEN WITHOUT CAMERA)
// =============================================================================
const touchCtrl = {
  active: false,
  mode: null, // 'twist' | 'orbit'
  hitInfo: null,
  startNdc: new THREE.Vector2(),
  prevClient: new THREE.Vector2(),
  committed: false,
};

canvasEl.addEventListener('pointerdown', (e) => {
  if (!session.started || rubiksCube.isAutoBusy) return;
  soundFX.unlock();
  canvasEl.setPointerCapture(e.pointerId);

  const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
  const ndcY = -(e.clientY / window.innerHeight) * 2 + 1;

  touchCtrl.active = true;
  touchCtrl.startNdc.set(ndcX, ndcY);
  touchCtrl.prevClient.set(e.clientX, e.clientY);
  touchCtrl.committed = false;

  ndcVec.set(ndcX, ndcY);
  raycaster.setFromCamera(ndcVec, camera);
  const hit = rubiksCube.getHitInfo(raycaster);

  if (hit && !rubiksCube.isTurning && appState === 'IDLE') {
    touchCtrl.mode = 'twist';
    touchCtrl.hitInfo = hit;
    rubiksCube.highlightLayer(hit, session.layerDepth);
    setAppState('TWISTING');
  } else {
    touchCtrl.mode = 'orbit';
    touchCtrl.hitInfo = null;
  }
});

canvasEl.addEventListener('pointermove', (e) => {
  if (!touchCtrl.active) return;
  const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
  const ndcY = -(e.clientY / window.innerHeight) * 2 + 1;

  if (touchCtrl.mode === 'twist' && touchCtrl.hitInfo && !touchCtrl.committed) {
    const dx = ndcX - touchCtrl.startNdc.x;
    const dy = ndcY - touchCtrl.startNdc.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.014) {
      const preview = rubiksCube.computeDragMove(
        touchCtrl.hitInfo,
        dx,
        dy,
        camera,
        session.layerDepth
      );
      if (preview) rubiksCube.highlightLayer(preview, session.layerDepth);
    }

    if (dist > 0.052) {
      const move = rubiksCube.computeDragMove(
        touchCtrl.hitInfo,
        dx,
        dy,
        camera,
        session.layerDepth
      );
      if (move) {
        touchCtrl.committed = true;
        startTimerIfNeeded();
        rubiksCube.rotateLayer(move.axis, move.index, move.dir, move.layerDepth, true, {
          isManual: true,
        });
      }
    }
  } else if (touchCtrl.mode === 'orbit') {
    const dx = e.clientX - touchCtrl.prevClient.x;
    const dy = e.clientY - touchCtrl.prevClient.y;
    touchCtrl.prevClient.set(e.clientX, e.clientY);
    physics.orbitByDelta(dx * 0.0095, dy * 0.0095);
  }
});

function handlePointerEnd(e) {
  if (!touchCtrl.active) return;
  touchCtrl.active = false;
  touchCtrl.mode = null;
  touchCtrl.hitInfo = null;
  touchCtrl.committed = false;
  rubiksCube.clearHighlight();
  if (appState === 'TWISTING') {
    setAppState('IDLE');
  }
  try {
    canvasEl.releasePointerCapture(e.pointerId);
  } catch (_) {}
}

canvasEl.addEventListener('pointerup', handlePointerEnd);
canvasEl.addEventListener('pointercancel', handlePointerEnd);

// =============================================================================
// 8. MAIN 60FPS ANIMATION LOOP & EXCLUSIVE STATE ORCHESTRATION
// =============================================================================
let prevFrameTime = performance.now();
let fpsCounter = 0;
let fpsLastSample = prevFrameTime;

function animate(now) {
  requestAnimationFrame(animate);

  const dt = Math.min(0.05, Math.max(0.001, (now - prevFrameTime) / 1000));
  prevFrameTime = now;

  // Update FPS counter
  fpsCounter++;
  if (now - fpsLastSample >= 600) {
    const fps = Math.round((fpsCounter * 1000) / (now - fpsLastSample));
    if (fpsDisplay) fpsDisplay.textContent = String(fps);
    fpsCounter = 0;
    fpsLastSample = now;
  }

  // Update Solve Timer
  if (session.timerRunning) {
    session.timerElapsedMs = now - session.timerStartMs;
    timerDisplay.textContent = formatTimer(session.timerElapsedMs);
  }

  // Idle turntable showcase before user taps Start
  if (!session.started) {
    physics.orbitByDelta(dt * 0.45, 0);
  }

  // Step 1: Update Hand Tracking & Virtual Air-Touch UI
  const hand = session.started && !session.studioMode
    ? handTracker.update(dt, rubiksCube.group, camera)
    : { hasHand: false };

  const isHoveringUi = hand.hasHand
    ? uiController.update(hand.indexScreenPos, hand.isPinch, dt)
    : uiController.update(null, false, dt);

  // Step 2: Advance Cube Physics & Layer Animations
  const physState = physics.update(dt);
  rubiksCube.update(dt);

  // Show Out-Of-Bounds warning banner if thrown off-screen
  const outOfBounds = physics.isOutOfBounds(camera);
  oobBanner.classList.toggle('visible', outOfBounds);

  // Step 3: Exclusive Single State Machine Transitions
  if (session.started && !touchCtrl.active) {
    if (isHoveringUi) {
      // Highest priority: Lock cube twisting/grabbing while index finger is over bottom dock
      if (appState !== 'UI_HOVER') {
        rubiksCube.clearHighlight();
        handGesture.twistHitInfo = null;
        handGesture.twistCommitted = false;
        handGesture.orbitPrevNdc = null;
        if (appState === 'HOLDING') {
          physics.releaseWithThrow(null);
        }
        setAppState('UI_HOVER');
      }
    } else if (physState === 'FLYING') {
      // Cube is airborne from a throw or magnetic recall
      if (appState !== 'FLYING') {
        rubiksCube.clearHighlight();
        handGesture.twistHitInfo = null;
        handGesture.orbitPrevNdc = null;
        setAppState('FLYING');
      }
    } else if (appState === 'HOLDING') {
      // Continue holding & rotating 360° while fist remains closed
      if (hand.hasHand && hand.isFist && hand.palmWorldPos && hand.palmQuat) {
        const deltaQ = hand.palmQuat.clone().multiply(handGesture.grabHandInvQuat);
        const targetCubeQ = deltaQ.multiply(handGesture.grabCubeStartQuat).normalize();
        physics.grab(hand.palmWorldPos, targetCubeQ);
      } else {
        // Hand opened or exited frame -> throw with hand momentum!
        physics.releaseWithThrow(hand.hasHand ? hand.palmVelocity : null);
        setAppState('FLYING');
      }
    } else if (appState === 'TWISTING') {
      // Determine which hand is doing the pinch twist (secondary hand in 2-hand mode, or primary in 1-hand)
      const twistHand =
        hand.mode === '2-hand' && hand.secondaryHand ? hand.secondaryHand : hand;

      if (hand.hasHand && twistHand && twistHand.isPinch && handGesture.twistHitInfo) {
        if (!handGesture.twistCommitted && !rubiksCube.isTurning) {
          const dx = twistHand.pinchScreenPos.ndcX - handGesture.twistStartNdc.x;
          const dy = twistHand.pinchScreenPos.ndcY - handGesture.twistStartNdc.y;
          const dist = Math.hypot(dx, dy);

          if (dist > 0.015) {
            const preview = rubiksCube.computeDragMove(
              handGesture.twistHitInfo,
              dx,
              dy,
              camera,
              session.layerDepth
            );
            if (preview) rubiksCube.highlightLayer(preview, session.layerDepth);
          }

          if (dist > 0.056) {
            const move = rubiksCube.computeDragMove(
              handGesture.twistHitInfo,
              dx,
              dy,
              camera,
              session.layerDepth
            );
            if (move) {
              handGesture.twistCommitted = true;
              startTimerIfNeeded();
              rubiksCube.rotateLayer(move.axis, move.index, move.dir, move.layerDepth, true, {
                isManual: true,
              });
            }
          }
        }
      } else {
        // Pinch released -> return cleanly to IDLE
        handGesture.twistHitInfo = null;
        handGesture.twistCommitted = false;
        rubiksCube.clearHighlight();
        setAppState('IDLE');
      }
    } else {
      // Currently 'IDLE' (or just exited 'UI_HOVER') -> evaluate new hand gesture
      if (appState !== 'IDLE') {
        setAppState('IDLE');
      }

      if (hand.hasHand && !rubiksCube.isAutoBusy) {
        const twistHand =
          hand.mode === '2-hand' && hand.secondaryHand ? hand.secondaryHand : hand;

        if (twistHand && twistHand.isPinch && twistHand.pinchScreenPos && !rubiksCube.isTurning) {
          // Raycast directly onto the Rubik's cube surface
          ndcVec.set(twistHand.pinchScreenPos.ndcX, twistHand.pinchScreenPos.ndcY);
          raycaster.setFromCamera(ndcVec, camera);
          const hit = rubiksCube.getHitInfo(raycaster);

          if (hit) {
            handGesture.twistHitInfo = hit;
            handGesture.twistStartNdc.set(
              twistHand.pinchScreenPos.ndcX,
              twistHand.pinchScreenPos.ndcY
            );
            handGesture.twistCommitted = false;
            handGesture.orbitPrevNdc = null;
            rubiksCube.highlightLayer(hit, session.layerDepth);
            setAppState('TWISTING');
          }
        } else if (hand.isFist && hand.palmWorldPos && hand.palmQuat) {
          // Closed fist grabs the cube into mid-air for 360° wrist inspection & throwing
          handGesture.grabHandInvQuat.copy(hand.palmQuat).invert();
          handGesture.grabCubeStartQuat.copy(rubiksCube.group.quaternion);
          handGesture.orbitPrevNdc = null;
          physics.grab(hand.palmWorldPos, handGesture.grabCubeStartQuat);
          setAppState('HOLDING');
        } else if (hand.isOpen && hand.mode === '1-hand' && hand.indexScreenPos) {
          // Open palm in 1-hand mode smoothly orbits camera angle around the cube
          if (!handGesture.orbitPrevNdc) {
            handGesture.orbitPrevNdc = new THREE.Vector2(
              hand.indexScreenPos.ndcX,
              hand.indexScreenPos.ndcY
            );
          } else {
            const dx = hand.indexScreenPos.ndcX - handGesture.orbitPrevNdc.x;
            const dy = hand.indexScreenPos.ndcY - handGesture.orbitPrevNdc.y;
            handGesture.orbitPrevNdc.set(
              hand.indexScreenPos.ndcX,
              hand.indexScreenPos.ndcY
            );
            physics.orbitByDelta(dx * 2.8, -dy * 2.8);
          }
        } else {
          handGesture.orbitPrevNdc = null;
        }
      } else {
        handGesture.orbitPrevNdc = null;
      }
    }
  }

  renderer.render(scene, camera);
}

// =============================================================================
// 9. RESIZE & GESTURE GUARD
// =============================================================================
window.addEventListener('resize', () => {
  updateResponsiveCamera();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

setAppState('IDLE');
requestAnimationFrame(animate);