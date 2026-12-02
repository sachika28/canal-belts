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
  createRenderState,
  advanceRenderState,
  renderGame,
  findBeltAtPoint,
} from './renderer.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const clearedSummaryEl = document.getElementById('clearedSummary');
const levelStripEl = document.getElementById('levelStrip');
const levelBadgeEl = document.getElementById('levelBadge');
const levelNameEl = document.getElementById('levelName');
const levelLessonEl = document.getElementById('levelLesson');
const statTimeEl = document.getElementById('statTime');
const statCratesEl = document.getElementById('statCrates');
const statStatusEl = document.getElementById('statStatus');
const dialDeckEl = document.getElementById('dialDeck');

const btnPlayPause = document.getElementById('btnPlayPause');
const playPauseLabel = document.getElementById('playPauseLabel');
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

const STOP_NAMES = ['Stop', 'Creep', 'Cruise', 'Swift'];

let currentLevelIndex = 0;
let simState = null;
let renderState = createRenderState();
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
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  viewport = { cssW, cssH, dpr };
}

function saveSolved(levelId) {
  solvedSet.add(levelId);
  try {
    localStorage.setItem(SOLVED_KEY, JSON.stringify([...solvedSet]));
  } catch {
    // Ignore storage quota errors
  }
}

function buildLevelStrip() {
  levelStripEl.innerHTML = '';
  clearedSummaryEl.textContent = `${solvedSet.size} / ${LEVELS.length} Cleared`;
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

function buildDialDeck(level) {
  dialDeckEl.innerHTML = '';
  level.dials.forEach((dial, dIdx) => {
    const card = document.createElement('div');
    card.className = 'dial-card';
    card.dataset.dialIndex = String(dIdx);

    card.addEventListener('mouseenter', () => {
      renderState.hoveredDialIndex = dIdx;
    });
    card.addEventListener('mouseleave', () => {
      if (renderState.hoveredDialIndex === dIdx) {
        renderState.hoveredDialIndex = -1;
      }
    });

    const header = document.createElement('div');
    header.className = 'dial-header';

    const title = document.createElement('span');
    title.className = 'dial-title';
    title.innerHTML = `<span class="dial-key">${dIdx + 1}</span> ${dial.label}`;

    const readout = document.createElement('span');
    readout.className = 'dial-speed-readout s0';
    readout.id = `dial-readout-${dIdx}`;

    header.appendChild(title);
    header.appendChild(readout);

    const stops = document.createElement('div');
    stops.className = 'dial-stops';

    for (let v = 0; v < DIAL_SPEEDS.length; v++) {
      const btn = document.createElement('button');
      btn.className = `stop-btn stop-${v}`;
      btn.innerHTML = `<span>${v}</span><small>${STOP_NAMES[v]}</small>`;
      btn.title = DIAL_LABELS[v];
      btn.dataset.value = String(v);
      btn.addEventListener('click', () => applyDialChange(dIdx, v));
      stops.appendChild(btn);
    }

    card.appendChild(header);
    card.appendChild(stops);
    dialDeckEl.appendChild(card);
  });
  syncDialUI();
}

function syncDialUI() {
  const cards = dialDeckEl.querySelectorAll('.dial-card');
  cards.forEach((card, dIdx) => {
    const val = simState.dials[dIdx];
    const readout = card.querySelector('.dial-speed-readout');
    readout.textContent = `${DIAL_SPEEDS[val]} u/s`;
    readout.className = `dial-speed-readout s${val}`;
    card.classList.toggle('highlighted', renderState.hoveredDialIndex === dIdx);
    card.querySelectorAll('.stop-btn').forEach((btn) => {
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

  levelBadgeEl.textContent = `Level ${level.id} / ${LEVELS.length}`;
  levelNameEl.textContent = level.name;
  levelLessonEl.textContent = level.lesson;
  playPauseLabel.textContent = 'Pause';

  buildLevelStrip();
  buildDialDeck(level);
  updateTelemetry();
}

function updateTelemetry() {
  statTimeEl.textContent = `${simState.time.toFixed(1)}s`;
  statCratesEl.textContent = `${simState.deliveredCount} / ${simState.totalCrates}`;
  if (simState.status === 'won') {
    statStatusEl.textContent = 'Clear';
    statStatusEl.style.color = '#38c97a';
  } else if (simState.status === 'failed') {
    statStatusEl.textContent = 'Collision';
    statStatusEl.style.color = '#ef5350';
  } else if (paused) {
    statStatusEl.textContent = 'Paused';
    statStatusEl.style.color = '#f0b44c';
  } else {
    statStatusEl.textContent = 'Flowing';
    statStatusEl.style.color = '#4fc3f7';
  }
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
  playPauseLabel.textContent = paused ? 'Play' : 'Pause';
  updateTelemetry();
});

btnSpeed.addEventListener('click', () => {
  simMultiplier = simMultiplier === 1 ? 2 : 1;
  btnSpeed.textContent = `${simMultiplier}x`;
});

btnReset.addEventListener('click', () => loadLevel(currentLevelIndex));
btnOverlayRetry.addEventListener('click', () => loadLevel(currentLevelIndex));
btnOverlayNext.addEventListener('click', () => {
  if (currentLevelIndex < LEVELS.length - 1) loadLevel(currentLevelIndex + 1);
});

window.addEventListener('keydown', (e) => {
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
  syncCanvasDpr();
  const rawDt = Math.min(0.1, (nowMs - lastFrameMs) / 1000);
  lastFrameMs = nowMs;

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

  renderGame(ctx, simState, LEVELS[currentLevelIndex], renderState, viewport);
  updateTelemetry();

  if (simState.status !== 'running' && !overlayShown) {
    showResultOverlay();
  }

  requestAnimationFrame(loop);
}

syncCanvasDpr();
loadLevel(0);
requestAnimationFrame(loop);
