const RING_CIRCUMFERENCE = 2 * Math.PI * 68;
const COMPACT_CIRCUMFERENCE = 2 * Math.PI * 27;

const PLAY_SVG = `<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`;
const PAUSE_SVG = `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`;

const state = {
  settings: {
    settingsVersion: 2,
    focusMinutes: 25,
    minFocusMinutes: 15,
    breakMinutes: 10,
    alwaysOnTop: true,
    compactMode: false,
    soundEnabled: true,
    soundProfile: 'marimba',
    soundVolume: 0.55,
    notifyAtMinWindow: true,
  },

  mode: 'focus', // 'focus' | 'break'
  status: 'idle', // 'idle' | 'running' | 'paused'
  totalSeconds: 25 * 60,
  remainingSeconds: 25 * 60,
  elapsedFocusSeconds: 0,
  minWindowNotified: false,
  wasCompactBeforeSettings: false,
};

let tickInterval = null;
let lastTickMs = null;

const el = {
  statusText: document.getElementById('statusText'),
  pinBtn: document.getElementById('pinBtn'),
  compactBtn: document.getElementById('compactBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  hideBtn: document.getElementById('hideBtn'),

  dialTicks: document.getElementById('dialTicks'),
  ringProgress: document.getElementById('ringProgress'),
  ringMinArc: document.getElementById('ringMinArc'),
  timeDisplay: document.getElementById('timeDisplay'),
  dialSub: document.getElementById('dialSub'),

  durationControl: document.querySelector('.duration-control'),
  decMinBtn: document.getElementById('decMinBtn'),
  incMinBtn: document.getElementById('incMinBtn'),
  focusMinutesInput: document.getElementById('focusMinutesInput'),

  autoBreakMeta: document.getElementById('autoBreakMeta'),
  windowGateFill: document.getElementById('windowGateFill'),
  windowGateText: document.getElementById('windowGateText'),

  resetBtn: document.getElementById('resetBtn'),
  playPauseBtn: document.getElementById('playPauseBtn'),
  playPauseIcon: document.getElementById('playPauseIcon'),
  playPauseText: document.getElementById('playPauseText'),
  breakBtn: document.getElementById('breakBtn'),
  breakBtnText: document.getElementById('breakBtnText'),

  compactRingProgress: document.getElementById('compactRingProgress'),
  compactTimeDisplay: document.getElementById('compactTimeDisplay'),
  compactModeLabel: document.getElementById('compactModeLabel'),
  compactGateText: document.getElementById('compactGateText'),
  compactPlayBtn: document.getElementById('compactPlayBtn'),
  compactBreakBtn: document.getElementById('compactBreakBtn'),

  settingsPanel: document.getElementById('settingsPanel'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  minFocusRange: document.getElementById('minFocusRange'),
  minFocusValue: document.getElementById('minFocusValue'),
  breakRange: document.getElementById('breakRange'),
  breakValue: document.getElementById('breakValue'),
  soundEnabledCheck: document.getElementById('soundEnabledCheck'),
  soundProfileBtns: Array.from(document.querySelectorAll('.tone-pill')),
  volumeRange: document.getElementById('volumeRange'),
  testSoundBtn: document.getElementById('testSoundBtn'),
  notifyMinCheck: document.getElementById('notifyMinCheck'),
  quitAppBtn: document.getElementById('quitAppBtn'),
};

function buildDialTicks() {
  const ns = 'http://www.w3.org/2000/svg';
  el.dialTicks.innerHTML = '';
  for (let i = 0; i < 60; i++) {
    const angle = (i * 6 - 90) * (Math.PI / 180);
    const isMajor = i % 5 === 0;
    const rOuter = 82;
    const rInner = isMajor ? 75 : 78;

    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', String(90 + rInner * Math.cos(angle)));
    line.setAttribute('y1', String(90 + rInner * Math.sin(angle)));
    line.setAttribute('x2', String(90 + rOuter * Math.cos(angle)));
    line.setAttribute('y2', String(90 + rOuter * Math.sin(angle)));
    line.setAttribute('class', isMajor ? 'dial-tick major' : 'dial-tick');
    el.dialTicks.appendChild(line);
  }
}

function formatTime(totalSec) {
  const safe = Math.max(0, Math.ceil(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function isBreakUnlocked() {
  return state.elapsedFocusSeconds >= state.settings.minFocusMinutes * 60;
}

function playSound(cueType) {
  window.woodyAudio.playCue(cueType, {
    profile: state.settings.soundProfile,
    volume: state.settings.soundVolume,
    enabled: state.settings.soundEnabled,
  });
}

function persistState() {
  window.gadgetApi.saveState({
    settings: state.settings,
  });
}

function pushTraySnapshot() {
  const modeLabel =
    state.mode === 'break'
      ? `Descanso ${state.settings.breakMinutes}m`
      : state.status === 'running'
        ? `Foco ${state.settings.focusMinutes}m`
        : state.status === 'paused'
          ? 'Pausado'
          : `Pronto · ${state.settings.focusMinutes}m`;

  window.gadgetApi.sendTimerSnapshot({
    status: state.status,
    modeLabel,
    remainingText: formatTime(state.remainingSeconds),
  });
}

function stopTicker() {
  if (tickInterval) {
    clearInterval(tickInterval);
    tickInterval = null;
  }
  lastTickMs = null;
}

function startTicker() {
  stopTicker();
  lastTickMs = Date.now();
  tickInterval = setInterval(() => {
    const now = Date.now();
    const deltaSec = Math.floor((now - lastTickMs) / 1000);
    if (deltaSec <= 0) return;
    lastTickMs += deltaSec * 1000;
    advanceTimer(deltaSec);
  }, 250);
}

function advanceTimer(seconds) {
  for (let i = 0; i < seconds; i++) {
    if (state.remainingSeconds <= 0) break;
    state.remainingSeconds -= 1;

    if (state.mode === 'focus') {
      state.elapsedFocusSeconds += 1;
      const minSec = state.settings.minFocusMinutes * 60;
      if (!state.minWindowNotified && state.elapsedFocusSeconds >= minSec) {
        state.minWindowNotified = true;
        if (state.settings.notifyAtMinWindow && state.remainingSeconds > 3) {
          playSound('minWindow');
        }
      }
    }
  }

  if (state.remainingSeconds <= 0) {
    handleTimerCompleted();
  } else {
    render();
    pushTraySnapshot();
  }
}

function handleTimerCompleted() {
  stopTicker();

  if (state.mode === 'focus') {
    playSound('focusEnd');

    if (isBreakUnlocked()) {
      // Automatically start the configured break countdown
      startBreak(true);
    } else {
      // Completed before reaching the minimum focus window:
      // preserve elapsedFocusSeconds so the remaining time completes the window.
      const remainingMin = Math.max(
        1,
        Math.ceil((state.settings.minFocusMinutes * 60 - state.elapsedFocusSeconds) / 60)
      );
      state.status = 'idle';
      state.totalSeconds = remainingMin * 60;
      state.remainingSeconds = state.totalSeconds;
      render();
      pushTraySnapshot();
    }
    return;
  }

  // Break finished
  playSound('breakEnd');
  state.mode = 'focus';
  state.status = 'idle';
  state.elapsedFocusSeconds = 0;
  state.minWindowNotified = false;
  state.totalSeconds = state.settings.focusMinutes * 60;
  state.remainingSeconds = state.totalSeconds;
  render();
  pushTraySnapshot();
}

function startBreak(autoRun = true) {
  stopTicker();
  state.mode = 'break';
  state.totalSeconds = state.settings.breakMinutes * 60;
  state.remainingSeconds = state.totalSeconds;
  state.elapsedFocusSeconds = 0;
  state.minWindowNotified = false;
  state.status = autoRun ? 'running' : 'idle';
  if (autoRun) startTicker();
  render();
  pushTraySnapshot();
}

function togglePlayPause() {
  if (state.status === 'running') {
    state.status = 'paused';
    stopTicker();
  } else {
    state.status = 'running';
    startTicker();
  }
  render();
  pushTraySnapshot();
}

function resetCurrentTimer() {
  stopTicker();
  state.status = 'idle';
  if (state.mode === 'break') {
    state.mode = 'focus';
  }
  state.totalSeconds = state.settings.focusMinutes * 60;
  state.remainingSeconds = state.totalSeconds;
  render();
  pushTraySnapshot();
}

function applyFocusMinutes(rawValue, shouldPersist = true) {
  const clamped = Math.max(1, Math.min(240, Math.round(Number(rawValue) || 15)));
  state.settings.focusMinutes = clamped;

  if (state.mode === 'focus' && state.status === 'idle') {
    state.totalSeconds = clamped * 60;
    state.remainingSeconds = state.totalSeconds;
  }

  if (shouldPersist) persistState();
  render();
  pushTraySnapshot();
}

function renderRings() {
  el.ringProgress.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
  el.compactRingProgress.style.strokeDasharray = `${COMPACT_CIRCUMFERENCE}`;

  const ratio = state.totalSeconds > 0 ? state.remainingSeconds / state.totalSeconds : 0;
  const clamped = Math.max(0, Math.min(1, ratio));
  el.ringProgress.style.strokeDashoffset = `${RING_CIRCUMFERENCE * (1 - clamped)}`;
  el.compactRingProgress.style.strokeDashoffset = `${COMPACT_CIRCUMFERENCE * (1 - clamped)}`;

  const minSec = state.settings.minFocusMinutes * 60;
  if (state.mode === 'focus' && state.totalSeconds > minSec) {
    const minFraction = Math.min(1, minSec / state.totalSeconds);
    const arcLen = RING_CIRCUMFERENCE * minFraction;
    el.ringMinArc.style.strokeDasharray = `${arcLen} ${RING_CIRCUMFERENCE}`;
    el.ringMinArc.style.opacity = '1';
  } else {
    el.ringMinArc.style.opacity = '0';
  }
}

function renderSettingsControls() {
  el.minFocusRange.value = String(state.settings.minFocusMinutes);
  el.minFocusValue.textContent = `${state.settings.minFocusMinutes}m`;
  el.breakRange.value = String(state.settings.breakMinutes);
  el.breakValue.textContent = `${state.settings.breakMinutes}m`;
  el.soundEnabledCheck.checked = Boolean(state.settings.soundEnabled);
  el.volumeRange.value = String(state.settings.soundVolume);
  el.notifyMinCheck.checked = Boolean(state.settings.notifyAtMinWindow);

  for (const btn of el.soundProfileBtns) {
    btn.classList.toggle('active', btn.dataset.tone === state.settings.soundProfile);
  }
}

function render() {
  const isBreak = state.mode === 'break';
  const isRunning = state.status === 'running';
  const unlocked = isBreakUnlocked();
  const breakMins = state.settings.breakMinutes;

  document.body.classList.toggle('is-break', isBreak);
  document.body.classList.toggle('is-running', isRunning);
  document.body.classList.toggle('compact', Boolean(state.settings.compactMode));

  el.pinBtn.classList.toggle('active', Boolean(state.settings.alwaysOnTop));
  el.compactBtn.classList.toggle('active', Boolean(state.settings.compactMode));

  if (isBreak) {
    el.statusText.textContent = 'DESCANSO';
  } else if (isRunning) {
    el.statusText.textContent = unlocked ? 'FOCO · LIVRE' : 'CRONÔMETRO';
  } else if (state.status === 'paused') {
    el.statusText.textContent = 'PAUSADO';
  } else {
    el.statusText.textContent = 'PRONTO';
  }

  const timeText = formatTime(state.remainingSeconds);
  el.timeDisplay.textContent = timeText;
  el.compactTimeDisplay.textContent = timeText;

  if (document.activeElement !== el.focusMinutesInput) {
    el.focusMinutesInput.value = String(state.settings.focusMinutes);
  }
  el.durationControl.classList.toggle('locked', isBreak || state.status !== 'idle');

  el.playPauseIcon.innerHTML = isRunning ? PAUSE_SVG : PLAY_SVG;
  el.compactPlayBtn.innerHTML = isRunning ? PAUSE_SVG : PLAY_SVG;
  el.playPauseText.textContent = isRunning ? 'Pausar' : state.status === 'paused' ? 'Retomar' : 'Iniciar';

  const minSec = state.settings.minFocusMinutes * 60;
  const elapsedMin = Math.floor(state.elapsedFocusSeconds / 60);
  const remainingMin = Math.max(1, Math.ceil((minSec - state.elapsedFocusSeconds) / 60));

  if (isBreak) {
    el.dialSub.textContent = `descanso · ${breakMins}m`;
    el.autoBreakMeta.classList.add('unlocked');
    el.windowGateFill.style.width = '100%';
    el.windowGateText.textContent = `Descansando · ${breakMins}m`;

    el.compactModeLabel.textContent = `Descanso · ${breakMins}m`;
    el.compactGateText.textContent = 'Pausa automática';
    el.compactGateText.classList.add('unlocked');

    el.breakBtn.classList.add('ready');
    el.breakBtnText.textContent = 'Pular';
    el.compactBreakBtn.classList.add('ready');
  } else {
    const pct = minSec > 0 ? Math.min(100, (state.elapsedFocusSeconds / minSec) * 100) : 100;
    el.windowGateFill.style.width = `${pct}%`;
    el.autoBreakMeta.classList.toggle('unlocked', unlocked);
    el.compactGateText.classList.toggle('unlocked', unlocked);
    el.breakBtn.classList.toggle('ready', unlocked);
    el.compactBreakBtn.classList.toggle('ready', unlocked);

    el.compactModeLabel.textContent = `Foco · ${state.settings.focusMinutes}m`;

    const plannedFocusTotal = Math.round((state.elapsedFocusSeconds + state.remainingSeconds) / 60);
    if (plannedFocusTotal >= state.settings.minFocusMinutes || unlocked) {
      el.dialSub.textContent = `descanso auto · ${breakMins}m`;
    } else {
      el.dialSub.textContent = `abaixo de ${state.settings.minFocusMinutes}m mín.`;
    }

    if (unlocked) {
      el.windowGateText.textContent = `Janela mínima ok · Pausa de ${breakMins}m liberada`;
      el.compactGateText.textContent = `Pausa liberada (${breakMins}m)`;
      el.breakBtnText.textContent = `Pausa ${breakMins}m`;
    } else if (state.status === 'idle' && state.elapsedFocusSeconds === 0) {
      el.windowGateText.textContent = `Janela mín. ${state.settings.minFocusMinutes}m · Descanso ${breakMins}m`;
      el.compactGateText.textContent = `Descanso: ${breakMins}m`;
      el.breakBtnText.textContent = `Pausa (${state.settings.minFocusMinutes}m)`;
    } else {
      el.windowGateText.textContent = `Janela mín.: ${elapsedMin}m / ${state.settings.minFocusMinutes}m`;
      el.compactGateText.textContent = `Faltam ${remainingMin}m p/ pausa`;
      el.breakBtnText.textContent = `Pausa (${remainingMin}m)`;
    }
  }

  renderRings();
  renderSettingsControls();
}

function handleBreakButton(event) {
  if (state.mode === 'break') {
    stopTicker();
    state.mode = 'focus';
    state.status = 'idle';
    state.elapsedFocusSeconds = 0;
    state.minWindowNotified = false;
    state.totalSeconds = state.settings.focusMinutes * 60;
    state.remainingSeconds = state.totalSeconds;
    render();
    pushTraySnapshot();
    return;
  }

  if (isBreakUnlocked() || event.shiftKey) {
    startBreak(true);
    return;
  }

  el.autoBreakMeta.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-4px)' },
      { transform: 'translateX(4px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 240, easing: 'ease-out' }
  );
}

async function openSettings() {
  if (state.settings.compactMode) {
    state.wasCompactBeforeSettings = true;
    state.settings.compactMode = false;
    await window.gadgetApi.setCompactMode(false);
    render();
  } else {
    state.wasCompactBeforeSettings = false;
  }
  el.settingsPanel.classList.add('open');
  el.settingsPanel.setAttribute('aria-hidden', 'false');
}

async function closeSettings() {
  el.settingsPanel.classList.remove('open');
  el.settingsPanel.setAttribute('aria-hidden', 'true');
  if (state.wasCompactBeforeSettings) {
    state.wasCompactBeforeSettings = false;
    state.settings.compactMode = true;
    await window.gadgetApi.setCompactMode(true);
    render();
  }
}

function bindEvents() {
  el.playPauseBtn.addEventListener('click', togglePlayPause);
  el.compactPlayBtn.addEventListener('click', togglePlayPause);
  el.resetBtn.addEventListener('click', resetCurrentTimer);
  el.breakBtn.addEventListener('click', handleBreakButton);
  el.compactBreakBtn.addEventListener('click', handleBreakButton);

  el.decMinBtn.addEventListener('click', () => {
    const next = Math.max(5, state.settings.focusMinutes - 5);
    applyFocusMinutes(next);
  });

  el.incMinBtn.addEventListener('click', () => {
    const next = Math.min(240, state.settings.focusMinutes + 5);
    applyFocusMinutes(next);
  });

  el.focusMinutesInput.addEventListener('input', (e) => {
    const raw = Number(e.target.value);
    if (!Number.isFinite(raw) || raw <= 0) return;
    applyFocusMinutes(raw, false);
  });

  el.focusMinutesInput.addEventListener('blur', (e) => {
    applyFocusMinutes(e.target.value, true);
  });

  el.focusMinutesInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      applyFocusMinutes(e.target.value, true);
      el.focusMinutesInput.blur();
    }
  });

  el.pinBtn.addEventListener('click', async () => {
    state.settings.alwaysOnTop = await window.gadgetApi.setAlwaysOnTop(!state.settings.alwaysOnTop);
    render();
  });

  el.compactBtn.addEventListener('click', async () => {
    state.settings.compactMode = await window.gadgetApi.setCompactMode(!state.settings.compactMode);
    render();
  });

  el.hideBtn.addEventListener('click', () => {
    window.gadgetApi.hideWindow();
  });

  el.settingsBtn.addEventListener('click', openSettings);
  el.closeSettingsBtn.addEventListener('click', closeSettings);

  el.minFocusRange.addEventListener('input', (e) => {
    state.settings.minFocusMinutes = Number(e.target.value);
    state.minWindowNotified = isBreakUnlocked();
    persistState();
    render();
  });

  el.breakRange.addEventListener('input', (e) => {
    state.settings.breakMinutes = Number(e.target.value);
    if (state.mode === 'break' && state.status === 'idle') {
      state.totalSeconds = state.settings.breakMinutes * 60;
      state.remainingSeconds = state.totalSeconds;
    }
    persistState();
    render();
  });

  el.soundEnabledCheck.addEventListener('change', (e) => {
    state.settings.soundEnabled = e.target.checked;
    persistState();
  });

  el.notifyMinCheck.addEventListener('change', (e) => {
    state.settings.notifyAtMinWindow = e.target.checked;
    persistState();
  });

  for (const btn of el.soundProfileBtns) {
    btn.addEventListener('click', () => {
      state.settings.soundProfile = btn.dataset.tone;
      persistState();
      renderSettingsControls();
      playSound('test');
    });
  }

  el.volumeRange.addEventListener('input', (e) => {
    state.settings.soundVolume = Number(e.target.value);
    persistState();
  });

  el.testSoundBtn.addEventListener('click', () => {
    window.woodyAudio.playCue('test', {
      profile: state.settings.soundProfile,
      volume: state.settings.soundVolume,
      enabled: true,
    });
  });

  el.quitAppBtn.addEventListener('click', () => {
    window.gadgetApi.closeApp();
  });

  window.gadgetApi.onTrayToggleTimer(() => {
    togglePlayPause();
  });

  window.gadgetApi.onSettingsUpdated((updated) => {
    state.settings = { ...state.settings, ...updated };
    render();
  });
}

async function init() {
  buildDialTicks();
  const loaded = await window.gadgetApi.loadState();
  state.settings = { ...state.settings, ...loaded.settings };
  state.totalSeconds = state.settings.focusMinutes * 60;
  state.remainingSeconds = state.totalSeconds;

  bindEvents();
  render();
  pushTraySnapshot();
}

init();
