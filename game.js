const { MinHeap, computePriorityScore, resolvePlaneStatus } = window.AirportMinHeap;

// ============================================================================
// Constants & Airline Palette
// ============================================================================
const AIRLINES = [
  { name: 'Air India', prefix: 'AI', color: '#e63946', accent: '#ffb703' },
  { name: 'IndiGo', prefix: 'IND', color: '#1d4ed8', accent: '#60a5fa' },
  { name: 'SkyJet', prefix: 'SKY', color: '#0284c7', accent: '#fde047' },
  { name: 'Vistara', prefix: 'VIS', color: '#7e22ce', accent: '#e9d5ff' },
  { name: 'SpiceWing', prefix: 'SPW', color: '#ea580c', accent: '#fed7aa' },
  { name: 'AeroNova', prefix: 'ARN', color: '#059669', accent: '#a7f3d0' },
];

const CAMPAIGN_TARGET_LANDINGS = 15;
const INITIAL_LIVES = 3;
const INITIAL_PLANES = 4;
const MAX_AIRBORNE = 9;
const FUEL_TICK_INTERVAL_SEC = 1.5;
const SPAWN_INTERVAL_SEC = 7.2;

// ============================================================================
// Web Audio API Sound Engine (Zero external assets)
// ============================================================================
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  _ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playSelect() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.06);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playLandChime() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5 E5 G5
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.085;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  playEmergencyAlarm() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.22].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const t = now + offset;
      osc.frequency.setValueAtTime(880, t);
      osc.frequency.setValueAtTime(660, t + 0.1);
      gain.gain.setValueAtTime(0.07, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  playCrash() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Sub-bass thud
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.42);
    oscGain.gain.setValueAtTime(0.28, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);

    // Filtered noise burst
    const bufferSize = Math.floor(ctx.sampleRate * 0.4);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, now);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.22, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    noise.connect(filter).connect(noiseGain).connect(ctx.destination);
    noise.start(now);
  }

  playHeapOp() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.09);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }
}

// ============================================================================
// DOM References
// ============================================================================
const canvas = document.getElementById('airportCanvas');
const ctx = canvas.getContext('2d');

const alertToast = document.getElementById('alertToast');
const pauseOverlay = document.getElementById('pauseOverlay');
const heartsDisplay = document.getElementById('heartsDisplay');
const scoreDisplay = document.getElementById('scoreDisplay');
const roundLabel = document.getElementById('roundLabel');
const roundDisplay = document.getElementById('roundDisplay');
const timeDisplay = document.getElementById('timeDisplay');
const selectedPlaneLabel = document.getElementById('selectedPlaneLabel');
const landBtn = document.getElementById('landBtn');
const pauseBtn = document.getElementById('pauseBtn');
const speedBtn = document.getElementById('speedBtn');
const hintBtn = document.getElementById('hintBtn');
const muteBtn = document.getElementById('muteBtn');
const restartBtn = document.getElementById('restartBtn');
const modeCampaignBtn = document.getElementById('modeCampaignBtn');
const modeEndlessBtn = document.getElementById('modeEndlessBtn');

const queueList = document.getElementById('queueList');
const airborneCountBadge = document.getElementById('airborneCountBadge');

// CRUD Drawer DOM
const crudToggleBtn = document.getElementById('crudToggleBtn');
const crudBody = document.getElementById('crudBody');
const crudChevron = document.getElementById('crudChevron');
const heapInvariantBadge = document.getElementById('heapInvariantBadge');
const sandboxModeCheckbox = document.getElementById('sandboxModeCheckbox');
const crudInsertForm = document.getElementById('crudInsertForm');
const insertIdInput = document.getElementById('insertIdInput');
const insertAirlineSelect = document.getElementById('insertAirlineSelect');
const insertFuelInput = document.getElementById('insertFuelInput');
const insertStatusSelect = document.getElementById('insertStatusSelect');
const crudUpdateForm = document.getElementById('crudUpdateForm');
const updateTargetSelect = document.getElementById('updateTargetSelect');
const updateFuelInput = document.getElementById('updateFuelInput');
const updateEmergencyCheckbox = document.getElementById('updateEmergencyCheckbox');
const crudDeleteForm = document.getElementById('crudDeleteForm');
const deleteTargetSelect = document.getElementById('deleteTargetSelect');
const heapArrayContainer = document.getElementById('heapArrayContainer');

// Report Modal DOM
const reportModal = document.getElementById('reportModal');
const reportBadge = document.getElementById('reportBadge');
const reportTitle = document.getElementById('reportTitle');
const reportTrophy = document.getElementById('reportTrophy');
const reportSubtitle = document.getElementById('reportSubtitle');
const reportScore = document.getElementById('reportScore');
const reportTime = document.getElementById('reportTime');
const reportCorrect = document.getElementById('reportCorrect');
const reportErrors = document.getElementById('reportErrors');
const reportLogCount = document.getElementById('reportLogCount');
const reportLogList = document.getElementById('reportLogList');
const modalPlayCampaignBtn = document.getElementById('modalPlayCampaignBtn');
const modalPlayEndlessBtn = document.getElementById('modalPlayEndlessBtn');
const modalCloseInspectBtn = document.getElementById('modalCloseInspectBtn');

// ============================================================================
// Game State
// ============================================================================
const sound = new SoundEngine();

const state = {
  mode: 'campaign', // 'campaign' | 'endless'
  lives: INITIAL_LIVES,
  score: 0,
  landedCount: 0,
  correctLandings: 0,
  wrongLandings: 0,
  fuelCrashes: 0,
  elapsedTimeSec: 0,
  paused: false,
  sandboxMode: false,
  speed: 1,
  hintEnabled: true,
  gameOver: false,
  selectedId: null,
  seqCounter: 0,
  usedFlightNumbers: new Set(),
  operationLog: [],
  heap: null,
  flightVisuals: new Map(), // id -> orbit & position state
  landingAnimations: [],
  crashAnimations: [],
  smokePuffs: [],
  clouds: [],
  fuelTickAccum: 0,
  spawnAccum: 0,
  radarAngle: 0,
  screenShake: 0,
  toastTimer: null,
  lastFlashIds: new Set(),
};

// ============================================================================
// Helpers
// ============================================================================
function getAirlineMeta(name) {
  return AIRLINES.find((a) => a.name === name) || AIRLINES[0];
}

function generateFlightId(airlineMeta) {
  let num;
  let candidate;
  let attempts = 0;
  do {
    num = 100 + Math.floor(Math.random() * 899);
    candidate = `${airlineMeta.prefix}-${num}`;
    attempts++;
  } while (state.usedFlightNumbers.has(candidate) && attempts < 50);
  state.usedFlightNumbers.add(candidate);
  return candidate;
}

function formatTime(totalSec) {
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatStatusLabel(plane) {
  if (plane.status === 'EMERGENCY') return 'Emergency';
  if (plane.status === 'LOW_FUEL') return `Low Fuel ${plane.fuel}%`;
  return `Fuel ${plane.fuel}%`;
}

function showToast(message, type = 'info', durationMs = 3400) {
  alertToast.textContent = message;
  alertToast.className = `alert-toast ${type}`;
  if (state.toastTimer) {
    clearTimeout(state.toastTimer);
  }
  state.toastTimer = setTimeout(() => {
    alertToast.classList.add('hidden');
  }, durationMs);
}

function createOrbitVisual(existingCount = 0) {
  // Spread planes nicely across upper sky zone
  const slot = existingCount % 6;
  const cxRatio = 0.24 + (slot % 3) * 0.25 + (Math.random() * 0.06 - 0.03);
  const cyRatio = 0.22 + Math.floor(slot / 3) * 0.18 + (Math.random() * 0.04 - 0.02);
  const rxRatio = 0.14 + Math.random() * 0.07;
  const ryRatio = 0.075 + Math.random() * 0.045;
  const dir = Math.random() < 0.5 ? 1 : -1;
  return {
    cxRatio,
    cyRatio,
    rxRatio,
    ryRatio,
    angle: Math.random() * Math.PI * 2,
    angularSpeed: dir * (0.34 + Math.random() * 0.22),
    x: 0,
    y: 0,
    heading: 0,
  };
}

function initClouds() {
  state.clouds = [];
  for (let i = 0; i < 7; i++) {
    state.clouds.push({
      xRatio: Math.random(),
      yRatio: 0.07 + Math.random() * 0.34,
      scale: 0.65 + Math.random() * 0.75,
      speed: 0.008 + Math.random() * 0.014,
    });
  }
}

// ============================================================================
// Heap Operations & Game Mechanics
// ============================================================================
function handleHeapLog(entry) {
  state.operationLog.unshift(entry);
  if (state.operationLog.length > 200) {
    state.operationLog.length = 200;
  }
}

function spawnPlane({ id = null, airline = null, fuel = null, status = null } = {}, { silent = false } = {}) {
  const airlineMeta = airline ? getAirlineMeta(airline) : AIRLINES[Math.floor(Math.random() * AIRLINES.length)];
  const flightId = id ? id.trim().toUpperCase() : generateFlightId(airlineMeta);

  if (state.heap.findById(flightId)) {
    return { error: `Flight ${flightId} is already airborne!` };
  }

  const resolvedFuel =
    typeof fuel === 'number'
      ? Math.max(1, Math.min(100, Math.round(fuel)))
      : 28 + Math.floor(Math.random() * 65);
  const isEmergency = status ? status === 'EMERGENCY' : Math.random() < 0.22;
  const resolvedStatus = resolvePlaneStatus(resolvedFuel, isEmergency ? 'EMERGENCY' : 'NORMAL');

  const plane = {
    id: flightId,
    airline: airlineMeta.name,
    color: airlineMeta.color,
    accent: airlineMeta.accent,
    fuel: resolvedFuel,
    status: resolvedStatus,
    priorityScore: computePriorityScore(resolvedFuel, resolvedStatus),
    _seq: ++state.seqCounter,
  };

  state.flightVisuals.set(flightId, createOrbitVisual(state.heap.size()));
  const inserted = state.heap.insert(plane, { silent });

  if (inserted.status === 'EMERGENCY' && !silent) {
    sound.playEmergencyAlarm();
    showToast(`🚨 MAYDAY! ${inserted.id} declared an EMERGENCY (Fuel ${inserted.fuel}%)!`, 'warning', 3200);
  }

  return { plane: inserted };
}

function selectPlane(flightId) {
  if (!flightId || !state.heap.findById(flightId)) {
    state.selectedId = null;
  } else {
    state.selectedId = flightId;
    sound.playSelect();
  }
  syncUI();
}

function attemptLanding() {
  if (state.gameOver || !state.selectedId) return;

  const chosen = state.heap.findById(state.selectedId);
  const minPlane = state.heap.peek();
  if (!chosen || !minPlane) return;

  const visual = state.flightVisuals.get(chosen.id);
  const startX = visual ? visual.x : canvas.clientWidth * 0.5;
  const startY = visual ? visual.y : canvas.clientHeight * 0.3;

  // Validate against Min-Heap root (allows exact priorityScore ties fairly)
  const isCorrect = chosen.id === minPlane.id || chosen.priorityScore === minPlane.priorityScore;

  if (isCorrect) {
    let landedPlane;
    if (chosen.id === minPlane.id) {
      landedPlane = state.heap.extractMin({
        logDetail: `EXTRACT-MIN: ${chosen.id} landed safely (${chosen.status}, Fuel ${chosen.fuel}%)`,
      });
    } else {
      // Exact priority tie: extract chosen while logging EXTRACT-MIN
      landedPlane = state.heap.delete(chosen.id, { silent: true });
      handleHeapLog({
        op: 'EXTRACT-MIN',
        flightId: chosen.id,
        detail: `EXTRACT-MIN: ${chosen.id} landed safely (tied min key ${chosen.priorityScore})`,
        heapSize: state.heap.size(),
        timestamp: new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      });
    }

    state.flightVisuals.delete(chosen.id);
    state.selectedId = null;

    const pts = landedPlane.status === 'EMERGENCY' ? 200 : 100;
    state.score += pts;
    state.landedCount += 1;
    state.correctLandings += 1;

    state.landingAnimations.push({
      plane: landedPlane,
      startX,
      startY,
      x: startX,
      y: startY,
      heading: visual ? visual.heading : 0,
      progress: 0,
      touchdownSmokeSpawned: false,
    });

    sound.playLandChime();
    showToast(`✅ Cleared to land! ${landedPlane.id} landed safely (+${pts} pts)`, 'success', 2600);

    // Check Campaign Victory
    if (state.mode === 'campaign' && state.landedCount >= CAMPAIGN_TARGET_LANDINGS) {
      endGame(true);
    }
  } else {
    // Wrong choice! Explain why minPlane had higher priority
    const msg = `💥 Crash! ${minPlane.id} (${formatStatusLabel(minPlane)}) had higher priority than ${chosen.id} (${formatStatusLabel(chosen)})!`;
    state.heap.delete(chosen.id, {
      logDetail: `INCIDENT: ${chosen.id} cleared out of order; ${minPlane.id} had higher priority`,
    });
    state.flightVisuals.delete(chosen.id);
    state.selectedId = null;

    triggerCrashAt(startX, startY, chosen.id);
    state.lives = Math.max(0, state.lives - 1);
    state.wrongLandings += 1;

    sound.playCrash();
    showToast(msg, 'error', 4400);

    if (state.lives <= 0) {
      endGame(false);
    }
  }

  syncUI();
}

function triggerCrashAt(x, y, label = 'CRASH!') {
  state.screenShake = 0.45;
  state.crashAnimations.push({
    x,
    y,
    label,
    progress: 0,
    particles: Array.from({ length: 18 }, () => ({
      angle: Math.random() * Math.PI * 2,
      speed: 40 + Math.random() * 120,
      size: 6 + Math.random() * 12,
      color: ['#ef233c', '#ff7b00', '#ffb703', '#334155'][Math.floor(Math.random() * 4)],
    })),
  });
}

function runFuelTick() {
  if (state.paused || state.sandboxMode || state.gameOver) return;

  const snapshot = state.heap.toArray();
  const crashedIds = [];

  for (const plane of snapshot) {
    const drain = 2 + Math.floor(Math.random() * 3); // 2% to 4%
    const nextFuel = Math.max(0, plane.fuel - drain);

    if (nextFuel <= 0) {
      crashedIds.push(plane.id);
    } else if (plane.status === 'NORMAL' && nextFuel <= 30) {
      state.heap.update(
        plane.id,
        { fuel: nextFuel, status: 'LOW_FUEL' },
        { logDetail: `${plane.id} dropped to ${nextFuel}% fuel → escalated to LOW_FUEL` }
      );
    } else {
      state.heap.update(plane.id, { fuel: nextFuel }, { silent: true });
    }
  }

  for (const crashId of crashedIds) {
    const visual = state.flightVisuals.get(crashId);
    const cx = visual ? visual.x : canvas.clientWidth * 0.5;
    const cy = visual ? visual.y : canvas.clientHeight * 0.3;

    state.heap.delete(crashId, {
      logDetail: `${crashId} ran out of fuel (0%) and crashed!`,
    });
    state.flightVisuals.delete(crashId);
    if (state.selectedId === crashId) {
      state.selectedId = null;
    }

    triggerCrashAt(cx, cy, `${crashId} 0% FUEL!`);
    state.lives = Math.max(0, state.lives - 1);
    state.fuelCrashes += 1;

    sound.playCrash();
    showToast(`💥 FUEL CRASH! ${crashId} hit 0% fuel while circling! (-1 ❤️)`, 'error', 4200);

    if (state.lives <= 0) {
      endGame(false);
      break;
    }
  }

  syncUI();
}

function endGame(victory) {
  state.gameOver = true;
  state.paused = true;
  openReportModal(victory);
}

function startNewGame(mode = state.mode) {
  state.mode = mode;
  state.lives = INITIAL_LIVES;
  state.score = 0;
  state.landedCount = 0;
  state.correctLandings = 0;
  state.wrongLandings = 0;
  state.fuelCrashes = 0;
  state.elapsedTimeSec = 0;
  state.paused = false;
  state.gameOver = false;
  state.selectedId = null;
  state.seqCounter = 0;
  state.usedFlightNumbers.clear();
  state.operationLog = [];
  state.flightVisuals.clear();
  state.landingAnimations = [];
  state.crashAnimations = [];
  state.smokePuffs = [];
  state.fuelTickAccum = 0;
  state.spawnAccum = 0;
  state.screenShake = 0;
  state.heap = new MinHeap(handleHeapLog);

  // Mode buttons
  modeCampaignBtn.classList.toggle('active', mode === 'campaign');
  modeEndlessBtn.classList.toggle('active', mode === 'endless');
  reportModal.classList.add('hidden');
  alertToast.classList.add('hidden');

  // Spawn 4 initial planes with distinct priorities
  const starterFuels = [26, 46, 68, 86];
  for (let i = 0; i < INITIAL_PLANES; i++) {
    const forceEmergency = i === 0 && Math.random() < 0.45;
    spawnPlane(
      {
        fuel: starterFuels[i] + Math.floor(Math.random() * 6 - 3),
        status: forceEmergency ? 'EMERGENCY' : 'NORMAL',
      },
      { silent: false }
    );
  }

  syncUI();
}

// ============================================================================
// UI Synchronization (Sidebar Queue, HUD, CRUD Panel)
// ============================================================================
function syncUI() {
  // Hearts
  const fullHearts = '❤️'.repeat(state.lives);
  const emptyHearts = '🖤'.repeat(Math.max(0, INITIAL_LIVES - state.lives));
  heartsDisplay.textContent = fullHearts + emptyHearts;
  heartsDisplay.setAttribute('aria-label', `${state.lives} of ${INITIAL_LIVES} lives remaining`);

  // Score, Round, Time
  scoreDisplay.textContent = state.score.toLocaleString();
  roundLabel.textContent = state.mode === 'campaign' ? 'CAMPAIGN' : 'LANDED';
  roundDisplay.textContent =
    state.mode === 'campaign' ? `${state.landedCount} / ${CAMPAIGN_TARGET_LANDINGS}` : `${state.landedCount}`;
  timeDisplay.textContent = formatTime(state.elapsedTimeSec);

  // Selected Plane & Land Button
  const selectedPlane = state.selectedId ? state.heap.findById(state.selectedId) : null;
  if (selectedPlane) {
    selectedPlaneLabel.textContent = `${selectedPlane.id} • ${selectedPlane.status} (${selectedPlane.fuel}%)`;
    landBtn.disabled = state.gameOver;
  } else {
    selectedPlaneLabel.textContent = 'None — click a plane';
    landBtn.disabled = true;
  }

  // Controls
  pauseBtn.textContent = state.paused ? '▶ Resume' : '⏸ Pause';
  pauseBtn.classList.toggle('active', state.paused);
  pauseOverlay.classList.toggle('hidden', !state.paused || state.gameOver);
  speedBtn.textContent = `⚡ ${state.speed}x`;
  hintBtn.textContent = `💡 Hint: ${state.hintEnabled ? 'ON' : 'OFF'}`;
  hintBtn.classList.toggle('active', state.hintEnabled);
  muteBtn.textContent = sound.muted ? '🔇 Muted' : '🔊 Sound';
  muteBtn.classList.toggle('active', sound.muted);

  // Live Priority Queue (strictly ordered via Min-Heap extractMin, zero .sort())
  const ordered = state.heap.getOrderedPlanes();
  airborneCountBadge.textContent = `${ordered.length} airborne`;

  if (ordered.length === 0) {
    queueList.innerHTML = `<div class="queue-empty">Airspace is clear. Waiting for incoming flights or insert one via the CRUD panel below.</div>`;
  } else {
    queueList.innerHTML = ordered
      .map((plane, idx) => {
        const isRoot = idx === 0;
        const isSelected = plane.id === state.selectedId;
        const fuelColor =
          plane.status === 'EMERGENCY' || plane.fuel <= 30
            ? '#ef233c'
            : plane.fuel <= 50
            ? '#f77f00'
            : '#20a75b';
        const statusText =
          plane.status === 'EMERGENCY'
            ? '🚨 EMERGENCY'
            : plane.status === 'LOW_FUEL'
            ? '🟠 LOW FUEL'
            : '🟢 NORMAL';

        return `
          <div class="queue-card status-${plane.status} ${isSelected ? 'selected' : ''} ${
          isRoot && state.hintEnabled ? 'hint-root' : ''
        }" data-flight-id="${plane.id}" role="listitem" tabindex="0">
            <div class="queue-card-left">
              <span class="rank-pill">${idx + 1}</span>
              <div class="queue-card-info">
                <div class="queue-title-row">
                  <span class="airline-dot" style="background:${plane.color}"></span>
                  <span class="queue-flight-id">${plane.id}</span>
                  ${isRoot && state.hintEnabled ? '<span class="root-badge">NEXT EXTRACT-MIN</span>' : ''}
                </div>
                <div class="queue-meta">${plane.airline} • ${statusText}</div>
              </div>
            </div>
            <div class="queue-card-right">
              <div class="fuel-badge">${plane.fuel}%</div>
              <span class="key-badge">Key: ${plane.priorityScore}</span>
              <div class="mini-fuel-bar">
                <div class="mini-fuel-fill" style="width:${plane.fuel}%; background:${fuelColor}"></div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  syncCrudPanel();
}

function syncCrudPanel() {
  const heapArr = state.heap.toArray();
  const isValid = state.heap.isValidHeap();

  heapInvariantBadge.textContent = isValid ? '✔ Min-Heap Valid' : '✖ Heap Violation';
  heapInvariantBadge.className = `invariant-badge ${isValid ? 'valid' : 'invalid'}`;

  // Preserve dropdown selections when re-rendering
  const prevUpdateTarget = updateTargetSelect.value;
  const prevDeleteTarget = deleteTargetSelect.value;

  const optionsHtml =
    heapArr.length === 0
      ? '<option value="">No airborne planes</option>'
      : heapArr
          .map(
            (p) =>
              `<option value="${p.id}">${p.id} (${p.status}, Fuel ${p.fuel}%, Key ${p.priorityScore})</option>`
          )
          .join('');

  if (document.activeElement !== updateTargetSelect) {
    updateTargetSelect.innerHTML = optionsHtml;
    if (prevUpdateTarget && state.heap.findById(prevUpdateTarget)) {
      updateTargetSelect.value = prevUpdateTarget;
    }
  }
  if (document.activeElement !== deleteTargetSelect) {
    deleteTargetSelect.innerHTML = optionsHtml;
    if (prevDeleteTarget && state.heap.findById(prevDeleteTarget)) {
      deleteTargetSelect.value = prevDeleteTarget;
    }
  }

  // Render raw binary heap array [0..n-1]
  if (heapArr.length === 0) {
    heapArrayContainer.innerHTML = '<span style="color:#9ebce2;font-size:0.78rem;">Heap array is empty: []</span>';
  } else {
    heapArrayContainer.innerHTML = heapArr
      .map((p, idx) => {
        const cls =
          p.status === 'EMERGENCY' ? 'emergency-node' : p.status === 'LOW_FUEL' ? 'low-node' : '';
        const flashCls = state.lastFlashIds.has(p.id) ? 'flash' : '';
        const parentIdx = idx === 0 ? 'ROOT' : `P:${Math.floor((idx - 1) / 2)}`;
        return `
          <div class="heap-node-chip ${idx === 0 ? 'root-node' : ''} ${cls} ${flashCls}">
            <div class="heap-node-top">
              <span class="heap-idx">[${idx}]</span>
              <span>${p.id}</span>
            </div>
            <div class="heap-node-sub">
              Key: <strong>${p.priorityScore}</strong> • ${p.fuel}%<br/>
              ${p.status} • ${parentIdx}
            </div>
          </div>
        `;
      })
      .join('');
  }
}

function flashNode(flightId) {
  state.lastFlashIds.add(flightId);
  setTimeout(() => {
    state.lastFlashIds.delete(flightId);
  }, 750);
}

function openReportModal(victory) {
  reportBadge.textContent = victory ? 'MISSION ACCOMPLISHED' : 'AIRSPACE INCIDENT';
  reportBadge.className = `report-badge ${victory ? 'victory' : 'gameover'}`;
  reportTitle.textContent = victory ? 'ATC Shift Completed!' : 'Game Over — Final ATC Report';
  reportTrophy.textContent = victory ? '🏆' : '🚨';
  reportSubtitle.textContent = victory
    ? `Outstanding air traffic control! You safely landed all ${CAMPAIGN_TARGET_LANDINGS} priority flights.`
    : `All 3 lives were lost during this shift. Review your Min-Heap decisions below.`;

  reportScore.textContent = state.score.toLocaleString();
  reportTime.textContent = formatTime(state.elapsedTimeSec);
  reportCorrect.textContent = `${state.correctLandings}`;
  const totalErrors = state.wrongLandings + state.fuelCrashes;
  reportErrors.textContent = `${totalErrors} (${state.wrongLandings} wrong / ${state.fuelCrashes} fuel)`;

  reportLogCount.textContent = `${state.operationLog.length} operations`;
  if (state.operationLog.length === 0) {
    reportLogList.innerHTML = '<div class="log-item">No heap operations recorded.</div>';
  } else {
    reportLogList.innerHTML = state.operationLog
      .map(
        (item) => `
          <div class="log-item">
            <span class="log-op ${item.op}">${item.op}</span>
            <span>${item.detail}</span>
            <span class="log-time">${item.timestamp}</span>
          </div>
        `
      )
      .join('');
  }

  reportModal.classList.remove('hidden');
}

// ============================================================================
// Canvas Sizing & Cartoon Airport Rendering
// ============================================================================
function resizeCanvas() {
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawRoundedRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawCloud(cx, cy, scale) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.arc(22, -6, 26, 0, Math.PI * 2);
  ctx.arc(48, 0, 20, 0, Math.PI * 2);
  ctx.arc(24, 8, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawControlTower(w, h, groundY, timeSec) {
  const towerX = Math.max(32, w * 0.055);
  const towerBaseY = groundY + 12;

  ctx.save();
  // Base hangar / building
  ctx.fillStyle = '#e2e8f0';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2.5;
  drawRoundedRect(towerX - 24, towerBaseY - 36, 76, 38, 6);
  ctx.fill();
  ctx.stroke();

  // Tower shaft
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(towerX - 4, towerBaseY - 36);
  ctx.lineTo(towerX + 2, towerBaseY - 118);
  ctx.lineTo(towerX + 26, towerBaseY - 118);
  ctx.lineTo(towerX + 32, towerBaseY - 36);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Red & white stripe accent
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(towerX, towerBaseY - 76, 28, 10);

  // Observation cab
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(towerX - 16, towerBaseY - 118);
  ctx.lineTo(towerX - 22, towerBaseY - 142);
  ctx.lineTo(towerX + 50, towerBaseY - 142);
  ctx.lineTo(towerX + 44, towerBaseY - 118);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cab window mullions
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(towerX + 2, towerBaseY - 142);
  ctx.lineTo(towerX + 4, towerBaseY - 118);
  ctx.moveTo(towerX + 24, towerBaseY - 142);
  ctx.lineTo(towerX + 22, towerBaseY - 118);
  ctx.stroke();

  // Roof cap
  ctx.fillStyle = '#334155';
  drawRoundedRect(towerX - 25, towerBaseY - 150, 78, 9, 4);
  ctx.fill();

  // Antenna + blinking beacon
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(towerX + 14, towerBaseY - 150);
  ctx.lineTo(towerX + 14, towerBaseY - 172);
  ctx.stroke();

  const beaconOn = Math.sin(timeSec * 5) > 0;
  ctx.fillStyle = beaconOn ? '#ff2a43' : '#991b1b';
  ctx.beginPath();
  ctx.arc(towerX + 14, towerBaseY - 174, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Rotating radar dish
  const dishX = towerX + 34;
  const dishY = towerBaseY - 158;
  const dishScaleX = Math.cos(timeSec * 2.5);
  ctx.save();
  ctx.translate(dishX, dishY);
  ctx.scale(Math.max(0.25, Math.abs(dishScaleX)), 1);
  ctx.fillStyle = '#cbd5e1';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 10, -Math.PI * 0.65, Math.PI * 0.65);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawSceneryAndRunway(w, h, timeSec) {
  const groundY = h * 0.72;
  const runwayTop = h * 0.785;
  const runwayH = Math.max(54, h * 0.135);
  const runwayLeft = w * 0.14;
  const runwayRight = w * 0.94;
  const runwayW = runwayRight - runwayLeft;

  // Sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
  skyGrad.addColorStop(0, '#5ab6f5');
  skyGrad.addColorStop(0.65, '#9ad8fc');
  skyGrad.addColorStop(1, '#d3f0ff');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, groundY + 4);

  // Sun
  const sunX = w - 72;
  const sunY = 58;
  ctx.save();
  ctx.fillStyle = 'rgba(255, 221, 87, 0.3)';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 42 + Math.sin(timeSec * 2) * 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd43b';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 27, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Clouds
  for (const c of state.clouds) {
    drawCloud(c.xRatio * w, c.yRatio * groundY, c.scale);
  }

  // Subtle radar holding pattern rings in sky
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.setLineDash([7, 9]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(w * 0.52, groundY * 0.48, w * 0.33, groundY * 0.34, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(w * 0.52, groundY * 0.48, w * 0.2, groundY * 0.21, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Rolling distant green hills
  ctx.fillStyle = '#6ad174';
  ctx.beginPath();
  ctx.moveTo(0, groundY + 10);
  ctx.quadraticCurveTo(w * 0.25, groundY - 22, w * 0.52, groundY + 6);
  ctx.quadraticCurveTo(w * 0.78, groundY - 18, w, groundY + 8);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Main grass border around runway
  const grassGrad = ctx.createLinearGradient(0, groundY, 0, h);
  grassGrad.addColorStop(0, '#4bc257');
  grassGrad.addColorStop(1, '#349b40');
  ctx.fillStyle = grassGrad;
  ctx.fillRect(0, groundY, w, h - groundY);

  // Grass top trim line
  ctx.fillStyle = '#2d8a38';
  ctx.fillRect(0, groundY, w, 4);

  // Cartoon shrubs/trees along horizon
  const treePositions = [0.22, 0.37, 0.55, 0.73, 0.89];
  for (const tp of treePositions) {
    const tx = w * tp;
    const ty = groundY + 4;
    ctx.fillStyle = '#257931';
    ctx.beginPath();
    ctx.arc(tx, ty - 6, 13, 0, Math.PI * 2);
    ctx.arc(tx - 11, ty - 2, 9, 0, Math.PI * 2);
    ctx.arc(tx + 11, ty - 2, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Control Tower on the left
  drawControlTower(w, h, groundY, timeSec);

  // Paved Runway Apron / Shoulder
  ctx.fillStyle = '#475569';
  drawRoundedRect(runwayLeft - 8, runwayTop - 6, runwayW + 16, runwayH + 12, 10);
  ctx.fill();

  // Asphalt Runway Surface
  ctx.fillStyle = '#2b3648';
  drawRoundedRect(runwayLeft, runwayTop, runwayW, runwayH, 7);
  ctx.fill();

  // White edge lines
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(runwayLeft + 8, runwayTop + 4, runwayW - 16, 3);
  ctx.fillRect(runwayLeft + 8, runwayTop + runwayH - 7, runwayW - 16, 3);

  // Piano-key threshold markings (left & right)
  for (let i = 0; i < 4; i++) {
    const ky = runwayTop + 11 + i * ((runwayH - 22) / 4);
    ctx.fillRect(runwayLeft + 14, ky, 22, 5);
    ctx.fillRect(runwayRight - 36, ky, 22, 5);
  }

  // Runway Numbers
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '900 13px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('09', runwayLeft + 52, runwayTop + runwayH / 2);
  ctx.fillText('27', runwayRight - 52, runwayTop + runwayH / 2);
  ctx.restore();

  // Dashed Centerline
  ctx.save();
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 3.5;
  ctx.setLineDash([20, 16]);
  ctx.beginPath();
  ctx.moveTo(runwayLeft + 74, runwayTop + runwayH / 2);
  ctx.lineTo(runwayRight - 74, runwayTop + runwayH / 2);
  ctx.stroke();
  ctx.restore();

  // Runway Edge Lights
  const lightCount = 12;
  for (let i = 0; i <= lightCount; i++) {
    const lx = runwayLeft + 12 + (i / lightCount) * (runwayW - 24);
    ctx.fillStyle = i < 2 ? '#4ade80' : i > lightCount - 2 ? '#f87171' : '#fde047';
    ctx.beginPath();
    ctx.arc(lx, runwayTop - 2, 2.7, 0, Math.PI * 2);
    ctx.arc(lx, runwayTop + runwayH + 2, 2.7, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    groundY,
    runwayTop,
    runwayH,
    runwayLeft,
    runwayRight,
    runwayCenterY: runwayTop + runwayH / 2,
  };
}

function drawCartoonPlaneSprite(x, y, angle, color, accent, scale = 1, isEmergency = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Soft shadow underneath
  ctx.save();
  ctx.translate(4, 10);
  ctx.rotate(angle);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.rotate(angle);

  // Main swept wings
  ctx.fillStyle = color;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(4, 0);
  ctx.lineTo(-8, -22);
  ctx.lineTo(-14, -22);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-14, 22);
  ctx.lineTo(-8, 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Horizontal tail stabilizers
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(-22, -10);
  ctx.lineTo(-25, -10);
  ctx.lineTo(-20, 0);
  ctx.lineTo(-25, 10);
  ctx.lineTo(-22, 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Fuselage
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Airline livery stripe & nose accent
  ctx.fillStyle = accent;
  ctx.fillRect(-14, -2.2, 22, 4.4);

  // Cockpit windshield
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.ellipse(12, 0, 5.5, 3.6, 0, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.fill();

  // Tail fin dot / emergency glow
  ctx.fillStyle = isEmergency ? '#ef233c' : color;
  ctx.beginPath();
  ctx.arc(-18, 0, 3.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawPlaneHUD(plane, x, y, timeSec, isSelected, isRootHint) {
  // Selection / DSA Hint Ring
  if (isSelected) {
    ctx.save();
    ctx.strokeStyle = '#1d7afc';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(x, y, 30, timeSec * 1.6, timeSec * 1.6 + Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (isRootHint) {
    ctx.save();
    const pulse = 31 + Math.sin(timeSec * 6) * 3;
    ctx.strokeStyle = 'rgba(255, 183, 3, 0.92)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(x, y, pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Flashing Red EMERGENCY! Badge above plane
  if (plane.status === 'EMERGENCY') {
    const flashOn = Math.sin(timeSec * 10) > -0.25;
    ctx.save();
    ctx.fillStyle = flashOn ? '#ef233c' : '#991b1b';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    drawRoundedRect(x - 48, y - 44, 96, 19, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🚨 EMERGENCY!', x, y - 34.5);
    ctx.restore();
  }

  // Flight Label & Dynamic Fuel Bar below plane
  const pillW = 78;
  const pillH = 26;
  const px = x - pillW / 2;
  const py = y + 23;

  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.strokeStyle =
    plane.status === 'EMERGENCY'
      ? '#ef233c'
      : plane.status === 'LOW_FUEL'
      ? '#f77f00'
      : '#264873';
  ctx.lineWidth = 1.8;
  drawRoundedRect(px, py, pillW, pillH, 7);
  ctx.fill();
  ctx.stroke();

  // Flight ID & Fuel % text
  ctx.fillStyle = '#152238';
  ctx.font = '800 10.5px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(plane.id, px + 6, py + 3);

  ctx.textAlign = 'right';
  ctx.fillStyle =
    plane.fuel <= 30 || plane.status === 'EMERGENCY'
      ? '#c8102e'
      : plane.fuel <= 50
      ? '#c05600'
      : '#13733e';
  ctx.fillText(`${plane.fuel}%`, px + pillW - 6, py + 3);

  // Fuel progress bar track
  const barX = px + 6;
  const barY = py + 17;
  const barW = pillW - 12;
  ctx.fillStyle = '#dbe7f5';
  drawRoundedRect(barX, barY, barW, 5, 2.5);
  ctx.fill();

  const fillColor =
    plane.status === 'EMERGENCY' || plane.fuel <= 30
      ? '#ef233c'
      : plane.fuel <= 50
      ? '#f77f00'
      : '#20a75b';
  ctx.fillStyle = fillColor;
  drawRoundedRect(barX, barY, Math.max(3, (barW * plane.fuel) / 100), 5, 2.5);
  ctx.fill();
  ctx.restore();
}

function drawAnimationsAndFX(runwayMeta, timeSec) {
  // Smoke puffs (exhaust & touchdown)
  for (const puff of state.smokePuffs) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - puff.life);
    ctx.fillStyle = puff.color;
    ctx.beginPath();
    ctx.arc(puff.x, puff.y, puff.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Landing animations
  for (const anim of state.landingAnimations) {
    const scale = anim.progress < 0.45 ? 1 - 0.15 * (anim.progress / 0.45) : 0.85;
    drawCartoonPlaneSprite(
      anim.x,
      anim.y,
      anim.heading,
      anim.plane.color,
      anim.plane.accent,
      scale,
      anim.plane.status === 'EMERGENCY'
    );
  }

  // Crash explosion animations
  for (const crash of state.crashAnimations) {
    ctx.save();
    const alpha = Math.max(0, 1 - crash.progress);
    ctx.globalAlpha = alpha;

    // Expanding shockwave ring
    ctx.strokeStyle = '#ff7b00';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(crash.x, crash.y, 14 + crash.progress * 68, 0, Math.PI * 2);
    ctx.stroke();

    // Explosion particles
    for (const p of crash.particles) {
      const dist = crash.progress * p.speed;
      const px = crash.x + Math.cos(p.angle) * dist;
      const py = crash.y + Math.sin(p.angle) * dist;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, p.size * (1 - crash.progress * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }

    // Floating crash banner
    ctx.fillStyle = '#991b1b';
    drawRoundedRect(crash.x - 56, crash.y - 36 - crash.progress * 26, 112, 22, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`💥 ${crash.label}`, crash.x, crash.y - 25 - crash.progress * 26);
    ctx.restore();
  }
}

// ============================================================================
// Main Simulation & Render Loop
// ============================================================================
let lastTimestamp = performance.now();

function updateSimulation(dt) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const groundY = h * 0.72;
  const runwayLeft = w * 0.14;
  const runwayRight = w * 0.94;
  const runwayTop = h * 0.785;
  const runwayH = Math.max(54, h * 0.135);
  const runwayCenterY = runwayTop + runwayH / 2;

  const activeDt = state.paused || state.gameOver ? 0 : dt * state.speed;
  state.radarAngle += dt * 1.4;

  if (state.screenShake > 0) {
    state.screenShake = Math.max(0, state.screenShake - dt);
  }

  // Drift clouds gently even when paused? Only when running for clear pause cue
  if (activeDt > 0) {
    for (const c of state.clouds) {
      c.xRatio += c.speed * activeDt;
      if (c.xRatio > 1.12) {
        c.xRatio = -0.12;
      }
    }

    if (!state.sandboxMode) {
      state.elapsedTimeSec += dt; // wall-clock survival timer
      state.fuelTickAccum += activeDt;
      state.spawnAccum += activeDt;

      if (state.fuelTickAccum >= FUEL_TICK_INTERVAL_SEC) {
        state.fuelTickAccum -= FUEL_TICK_INTERVAL_SEC;
        runFuelTick();
      }

      if (state.spawnAccum >= SPAWN_INTERVAL_SEC) {
        state.spawnAccum -= SPAWN_INTERVAL_SEC;
        if (state.heap.size() < MAX_AIRBORNE) {
          spawnPlane();
          syncUI();
        }
      }
    }
  }

  // Update airborne plane orbit positions
  const airbornePlanes = state.heap.toArray();
  for (const plane of airbornePlanes) {
    const v = state.flightVisuals.get(plane.id);
    if (!v) continue;

    if (activeDt > 0) {
      v.angle += v.angularSpeed * activeDt;
    }

    const cx = w * v.cxRatio;
    const cy = groundY * v.cyRatio;
    const rx = Math.max(58, w * v.rxRatio);
    const ry = Math.max(30, groundY * v.ryRatio);

    v.x = Math.max(54, Math.min(w - 54, cx + Math.cos(v.angle) * rx));
    v.y = Math.max(50, Math.min(groundY - 56, cy + Math.sin(v.angle) * ry));

    const vx = -Math.sin(v.angle) * rx * v.angularSpeed;
    const vy = Math.cos(v.angle) * ry * v.angularSpeed;
    v.heading = Math.atan2(vy, vx);
  }

  // Update landing animations (run even slightly if finishing)
  const animDt = state.paused && !state.gameOver ? 0 : dt * Math.max(1, state.speed * 0.85);
  for (let i = state.landingAnimations.length - 1; i >= 0; i--) {
    const anim = state.landingAnimations[i];
    anim.progress += animDt * 0.42;

    const touchdownX = runwayLeft + (runwayRight - runwayLeft) * 0.22;
    const exitX = runwayRight + 38;

    if (anim.progress < 0.45) {
      const t = anim.progress / 0.45;
      const ease = 1 - Math.pow(1 - t, 2);
      const ctrlX = (anim.startX + touchdownX) * 0.5 - 40;
      const ctrlY = Math.max(anim.startY, runwayCenterY - 90);
      const inv = 1 - ease;
      const nextX = inv * inv * anim.startX + 2 * inv * ease * ctrlX + ease * ease * touchdownX;
      const nextY = inv * inv * anim.startY + 2 * inv * ease * ctrlY + ease * ease * runwayCenterY;
      anim.heading = Math.atan2(nextY - anim.y, nextX - anim.x);
      anim.x = nextX;
      anim.y = nextY;
    } else {
      if (!anim.touchdownSmokeSpawned) {
        anim.touchdownSmokeSpawned = true;
        for (let s = 0; s < 6; s++) {
          state.smokePuffs.push({
            x: touchdownX + (Math.random() * 12 - 6),
            y: runwayCenterY + 6,
            vx: -25 - Math.random() * 25,
            vy: -10 - Math.random() * 18,
            radius: 4 + Math.random() * 5,
            life: 0,
            color: '#e2e8f0',
          });
        }
      }
      const t = (anim.progress - 0.45) / 0.55;
      const ease = t * (2 - t * 0.25);
      anim.x = touchdownX + (exitX - touchdownX) * Math.min(1, ease);
      anim.y = runwayCenterY;
      anim.heading = 0;
    }

    if (anim.progress >= 1) {
      state.landingAnimations.splice(i, 1);
    }
  }

  // Update crash animations
  for (let i = state.crashAnimations.length - 1; i >= 0; i--) {
    const c = state.crashAnimations[i];
    c.progress += dt * 0.85;
    if (c.progress >= 1) {
      state.crashAnimations.splice(i, 1);
    }
  }

  // Update smoke puffs
  for (let i = state.smokePuffs.length - 1; i >= 0; i--) {
    const p = state.smokePuffs[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.radius += dt * 8;
    p.life += dt * 1.4;
    if (p.life >= 1) {
      state.smokePuffs.splice(i, 1);
    }
  }

  // Update timer display smoothly
  timeDisplay.textContent = formatTime(state.elapsedTimeSec);
}

function renderScene(nowMs) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const timeSec = nowMs / 1000;

  ctx.save();
  if (state.screenShake > 0) {
    const mag = state.screenShake * 14;
    ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
  }

  const runwayMeta = drawSceneryAndRunway(w, h, timeSec);
  drawAnimationsAndFX(runwayMeta, timeSec);

  const minPlane = state.heap.peek();
  const planes = state.heap.toArray();

  // Draw planes first, then HUD labels on top for crisp readability
  for (const plane of planes) {
    const v = state.flightVisuals.get(plane.id);
    if (!v) continue;
    drawCartoonPlaneSprite(
      v.x,
      v.y,
      v.heading,
      plane.color,
      plane.accent,
      1,
      plane.status === 'EMERGENCY'
    );
  }

  for (const plane of planes) {
    const v = state.flightVisuals.get(plane.id);
    if (!v) continue;
    const isSelected = plane.id === state.selectedId;
    const isRootHint = state.hintEnabled && minPlane && minPlane.id === plane.id;
    drawPlaneHUD(plane, v.x, v.y, timeSec, isSelected, isRootHint);
  }

  ctx.restore();
}

function gameLoop(nowMs) {
  const dt = Math.min(0.05, (nowMs - lastTimestamp) / 1000);
  lastTimestamp = nowMs;

  updateSimulation(dt);
  renderScene(nowMs);
  requestAnimationFrame(gameLoop);
}

// ============================================================================
// Event Listeners
// ============================================================================
window.addEventListener('resize', resizeCanvas);

canvas.addEventListener('click', (e) => {
  const rect = canvas.getBoundingClientRect();
  const clickX = e.clientX - rect.left;
  const clickY = e.clientY - rect.top;

  let closestId = null;
  let closestDist = 38;

  for (const plane of state.heap.toArray()) {
    const v = state.flightVisuals.get(plane.id);
    if (!v) continue;
    const dx = clickX - v.x;
    const dy = clickY - v.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= closestDist) {
      closestDist = dist;
      closestId = plane.id;
    }
  }

  selectPlane(closestId);
});

queueList.addEventListener('click', (e) => {
  const card = e.target.closest('.queue-card');
  if (!card) return;
  selectPlane(card.dataset.flightId);
});

queueList.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    const card = e.target.closest('.queue-card');
    if (!card) return;
    e.preventDefault();
    selectPlane(card.dataset.flightId);
  }
});

landBtn.addEventListener('click', attemptLanding);

pauseBtn.addEventListener('click', () => {
  if (state.gameOver) return;
  state.paused = !state.paused;
  syncUI();
});

speedBtn.addEventListener('click', () => {
  const speeds = [1, 1.5, 2];
  const nextIdx = (speeds.indexOf(state.speed) + 1) % speeds.length;
  state.speed = speeds[nextIdx];
  syncUI();
});

hintBtn.addEventListener('click', () => {
  state.hintEnabled = !state.hintEnabled;
  syncUI();
});

muteBtn.addEventListener('click', () => {
  sound.muted = !sound.muted;
  syncUI();
});

restartBtn.addEventListener('click', () => startNewGame(state.mode));
modeCampaignBtn.addEventListener('click', () => startNewGame('campaign'));
modeEndlessBtn.addEventListener('click', () => startNewGame('endless'));

modalPlayCampaignBtn.addEventListener('click', () => startNewGame('campaign'));
modalPlayEndlessBtn.addEventListener('click', () => startNewGame('endless'));
modalCloseInspectBtn.addEventListener('click', () => {
  reportModal.classList.add('hidden');
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea')) return;
  if (e.key === ' ' || e.key === 'Enter') {
    if (state.selectedId && !state.gameOver) {
      e.preventDefault();
      attemptLanding();
    }
  } else if (e.key.toLowerCase() === 'p') {
    if (!state.gameOver) {
      state.paused = !state.paused;
      syncUI();
    }
  }
});

// Collapsible CRUD Drawer
crudToggleBtn.addEventListener('click', () => {
  const isHidden = crudBody.classList.toggle('hidden');
  crudToggleBtn.setAttribute('aria-expanded', String(!isHidden));
  crudChevron.textContent = isHidden ? '▲ Open' : '▼ Close';
  if (!isHidden) {
    const p = state.heap.findById(updateTargetSelect.value);
    if (p) {
      updateFuelInput.value = p.fuel;
      updateEmergencyCheckbox.checked = p.status === 'EMERGENCY';
    }
  }
  requestAnimationFrame(resizeCanvas);
});

sandboxModeCheckbox.addEventListener('change', (e) => {
  state.sandboxMode = e.target.checked;
  showToast(
    state.sandboxMode
      ? '🧪 Sandbox Freeze enabled — fuel drain & auto-spawn paused for Heap CRUD testing.'
      : '▶ Live airspace simulation resumed.',
    'info',
    2600
  );
});

// CRUD: INSERT
crudInsertForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const rawId = insertIdInput.value.trim().toUpperCase();
  const airline = insertAirlineSelect.value;
  const fuel = Number(insertFuelInput.value);
  const status = insertStatusSelect.value;

  if (!rawId) return;
  const result = spawnPlane({ id: rawId, airline, fuel, status });
  if (result.error) {
    showToast(result.error, 'warning', 2500);
    return;
  }

  sound.playHeapOp();
  flashNode(result.plane.id);
  insertIdInput.value = '';
  showToast(`➕ INSERT: ${result.plane.id} added to Min-Heap (Key ${result.plane.priorityScore})`, 'info', 2500);
  syncUI();
});

// CRUD: UPDATE
updateTargetSelect.addEventListener('change', () => {
  const p = state.heap.findById(updateTargetSelect.value);
  if (p) {
    updateFuelInput.value = p.fuel;
    updateEmergencyCheckbox.checked = p.status === 'EMERGENCY';
  }
});

crudUpdateForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const targetId = updateTargetSelect.value;
  if (!targetId) return;

  const newFuel = Number(updateFuelInput.value);
  const isEmergency = updateEmergencyCheckbox.checked;
  const nextStatus = resolvePlaneStatus(newFuel, isEmergency ? 'EMERGENCY' : 'NORMAL');

  const res = state.heap.update(targetId, { fuel: newFuel, status: nextStatus });
  if (!res) return;

  sound.playHeapOp();
  flashNode(targetId);
  showToast(
    `↻ UPDATE: ${targetId} → ${res.plane.status} (${res.plane.fuel}%, idx ${res.oldIndex}→${res.newIndex})`,
    'info',
    2800
  );
  syncUI();
});

// CRUD: DELETE / DIVERT
crudDeleteForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const targetId = deleteTargetSelect.value;
  if (!targetId) return;

  const removed = state.heap.delete(targetId);
  if (!removed) return;

  state.flightVisuals.delete(targetId);
  if (state.selectedId === targetId) {
    state.selectedId = null;
  }

  sound.playHeapOp();
  showToast(`✕ DELETE: ${targetId} diverted out of airspace & heap restored`, 'warning', 2600);
  syncUI();
});

// ============================================================================
// Bootstrap
// ============================================================================
initClouds();
resizeCanvas();
startNewGame('campaign');
requestAnimationFrame(gameLoop);
