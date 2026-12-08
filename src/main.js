const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

const STATE_FILE = () => path.join(app.getPath('userData'), 'gadget-state.json');

const DEFAULT_SETTINGS = {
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
};

const COMPACT_SIZE = { width: 284, height: 128 };
const NORMAL_SIZE = { width: 296, height: 384 };

let mainWindow = null;
let tray = null;
let isQuitting = false;
let timerSnapshot = { status: 'idle', modeLabel: 'Pronto', remainingText: '25:00' };

function loadPersistedState() {
  try {
    const file = STATE_FILE();
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
      const savedSettings = parsed.settings || {};
      const merged = { ...DEFAULT_SETTINGS, ...savedSettings };
      if (!savedSettings.settingsVersion || savedSettings.settingsVersion < 2) {
        merged.breakMinutes = DEFAULT_SETTINGS.breakMinutes;
        merged.settingsVersion = DEFAULT_SETTINGS.settingsVersion;
      }
      return {
        settings: merged,
        windowPosition: parsed.windowPosition || null,
      };
    }
  } catch (err) {
    console.error('Failed to load state:', err);
  }
  return {
    settings: { ...DEFAULT_SETTINGS },
    windowPosition: null,
  };
}

function savePersistedState(partial) {
  try {
    const current = loadPersistedState();
    const next = {
      ...current,
      ...partial,
      settings: partial.settings ? { ...current.settings, ...partial.settings } : current.settings,
    };
    fs.writeFileSync(STATE_FILE(), JSON.stringify(next, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save state:', err);
  }
}

/**
 * Generates a crisp minimal 32x32 RGBA PNG icon in memory (warm wood ring + amber center dot)
 * so the system tray never depends on external image assets.
 */
function createTrayIcon() {
  const size = 32;
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter type None
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const px = rowStart + 1 + x * 4;

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      // Outer soft dark circle background
      if (dist <= 14.5) {
        r = 32;
        g = 29;
        b = 27;
        a = dist > 13.5 ? Math.round(255 * (14.5 - dist)) : 255;
      }
      // Warm wood ring
      if (dist >= 9.2 && dist <= 12.2) {
        const edge = Math.min(dist - 9.2, 12.2 - dist, 1);
        r = 216;
        g = 164;
        b = 114;
        a = Math.round(255 * Math.max(0, Math.min(1, edge)));
      }
      // Center dot
      if (dist <= 4.2) {
        r = 232;
        g = 181;
        b = 130;
        a = dist > 3.2 ? Math.round(255 * (4.2 - dist)) : 255;
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);

  function crc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function makeChunk(type, data) {
    const typeBuf = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }

  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);

  return nativeImage.createFromBuffer(png);
}

function getSafeWindowPosition(savedPos, width, height) {
  const primary = screen.getPrimaryDisplay().workArea;
  if (!savedPos || typeof savedPos.x !== 'number' || typeof savedPos.y !== 'number') {
    return {
      x: Math.round(primary.x + primary.width - width - 24),
      y: Math.round(primary.y + 24),
    };
  }
  const displays = screen.getAllDisplays();
  const visible = displays.some((d) => {
    const wa = d.workArea;
    return (
      savedPos.x + 60 >= wa.x &&
      savedPos.x <= wa.x + wa.width - 60 &&
      savedPos.y + 40 >= wa.y &&
      savedPos.y <= wa.y + wa.height - 40
    );
  });
  if (!visible) {
    return {
      x: Math.round(primary.x + primary.width - width - 24),
      y: Math.round(primary.y + 24),
    };
  }
  return savedPos;
}

function createWindow() {
  const state = loadPersistedState();
  const size = state.settings.compactMode ? COMPACT_SIZE : NORMAL_SIZE;
  const pos = getSafeWindowPosition(state.windowPosition, size.width, size.height);

  mainWindow = new BrowserWindow({
    width: size.width,
    height: size.height,
    x: pos.x,
    y: pos.y,
    frame: false,
    transparent: true,
    thickFrame: false,
    roundedCorners: false,
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: Boolean(state.settings.alwaysOnTop),
    skipTaskbar: false,
    backgroundColor: '#00000000',
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (state.settings.alwaysOnTop) {
    mainWindow.setAlwaysOnTop(true, 'floating');
  }

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  let moveTimer = null;
  mainWindow.on('moved', () => {
    clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      const bounds = mainWindow.getBounds();
      const latest = loadPersistedState();
      const target = latest.settings.compactMode ? COMPACT_SIZE : NORMAL_SIZE;
      if (bounds.width !== target.width || bounds.height !== target.height) {
        mainWindow.setBounds({
          x: bounds.x,
          y: bounds.y,
          width: target.width,
          height: target.height,
        });
      }
      savePersistedState({ windowPosition: { x: bounds.x, y: bounds.y } });
    }, 200);
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function updateTrayMenu() {
  if (!tray) return;
  const state = loadPersistedState();
  const isVisible = mainWindow && mainWindow.isVisible();
  const isRunning = timerSnapshot.status === 'running';

  tray.setToolTip(`Pomodoro · ${timerSnapshot.remainingText} (${timerSnapshot.modeLabel})`);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: `${timerSnapshot.remainingText} — ${timerSnapshot.modeLabel}`,
      enabled: false,
    },
    { type: 'separator' },
    {
      label: isRunning ? 'Pausar timer' : 'Iniciar / Retomar',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('tray:toggle-timer');
        }
      },
    },
    {
      label: isVisible ? 'Ocultar gadget' : 'Mostrar gadget',
      click: () => {
        if (!mainWindow) return;
        if (mainWindow.isVisible()) {
          mainWindow.hide();
        } else {
          mainWindow.show();
          mainWindow.focus();
        }
        updateTrayMenu();
      },
    },
    {
      label: 'Sempre no topo',
      type: 'checkbox',
      checked: Boolean(state.settings.alwaysOnTop),
      click: (item) => {
        const nextTop = item.checked;
        savePersistedState({ settings: { alwaysOnTop: nextTop } });
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setAlwaysOnTop(nextTop, nextTop ? 'floating' : 'normal');
          mainWindow.webContents.send('settings:updated', { alwaysOnTop: nextTop });
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Sair',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(contextMenu);
}

function createTray() {
  tray = new Tray(createTrayIcon());
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
    updateTrayMenu();
  });
  updateTrayMenu();
}

function registerIpc() {
  ipcMain.handle('state:load', () => {
    return loadPersistedState();
  });

  ipcMain.handle('state:save', (_event, partial) => {
    savePersistedState(partial);
    return true;
  });

  ipcMain.handle('window:set-always-on-top', (_event, enabled) => {
    const nextTop = Boolean(enabled);
    savePersistedState({ settings: { alwaysOnTop: nextTop } });
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setAlwaysOnTop(nextTop, nextTop ? 'floating' : 'normal');
    }
    updateTrayMenu();
    return nextTop;
  });

  ipcMain.handle('window:set-compact', (_event, compact) => {
    const isCompact = Boolean(compact);
    savePersistedState({ settings: { compactMode: isCompact } });
    if (mainWindow && !mainWindow.isDestroyed()) {
      const target = isCompact ? COMPACT_SIZE : NORMAL_SIZE;
      const { x, y } = mainWindow.getBounds();
      mainWindow.setBounds({ x, y, width: target.width, height: target.height });
    }
    return isCompact;
  });

  ipcMain.handle('window:hide', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.hide();
      updateTrayMenu();
    }
  });

  ipcMain.handle('window:close-app', () => {
    isQuitting = true;
    app.quit();
  });

  ipcMain.on('timer:snapshot', (_event, snapshot) => {
    if (snapshot && typeof snapshot === 'object') {
      timerSnapshot = { ...timerSnapshot, ...snapshot };
      updateTrayMenu();
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    registerIpc();
    createWindow();
    createTray();
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });
}
