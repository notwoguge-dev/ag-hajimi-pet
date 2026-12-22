const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const STATE_DIR = 'D:\\Tools\\ag-hajimi-theme\\state';
const PET_STATE_PATH = path.join(STATE_DIR, 'pet_state.json');
const LIVE_STATE_PATH = path.join(STATE_DIR, 'live_state.json');
const CONTROL_PATH = path.join(STATE_DIR, 'binder_control.json');
const APP_START_MS = Date.now();
const SPRITES_DIR = 'D:\\Tools\\ag-hajimi-theme\\assets\\sprites_512';
const ICON_PATH = path.join(__dirname, 'icon.png');
const LOG_PATH = path.join(STATE_DIR, 'pet_launch.log');

function appendLog(line) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.appendFileSync(LOG_PATH, `[${new Date().toISOString()}] ${line}\n`, 'utf8');
  } catch {}
}

function getVerifyCapturePath() {
  for (const arg of process.argv.slice(1)) {
    if (arg.startsWith('--verify-capture=')) {
      return arg.slice('--verify-capture='.length).trim() || null;
    }
  }
  return null;
}

const VERIFY_CAPTURE_PATH = getVerifyCapturePath();
const VERIFY_MINI = process.argv.includes('--verify-mini');
const VERIFY_FULL = process.argv.includes('--verify-full');

const FULL_W = 524;
const FULL_H = 426;
const MINI_W = 280;
const MINI_H = 296;
const MODAL_W = 524;
const MODAL_H = 660;

const DEFAULT_STATE = {
  theme: 'night',
  sound: false,
  speedMul: 1.0,
  affinity: 35,
  tokenPct: 85,
  tempPct: 22,
  mood: 'idle',
  alwaysOnTop: true,
  autoExitWithAntigravity: true,
  miniMode: false,
  manualLockUntil: 0,
  x: null,
  y: null,
  savedAt: 0,
};

let mainWin = null;
let tray = null;
let isQuitting = false;
let isZeroG = false;
let isModalOpen = false;
let isMini = false;
let isTopmost = true;
let dockedBounds = null;

function applyTopmost(win, flag) {
  if (!win || win.isDestroyed()) return;
  const on = Boolean(flag);
  if (on) {
    win.setAlwaysOnTop(true, 'screen-saver', 1);
    try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch {}
  } else {
    win.setAlwaysOnTop(false);
    try { win.setVisibleOnAllWorkspaces(false); } catch {}
  }
}
let moveSaveTimer = null;
let lastLiveMtime = 0;
let lastControlMtime = 0;
let lastControlTs = APP_START_MS;
let liveWatchTimer = null;
let hideNotified = false;

function readJsonSafe(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function loadPetState() {
  return { ...DEFAULT_STATE, ...readJsonSafe(PET_STATE_PATH, {}) };
}

function savePetPatch(patch) {
  const cur = loadPetState();
  const next = { ...cur };
  if (patch && typeof patch === 'object') {
    for (const key of [
      'theme',
      'sound',
      'speedMul',
      'affinity',
      'tokenPct',
      'tempPct',
      'mood',
      'alwaysOnTop',
      'autoExitWithAntigravity',
      'miniMode',
      'manualLockUntil',
      'x',
      'y',
    ]) {
      if (patch[key] !== undefined) next[key] = patch[key];
    }
  }
  next.savedAt = Date.now();
  try {
    writeJsonAtomic(PET_STATE_PATH, next);
  } catch {}
  return next;
}

function getDefaultDockedPos(w, h) {
  const wa = screen.getPrimaryDisplay().workArea;
  return {
    x: wa.x + 24,
    y: Math.max(wa.y + 8, wa.y + wa.height - h - 110),
  };
}

function clampToWorkArea(x, y, w, h) {
  const disp = screen.getDisplayMatching({ x: x || 0, y: y || 0, width: w, height: h });
  const wa = (disp || screen.getPrimaryDisplay()).workArea;
  const cx = Math.max(wa.x, Math.min(wa.x + wa.width - w, Math.round(x)));
  const cy = Math.max(wa.y, Math.min(wa.y + wa.height - h, Math.round(y)));
  return { x: cx, y: cy };
}

function loadSpritesBase64() {
  const map = {
    idle: 'idle_sheet.png',
    typing: 'typing_sheet.png',
    overload: 'overload_sheet.png',
    tokenOut: 'token_out_sheet.png',
    thinking: 'thinking_sheet.png',
    tool: 'tool_sheet.png',
    approval: 'approval_sheet.png',
    done: 'done_sheet.png',
    petting: 'petting_sheet.png',
    eating: 'eating_sheet.png',
    slacking: 'slacking_sheet.png',
    sleepy: 'sleepy_sheet.png',
  };
  const out = {};
  for (const [k, file] of Object.entries(map)) {
    try {
      const buf = fs.readFileSync(path.join(SPRITES_DIR, file));
      out[k] = `data:image/png;base64,${buf.toString('base64')}`;
    } catch {
      out[k] = '';
    }
  }
  return out;
}

function buildTrayMenu() {
  if (!tray) return;
  const st = loadPetState();
  const menu = Menu.buildFromTemplate([
    {
      label: mainWin && mainWin.isVisible() ? '隐藏到托盘' : '显示哈基米桌宠',
      click: () => toggleVisibility(),
    },
    {
      label: isMini ? '展开完整卡片' : '切换迷你模式',
      click: () => {
        if (!mainWin) return;
        if (!mainWin.isVisible()) mainWin.show();
        setMiniMode(!isMini);
        mainWin.webContents.send('hajimi:command', { type: 'mini', value: isMini });
      },
    },
    {
      label: '归位左下角',
      click: () => resetPosition(),
    },
    {
      label: '始终置顶',
      type: 'checkbox',
      checked: st.alwaysOnTop !== false,
      click: (item) => {
        setTopmost(item.checked);
      },
    },
    {
      label: '随 Antigravity 自动退出',
      type: 'checkbox',
      checked: st.autoExitWithAntigravity !== false,
      click: (item) => {
        savePetPatch({ autoExitWithAntigravity: Boolean(item.checked) });
        buildTrayMenu();
      },
    },
    { type: 'separator' },
    {
      label: '退出哈基米桌宠',
      click: () => quitGracefully('tray-menu'),
    },
  ]);
  tray.setContextMenu(menu);
}

function quitGracefully(reason) {
  if (isQuitting) return;
  appendLog(`graceful quit requested (${reason || 'manual'})`);
  isQuitting = true;
  clearInterval(liveWatchTimer);
  try {
    if (tray && !tray.isDestroyed()) tray.destroy();
  } catch {}
  tray = null;
  app.quit();
}

function toggleVisibility() {
  if (!mainWin) return;
  if (mainWin.isVisible()) {
    mainWin.hide();
  } else {
    mainWin.show();
    mainWin.focus();
  }
  buildTrayMenu();
}

function setTopmost(flag) {
  const on = Boolean(flag);
  isTopmost = on;
  if (mainWin) {
    applyTopmost(mainWin, on);
  }
  savePetPatch({ alwaysOnTop: on });
  buildTrayMenu();
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('hajimi:command', { type: 'topmost', value: on });
  }
}

function setMiniMode(flag) {
  if (!mainWin || isZeroG) return false;
  const nextMini = Boolean(flag);
  if (nextMini === isMini && !isModalOpen) return isMini;
  isModalOpen = false;
  const b = mainWin.getBounds();
  const anchorBottom = b.y + b.height;
  const targetW = nextMini ? MINI_W : FULL_W;
  const targetH = nextMini ? MINI_H : FULL_H;
  const clamped = clampToWorkArea(b.x, anchorBottom - targetH, targetW, targetH);
  isMini = nextMini;
  mainWin.setBounds({ x: clamped.x, y: clamped.y, width: targetW, height: targetH }, false);
  if (isTopmost) applyTopmost(mainWin, true);
  savePetPatch({ miniMode: isMini, x: clamped.x, y: clamped.y });
  buildTrayMenu();
  return isMini;
}

function setModalExpanded(open) {
  if (!mainWin || isZeroG) return;
  const nextOpen = Boolean(open);
  if (nextOpen === isModalOpen) return;
  const b = mainWin.getBounds();
  if (nextOpen) {
    dockedBounds = { ...b };
    isModalOpen = true;
    const targetY = b.y + b.height - MODAL_H;
    const clamped = clampToWorkArea(b.x, targetY, MODAL_W, MODAL_H);
    mainWin.setBounds({ x: clamped.x, y: clamped.y, width: MODAL_W, height: MODAL_H }, false);
  } else {
    isModalOpen = false;
    const restore = dockedBounds || {
      x: b.x,
      y: b.y + b.height - (isMini ? MINI_H : FULL_H),
      width: isMini ? MINI_W : FULL_W,
      height: isMini ? MINI_H : FULL_H,
    };
    const clamped = clampToWorkArea(restore.x, restore.y, restore.width, restore.height);
    mainWin.setBounds({ x: clamped.x, y: clamped.y, width: restore.width, height: restore.height }, false);
  }
  if (isTopmost) applyTopmost(mainWin, true);
}

function setZeroG(active) {
  if (!mainWin) return { active: false };
  const next = Boolean(active);
  if (next === isZeroG) return { active: isZeroG };

  if (next) {
    dockedBounds = mainWin.getBounds();
    isModalOpen = false;
    isZeroG = true;
    const wa = screen.getPrimaryDisplay().workArea;
    mainWin.setBounds({ x: wa.x, y: wa.y, width: wa.width, height: wa.height }, false);
    mainWin.setIgnoreMouseEvents(true, { forward: true });
    if (isTopmost) applyTopmost(mainWin, true);
    return {
      active: true,
      workArea: wa,
      dockOriginRelative: {
        x: dockedBounds.x - wa.x,
        y: dockedBounds.y - wa.y,
        width: dockedBounds.width,
        height: dockedBounds.height,
      },
    };
  } else {
    isZeroG = false;
    mainWin.setIgnoreMouseEvents(false);
    const restore = dockedBounds || {
      ...getDefaultDockedPos(isMini ? MINI_W : FULL_W, isMini ? MINI_H : FULL_H),
      width: isMini ? MINI_W : FULL_W,
      height: isMini ? MINI_H : FULL_H,
    };
    const clamped = clampToWorkArea(restore.x, restore.y, restore.width, restore.height);
    mainWin.setBounds({ x: clamped.x, y: clamped.y, width: restore.width, height: restore.height }, false);
    if (isTopmost) applyTopmost(mainWin, true);
    return { active: false };
  }
}

function resetPosition() {
  if (!mainWin) return;
  if (isZeroG) setZeroG(false);
  isModalOpen = false;
  const w = isMini ? MINI_W : FULL_W;
  const h = isMini ? MINI_H : FULL_H;
  const pos = getDefaultDockedPos(w, h);
  mainWin.setBounds({ x: pos.x, y: pos.y, width: w, height: h }, false);
  if (!mainWin.isVisible()) mainWin.show();
  mainWin.focus();
  savePetPatch({ x: pos.x, y: pos.y });
  buildTrayMenu();
}

function startLiveStateWatcher() {
  clearInterval(liveWatchTimer);
  try {
    const stat = fs.statSync(LIVE_STATE_PATH);
    lastLiveMtime = stat.mtimeMs;
  } catch {
    lastLiveMtime = 0;
  }
  try {
    const cStat = fs.statSync(CONTROL_PATH);
    lastControlMtime = cStat.mtimeMs;
  } catch {
    lastControlMtime = 0;
  }
  liveWatchTimer = setInterval(() => {
    if (!mainWin || mainWin.isDestroyed()) return;
    fs.stat(LIVE_STATE_PATH, (err, stat) => {
      if (err || !stat) return;
      if (stat.mtimeMs !== lastLiveMtime) {
        lastLiveMtime = stat.mtimeMs;
        const data = readJsonSafe(LIVE_STATE_PATH, null);
        if (data && mainWin && !mainWin.isDestroyed()) {
          mainWin.webContents.send('hajimi:live-state', data);
        }
      }
    });
    fs.stat(CONTROL_PATH, (err, stat) => {
      if (err || !stat) return;
      if (stat.mtimeMs !== lastControlMtime) {
        lastControlMtime = stat.mtimeMs;
        const ctrl = readJsonSafe(CONTROL_PATH, null);
        if (ctrl && ctrl.action === 'quit' && typeof ctrl.ts === 'number' && ctrl.ts > lastControlTs) {
          lastControlTs = ctrl.ts;
          if (loadPetState().autoExitWithAntigravity !== false) {
            quitGracefully(ctrl.reason || 'binder-control');
          } else {
            appendLog('ignored binder quit signal (autoExitWithAntigravity=false)');
          }
        }
      }
    });
  }, 800);
}

function createWindow() {
  const saved = loadPetState();
  isMini = VERIFY_FULL ? false : (VERIFY_MINI ? true : Boolean(saved.miniMode));
  isTopmost = saved.alwaysOnTop !== false;
  const w = isMini ? MINI_W : FULL_W;
  const h = isMini ? MINI_H : FULL_H;
  const def = getDefaultDockedPos(w, h);
  const rawX = typeof saved.x === 'number' ? saved.x : def.x;
  const rawY = typeof saved.y === 'number' ? saved.y : def.y;
  const pos = clampToWorkArea(rawX, rawY, w, h);

  mainWin = new BrowserWindow({
    x: pos.x,
    y: pos.y,
    width: w,
    height: h,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: isTopmost,
    skipTaskbar: false,
    backgroundColor: '#00000000',
    icon: ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  applyTopmost(mainWin, isTopmost);
  mainWin.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 2) appendLog(`console[${level}] ${message} (${sourceId}:${line})`);
  });
  mainWin.webContents.on('did-fail-load', (_e, code, desc, url) => {
    appendLog(`did-fail-load ${code} ${desc} ${url}`);
  });
  mainWin.once('ready-to-show', () => {
    if (!mainWin || mainWin.isDestroyed()) return;
    applyTopmost(mainWin, isTopmost);
    mainWin.show();
    mainWin.moveTop();
  });
  mainWin.on('show', () => {
    if (isTopmost && mainWin && !mainWin.isDestroyed()) applyTopmost(mainWin, true);
  });
  mainWin.on('blur', () => {
    if (isTopmost && mainWin && !mainWin.isDestroyed() && mainWin.isVisible()) {
      applyTopmost(mainWin, true);
    }
  });
  if (VERIFY_CAPTURE_PATH) {
    mainWin.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const img = await mainWin.webContents.capturePage();
          fs.mkdirSync(path.dirname(VERIFY_CAPTURE_PATH), { recursive: true });
          fs.writeFileSync(VERIFY_CAPTURE_PATH, img.toPNG());
          const b = mainWin.getBounds();
          console.log(`[VERIFY] saved=${VERIFY_CAPTURE_PATH} visible=${mainWin.isVisible()} bounds=${JSON.stringify(b)}`);
        } catch (err) {
          console.error('[VERIFY ERROR]', err);
          appendLog(`verify error: ${err.message}`);
        } finally {
          isQuitting = true;
          app.quit();
        }
      }, 1200);
    });
  }
  mainWin.loadFile(path.join(__dirname, 'index.html'));

  mainWin.on('moved', () => {
    if (isZeroG || isModalOpen || !mainWin) return;
    clearTimeout(moveSaveTimer);
    moveSaveTimer = setTimeout(() => {
      if (isZeroG || isModalOpen || !mainWin || mainWin.isDestroyed()) return;
      const b = mainWin.getBounds();
      savePetPatch({ x: b.x, y: b.y });
    }, 250);
  });

  mainWin.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWin.hide();
      if (!hideNotified && tray && typeof tray.displayBalloon === 'function') {
        hideNotified = true;
        try {
          tray.displayBalloon({
            title: '哈基米桌宠仍在托盘陪伴中',
            content: '点击右下角系统托盘图标可随时呼出，右键可退出。',
          });
        } catch {}
      }
      buildTrayMenu();
    }
  });
}

function createTray() {
  try {
    const icon = nativeImage.createFromPath(ICON_PATH);
    tray = new Tray(icon.isEmpty() ? undefined : icon.resize({ width: 16, height: 16 }));
    tray.setToolTip('哈基米 · Q版像素星穹桌宠 v3.0');
    tray.on('click', () => toggleVisibility());
    buildTrayMenu();
  } catch (err) {
    console.warn('[hajimi] tray init skipped:', err.message);
  }
}

ipcMain.handle('hajimi:get-bootstrap', () => ({
  petState: loadPetState(),
  liveState: readJsonSafe(LIVE_STATE_PATH, null),
  assets: loadSpritesBase64(),
  alwaysOnTop: loadPetState().alwaysOnTop !== false,
  miniMode: isMini,
}));

ipcMain.handle('hajimi:save-state', (_e, patch) => savePetPatch(patch));
ipcMain.handle('hajimi:set-topmost', (_e, flag) => { setTopmost(flag); return loadPetState().alwaysOnTop !== false; });
ipcMain.handle('hajimi:set-mini', (_e, flag) => setMiniMode(flag));
ipcMain.handle('hajimi:set-modal', (_e, open) => { setModalExpanded(open); return true; });
ipcMain.handle('hajimi:set-zerog', (_e, active) => setZeroG(active));
ipcMain.on('hajimi:set-click-through', (_e, ignore) => {
  if (!mainWin || !isZeroG) return;
  mainWin.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
});
ipcMain.handle('hajimi:reset-pos', () => { resetPosition(); return true; });
ipcMain.handle('hajimi:hide', () => {
  if (mainWin) mainWin.hide();
  buildTrayMenu();
  return true;
});
ipcMain.handle('hajimi:quit', () => {
  quitGracefully('ipc-quit');
  return true;
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWin) {
      if (!mainWin.isVisible()) mainWin.show();
      if (mainWin.isMinimized()) mainWin.restore();
      mainWin.focus();
      buildTrayMenu();
    }
  });

  app.whenReady().then(() => {
    createWindow();
    createTray();
    startLiveStateWatcher();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    clearInterval(liveWatchTimer);
    try {
      if (tray && !tray.isDestroyed()) tray.destroy();
    } catch {}
    tray = null;
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
