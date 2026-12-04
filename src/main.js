import { LEVELS } from './levels.js';
import {
  DT,
  DIAL_SPEEDS,
  DIAL_LABELS,
  createSimState,
  setDial,
  stepSim,
} from './sim.js';
import {
  LOGICAL_WIDTH,
  LOGICAL_HEIGHT,
  getViewportTransform,
  computeBeltControlAnchors,
  createRenderState,
  advanceRenderState,
  renderGame,
  findBeltAtPoint,
} from './renderer.js';

const homeScreenEl = document.getElementById('homeScreen');
const gameShellEl = document.getElementById('gameShell');
const btnStartGame = document.getElementById('btnStartGame');
const homeLevelGridEl = document.getElementById('homeLevelGrid');

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const beltControlsLayerEl = document.getElementById('beltControlsLayer');

const levelStripEl = document.getElementById('levelStrip');
const levelBadgeEl = document.getElementById('levelBadge');
const levelLessonEl = document.getElementById('levelLesson');
const statTimeEl = document.getElementById('statTime');
const statCratesEl = document.getElementById('statCrates');

const btnHome = document.getElementById('btnHome');
const btnPlayPause = document.getElementById('btnPlayPause');
const btnSpeed = document.getElementById('btnSpeed');
const btnReset = document.getElementById('btnReset');

const overlayEl = document.getElementById('resultOverlay');
const overlayTagEl = document.getElementById('overlayTag');
const overlayTitleEl = document.getElementById('overlayTitle');
const overlayDescEl = document.getElementById('overlayDesc');
const btnOverlayRetry = document.getElementById('btnOverlayRetry');
const btnOverlayNext = document.getElementById('btnOverlayNext');

const SOLVED_KEY = 'canal-belts-solved-v1';
const solvedSet = new Set(JSON.parse(localStorage.getItem(SOLVED_KEY) || '[]'));

let inHomeScreen = true;
let currentLevelIndex = 0;
let simState = null;
let renderState = createRenderState();
let podAnchors = [];
let paused = false;
let simMultiplier = 1;
let accumulator = 0;
let lastFrameMs = performance.now();
let overlayShown = false;
let viewport = { cssW: LOGICAL_WIDTH, cssH: LOGICAL_HEIGHT, dpr: 1 };

function syncCanvasDpr() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = Math.max(1, canvas.clientWidth || LOGICAL_WIDTH);
  const cssH = Math.max(1, canvas.clientHeight || LOGICAL_HEIGHT);
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  const resized = cssW !== viewport.cssW || cssH !== viewport.cssH;
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  viewport = { cssW, cssH, dpr };
  if (resized) {
    positionBeltPods();
  }
}

function saveSolved(levelId) {
  solvedSet.add(levelId);
  try {
    localStorage.setItem(SOLVED_KEY, JSON.stringify([...solvedSet]));
  } catch {
    // Ignore storage quota errors
  }
}

function buildHomeGrid() {
  homeLevelGridEl.innerHTML = '';
  LEVELS.forEach((lvl, idx) => {
    const btn = document.createElement('button');
    btn.className = 'home-lvl-btn';
    if (solvedSet.has(lvl.id)) btn.classList.add('solved');

    const num = document.createElement('span');
    num.className = 'home-lvl-num';
    num.textContent = solvedSet.has(lvl.id) ? `Level ${lvl.id} ✓` : `Level ${lvl.id}`;

    const name = document.createElement('span');
    name.className = 'home-lvl-name';
    name.textContent = lvl.name;

    btn.appendChild(num);
    btn.appendChild(name);
    btn.addEventListener('click', () => enterGame(idx));
    homeLevelGridEl.appendChild(btn);
  });
}

function showHomeScreen() {
  inHomeScreen = true;
  paused = true;
  overlayEl.classList.add('hidden');
  gameShellEl.classList.add('hidden');
  homeScreenEl.classList.remove('hidden');
  buildHomeGrid();
}

function enterGame(index) {
  inHomeScreen = false;
  homeScreenEl.classList.add('hidden');
  gameShellEl.classList.remove('hidden');
  syncCanvasDpr();
  loadLevel(index);
}

btnStartGame.addEventListener('click', () => enterGame(0));

function buildLevelStrip() {
  levelStripEl.innerHTML = '';
  LEVELS.forEach((lvl, idx) => {
    const btn = document.createElement('button');
    btn.className = 'lvl-pill';
    if (idx === currentLevelIndex) btn.classList.add('active');
    if (solvedSet.has(lvl.id)) btn.classList.add('solved');
    btn.textContent = String(lvl.id);
    btn.title = `${lvl.id}. ${lvl.name}`;
    btn.addEventListener('click', () => loadLevel(idx));
    levelStripEl.appendChild(btn);
  });
}

function buildBeltControls(level) {
  beltControlsLayerEl.innerHTML = '';
  podAnchors = computeBeltControlAnchors(simState, level);

  podAnchors.forEach((anchor) => {
    const dIdx = anchor.dialIndex;
    const dial = level.dials[dIdx];

    const pod = document.createElement('div');
    pod.className = 'belt-pod';
    pod.dataset.dialIndex = String(dIdx);
    pod.title = `${dial.label} (Key ${dIdx + 1})`;

    pod.addEventListener('mouseenter', () => {
      renderState.hoveredDialIndex = dIdx;
      syncDialUI();
    });
    pod.addEventListener('mouseleave', () => {
      if (renderState.hoveredDialIndex === dIdx) {
        renderState.hoveredDialIndex = -1;
        syncDialUI();
      }
    });

    const label = document.createElement('span');
    label.className = 'pod-label';
    label.innerHTML = `<i class="pod-dot"></i>${anchor.beltId}`;

    const stops = document.createElement('div');
    stops.className = 'pod-stops';

    for (let v = 0; v < DIAL_SPEEDS.length; v++) {
      const btn = document.createElement('button');
      btn.className = `pod-btn ${v === 0 ? 'is-stop' : 'is-flow'}`;
      btn.textContent = String(v);
      btn.title = `${dial.label}: ${DIAL_LABELS[v]}`;
      btn.dataset.value = String(v);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        applyDialChange(dIdx, v);
      });
      stops.appendChild(btn);
    }

    pod.appendChild(label);
    pod.appendChild(stops);
    beltControlsLayerEl.appendChild(pod);
  });

  positionBeltPods();
  syncDialUI();
}

function positionBeltPods() {
  const { scale, ox, oy } = getViewportTransform(viewport.cssW, viewport.cssH);
  const pods = beltControlsLayerEl.querySelectorAll('.belt-pod');
  pods.forEach((pod, idx) => {
    const anchor = podAnchors[idx];
    if (!anchor) return;
    const px = ox + anchor.x * scale;
    const py = oy + anchor.y * scale;
    const clampedX = Math.max(96, Math.min(viewport.cssW - 96, px));
    const clampedY = Math.max(26, Math.min(viewport.cssH - 26, py));
    pod.style.left = `${clampedX}px`;
    pod.style.top = `${clampedY}px`;
  });
}

function syncDialUI() {
  const pods = beltControlsLayerEl.querySelectorAll('.belt-pod');
  pods.forEach((pod) => {
    const dIdx = Number(pod.dataset.dialIndex);
    const val = simState.dials[dIdx];
    pod.classList.toggle('state-stop', val === 0);
    pod.classList.toggle('state-flow', val > 0);
    pod.classList.toggle('hovered', renderState.hoveredDialIndex === dIdx);
    pod.querySelectorAll('.pod-btn').forEach((btn) => {
      const bVal = Number(btn.dataset.value);
      btn.classList.toggle('active', bVal === val);
    });
  });
}

function applyDialChange(dialIndex, value) {
  if (!simState || simState.status !== 'running') return;
  setDial(simState, dialIndex, value);
  syncDialUI();
}

function loadLevel(index) {
  currentLevelIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
  const level = LEVELS[currentLevelIndex];
  simState = createSimState(level);
  renderState = createRenderState();
  paused = false;
  accumulator = 0;
  overlayShown = false;
  overlayEl.classList.add('hidden');

  levelBadgeEl.textContent = `L${level.id} · ${level.name}`;
  levelLessonEl.textContent = level.lesson;
  btnPlayPause.textContent = 'Pause';

  buildLevelStrip();
  buildBeltControls(level);
  updateTelemetry();
}

function updateTelemetry() {
  statTimeEl.textContent = `${simState.time.toFixed(1)}s`;
  statCratesEl.textContent = `${simState.deliveredCount} / ${simState.totalCrates}`;
}

function showResultOverlay() {
  overlayShown = true;
  const level = LEVELS[currentLevelIndex];
  if (simState.status === 'won') {
    saveSolved(level.id);
    buildLevelStrip();
    const minSlack = Math.min(simState.minCrateSlack, simState.minGateSlack);
    const slackText = Number.isFinite(minSlack)
      ? ` Minimum clearance slack: ${minSlack.toFixed(2)}s.`
      : '';
    overlayTagEl.textContent = 'CHANNEL CLEAR';
    overlayTagEl.className = 'overlay-tag win';
    overlayTitleEl.textContent = `${level.name} Complete`;
    overlayDescEl.textContent = `All ${simState.totalCrates} crates delivered in ${simState.time.toFixed(
      1
    )}s.${slackText}`;
    btnOverlayNext.style.display =
      currentLevelIndex < LEVELS.length - 1 ? 'inline-flex' : 'none';
  } else {
    overlayTagEl.textContent = 'FLOW BLOCKED';
    overlayTagEl.className = 'overlay-tag fail';
    overlayTitleEl.textContent = 'Collision Detected';
    overlayDescEl.textContent =
      simState.failReason?.message || 'Crates collided on the canal.';
    btnOverlayNext.style.display = 'none';
  }
  overlayEl.classList.remove('hidden');
}

function canvasLogicalPoint(e) {
  const rect = canvas.getBoundingClientRect();
  const { scale, ox, oy } = getViewportTransform(rect.width, rect.height);
  return {
    x: (e.clientX - rect.left - ox) / scale,
    y: (e.clientY - rect.top - oy) / scale,
  };
}

canvas.addEventListener('mousemove', (e) => {
  if (!simState) return;
  const { x, y } = canvasLogicalPoint(e);
  const belt = findBeltAtPoint(simState, x, y);
  const nextHover = belt ? belt.dialIndex : -1;
  if (nextHover !== renderState.hoveredDialIndex) {
    renderState.hoveredDialIndex = nextHover;
    canvas.style.cursor = belt ? 'pointer' : 'default';
    syncDialUI();
  }
});

canvas.addEventListener('mouseleave', () => {
  if (renderState.hoveredDialIndex !== -1) {
    renderState.hoveredDialIndex = -1;
    canvas.style.cursor = 'default';
    syncDialUI();
  }
});

canvas.addEventListener('click', (e) => {
  if (!simState || simState.status !== 'running') return;
  const { x, y } = canvasLogicalPoint(e);
  const belt = findBeltAtPoint(simState, x, y);
  if (belt) {
    const nextVal = (simState.dials[belt.dialIndex] + 1) % DIAL_SPEEDS.length;
    applyDialChange(belt.dialIndex, nextVal);
  }
});

btnPlayPause.addEventListener('click', () => {
  if (simState.status !== 'running') return;
  paused = !paused;
  btnPlayPause.textContent = paused ? 'Play' : 'Pause';
});

btnSpeed.addEventListener('click', () => {
  simMultiplier = simMultiplier === 1 ? 2 : 1;
  btnSpeed.textContent = `${simMultiplier}x`;
});

btnHome.addEventListener('click', () => showHomeScreen());
btnReset.addEventListener('click', () => loadLevel(currentLevelIndex));
btnOverlayRetry.addEventListener('click', () => loadLevel(currentLevelIndex));
btnOverlayNext.addEventListener('click', () => {
  if (currentLevelIndex < LEVELS.length - 1) loadLevel(currentLevelIndex + 1);
});

window.addEventListener('keydown', (e) => {
  if (inHomeScreen) return;
  if (e.key === 'r' || e.key === 'R') {
    loadLevel(currentLevelIndex);
  } else if (e.key === ' ') {
    e.preventDefault();
    btnPlayPause.click();
  } else if (e.key >= '1' && e.key <= '5') {
    const dIdx = Number(e.key) - 1;
    if (dIdx < simState.dials.length) {
      const nextVal = (simState.dials[dIdx] + 1) % DIAL_SPEEDS.length;
      applyDialChange(dIdx, nextVal);
    }
  }
});

function loop(nowMs) {
  const rawDt = Math.min(0.1, (nowMs - lastFrameMs) / 1000);
  lastFrameMs = nowMs;

  if (!inHomeScreen && simState) {
    syncCanvasDpr();
    if (!paused && simState.status === 'running') {
      accumulator += rawDt * simMultiplier;
      while (accumulator >= DT && simState.status === 'running') {
        stepSim(simState);
        advanceRenderState(renderState, simState, DT);
        accumulator -= DT;
      }
    } else {
      advanceRenderState(renderState, simState, rawDt);
    }

    renderGame(ctx, simState, LEVELS[currentLevelIndex], renderState, viewport, podAnchors);
    updateTelemetry();

    if (simState.status !== 'running' && !overlayShown) {
      showResultOverlay();
    }
  }

  requestAnimationFrame(loop);
}

const initialLevelParam = Number(new URLSearchParams(window.location.search).get('level'));
if (Number.isInteger(initialLevelParam) && initialLevelParam >= 1 && initialLevelParam <= LEVELS.length) {
  enterGame(initialLevelParam - 1);
} else {
  showHomeScreen();
}
requestAnimationFrame(loop);
