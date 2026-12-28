const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const arbiter = require('./source-arbiter.js');
const quotaState = require('./quota-state.js');
const { feedFiles } = require('./file-feed.cjs');
const FEED_PREVIEW = process.argv.includes('--feed-preview');
const FEED_DEV_LIVE = process.argv.includes('--feed-dev-live');
const FEED_ISOLATED = FEED_PREVIEW || FEED_DEV_LIVE;
if (FEED_ISOLATED) app.setPath('userData', path.join(app.getPath('temp'), FEED_PREVIEW ? 'hajimi-file-feed-preview' : 'hajimi-file-feed-live-test'));

const REPO_ROOT = path.resolve(__dirname, '..');
const STATE_DIR = FEED_ISOLATED
  ? path.join(app.getPath('userData'), 'state')
  : (process.env.HAJIMI_STATE_DIR && process.env.HAJIMI_STATE_DIR.trim()
      ? process.env.HAJIMI_STATE_DIR.trim()
      : path.join(REPO_ROOT, 'state'));
const PET_STATE_PATH = path.join(STATE_DIR, 'pet_state.json');
const LIVE_STATE_PATH = path.join(STATE_DIR, 'live_state.json');
const CODEX_LIVE_STATE_PATH = path.join(STATE_DIR, 'codex_live_state.json');
const CONTROL_PATH = path.join(STATE_DIR, 'binder_control.json');
const APP_START_MS = Date.now();
const SPRITES_DIR = path.join(REPO_ROOT, 'assets', 'sprites_512');
const FORMS_DIR = path.join(REPO_ROOT, 'assets', 'forms');
const ICON_PATH = path.join(__dirname, 'icon.png');
const LOG_PATH = path.join(STATE_DIR, 'pet_launch.log');

const SPRITE_FILE_MAP = {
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
  fileEating: 'file_eating_sheet.png',
  slacking: 'slacking_sheet.png',
  sleepy: 'sleepy_sheet.png',
  transform: 'transform_sheet.png',
};

const DEFAULT_CODEX_FORM_META = {
  id: 'codex',
  source: 'codex',
  name: 'Codex 形态',
  badge: '⚡ CODEX',
  brandTitle: '✦ 哈基米 · CODEX',
  miniLabel: '⚡ Codex',
  accent: '#10B981',
  accentSecondary: '#38BDF8',
  accentGlow: 'rgba(16, 185, 129, 0.45)',
  stageTint: 'radial-gradient(circle at 50% 60%, rgba(16, 185, 129, 0.28) 0%, rgba(56, 189, 248, 0.16) 58%, rgba(12, 24, 34, 0.90) 100%)',
  fallbackFilter: '',
  transformDurationMs: 900,
  allowedStates: ['thinking', 'typing', 'tool', 'done'],
  slots: ['thinking', 'typing', 'tool', 'done', 'transform'],
  spritesDir: 'sprites_512',
  files: {
    thinking: 'thinking_sheet.png',
    typing: 'typing_sheet.png',
    tool: 'tool_sheet.png',
    done: 'done_sheet.png',
    transform: 'transform_sheet.png',
  },
  speech: {
    thinking: 'Codex 深度推演方案中… 🧠⚡',
    typing: 'Codex 形态疾速改写代码中！💻⚡',
    tool: 'Codex 正在调度终端工具链 🔧⚡',
    done: 'Codex 本轮任务达成！漂亮收工 ✨⚡',
    transform: '星光跃迁换装中！切换 Codex 形态 ⚡✨',
  },
};

function appendLog(line) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.appendFileSync(LOG_PATH, `[${new Date().toISOString()}] ${line}\n`, 'utf8');
  } catch {}
}

function getArgValue(prefix) {
  for (const arg of process.argv.slice(1)) {
    if (arg.startsWith(prefix)) {
      return arg.slice(prefix.length).trim() || null;
    }
  }
  return null;
}

const VERIFY_CAPTURE_PATH = getArgValue('--verify-capture=');
const VERIFY_FORM = getArgValue('--verify-form=');
const VERIFY_STATE = getArgValue('--verify-state=');
const VERIFY_QUOTA = getArgValue('--verify-quota=');
const VERIFY_MINI = process.argv.includes('--verify-mini');
const VERIFY_FULL = process.argv.includes('--verify-full');
const VERIFY_HOVER = process.argv.includes('--verify-hover');
const VERIFY_SCALE = getArgValue('--verify-scale=');
const MONITOR_PORT = Number(process.env.ANTIGRAVITY_MONITOR_PORT || 4599);

const FULL_W = 524;
const FULL_H = 442;
const MINI_W = 368;
const MINI_H = 344;
const MODAL_W = 524;
const MODAL_H = 660;

const DEFAULT_STATE = {
  theme: 'system',
  sound: false,
  speedMul: 1.0,
  affinity: 35,
  tokenPct: 85,
  tempPct: 22,
  mood: 'idle',
  sourceMode: FEED_DEV_LIVE ? 'codex' : 'auto',
  activeForm: FEED_DEV_LIVE ? 'codex' : 'antigravity',
  alwaysOnTop: true,
  autoExitWithAntigravity: true,
  miniMode: false,
  miniScale: 1.0,
  manualLockUntil: 0,
  quotaDismissal: null,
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
let miniScale = 1.0;
let isTopmost = true;
let miniDragOffset = null;
let dockedBounds = null;
let miniHitRects = [];
let miniForceInteractive = false;
let currentIgnoreMouse = false;
let miniHitPollTimer = null;

function setWindowIgnoreMouse(ignore) {
  if (!mainWin || mainWin.isDestroyed()) return;
  const next = Boolean(ignore);
  if (next === currentIgnoreMouse) return;
  const wasInteractive = !currentIgnoreMouse;
  currentIgnoreMouse = next;
  if (next) {
    mainWin.setIgnoreMouseEvents(true, { forward: true });
    if (wasInteractive && isMini && !isZeroG && !isModalOpen) {
      mainWin.webContents.send('hajimi:command', { type: 'mini-hit-leave' });
    }
  } else {
    mainWin.setIgnoreMouseEvents(false);
  }
}

function getFallbackMiniHitRects(winW, winH, scale = miniScale) {
  const wrap = Math.round(200 * normalizeMiniScale(scale));
  const left = (winW - wrap) / 2;
  const top = winH - 24 - wrap;
  const padX = Math.round(wrap * 0.08);
  const padTop = Math.round(wrap * 0.07);
  const padBottom = Math.round(wrap * 0.05);
  return [{
    left: Math.round(left + padX),
    top: Math.round(top + padTop),
    right: Math.round(left + wrap - padX),
    bottom: Math.round(top + wrap - padBottom),
  }];
}

function evaluateMiniClickThrough() {
  if (!mainWin || mainWin.isDestroyed() || VERIFY_CAPTURE_PATH) return;
  if (isZeroG) return;
  if (!isMini || isModalOpen) {
    setWindowIgnoreMouse(false);
    return;
  }
  if (!mainWin.isVisible()) return;
  if (miniDragOffset || miniForceInteractive) {
    setWindowIgnoreMouse(false);
    return;
  }
  const cb = mainWin.getContentBounds();
  const cursor = screen.getCursorScreenPoint();
  const lx = cursor.x - cb.x;
  const ly = cursor.y - cb.y;
  const rects = (Array.isArray(miniHitRects) && miniHitRects.length > 0)
    ? miniHitRects
    : getFallbackMiniHitRects(cb.width, cb.height, miniScale);
  const hit = rects.some((r) => lx >= r.left && lx <= r.right && ly >= r.top && ly <= r.bottom);
  setWindowIgnoreMouse(!hit);
}

function syncMiniHitPolling() {
  const shouldPoll = Boolean(
    isMini && !isZeroG && !isModalOpen && !VERIFY_CAPTURE_PATH
    && mainWin && !mainWin.isDestroyed() && mainWin.isVisible()
  );
  if (shouldPoll) {
    if (!miniHitPollTimer) {
      miniHitPollTimer = setInterval(evaluateMiniClickThrough, 32);
    }
    evaluateMiniClickThrough();
  } else {
    if (miniHitPollTimer) {
      clearInterval(miniHitPollTimer);
      miniHitPollTimer = null;
    }
    if (!isZeroG) setWindowIgnoreMouse(false);
  }
}

function normalizeMiniScale(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 1.0;
  return Math.round(Math.max(0.75, Math.min(1.4, n)) * 100) / 100;
}

function getMiniWindowSize(scale = miniScale) {
  const s = normalizeMiniScale(scale);
  const wrap = Math.round(200 * s);
  return {
    width: Math.max(MINI_W, wrap + 168),
    height: wrap + 144,
  };
}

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
let lastCodexMtime = 0;
let lastFormsSig = '';
let formsCheckTick = 0;
let liveSources = { antigravity: null, codex: null };
let lastControlMtime = 0;
let lastControlTs = APP_START_MS;
let liveWatchTimer = null;
let quotaWatchTimer = null;
let quotaFetchInFlight = false;
let latestQuota = VERIFY_QUOTA
  ? quotaState.createMockQuotaInfo(VERIFY_QUOTA)
  : quotaState.emptyQuotaInfo('starting');
let lastQuotaSig = '';
let hideNotified = false;

function readJsonSafe(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return fallback;
  }
}

function sleepSync(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // brief retry delay for Windows rename locks
  }
}

function writeBufferAtomic(filePath, buf) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, buf);
    let renamed = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        fs.renameSync(tmp, filePath);
        renamed = true;
        break;
      } catch (err) {
        if (err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES')) {
          sleepSync(25);
          continue;
        }
        break;
      }
    }
    if (!renamed) {
      fs.writeFileSync(filePath, buf);
    }
  } finally {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {}
  }
}

function writeJsonAtomic(filePath, data) {
  writeBufferAtomic(filePath, Buffer.from(JSON.stringify(data, null, 2), 'utf8'));
}

function loadPetState() {
  return { ...DEFAULT_STATE, ...readJsonSafe(PET_STATE_PATH, {}) };
}

function normalizeThemeMode(val) {
  return val === 'night' || val === 'pastel' || val === 'system' ? val : 'system';
}

function normalizeSourceMode(val) {
  return val === 'antigravity' || val === 'codex' || val === 'auto' ? val : 'auto';
}

function normalizeLivePayload(raw, defaultSource) {
  if (!raw || typeof raw !== 'object') return null;
  const source = typeof raw.source === 'string' && raw.source.trim()
    ? raw.source.trim().toLowerCase()
    : defaultSource;
  const form = typeof raw.form === 'string' && raw.form.trim()
    ? raw.form.trim().toLowerCase()
    : source;
  const updatedAt = typeof raw.updatedAt === 'number' && raw.updatedAt > 0
    ? raw.updatedAt
    : Date.now();
  return { ...raw, source, form, updatedAt };
}

function getLatestLiveState(sources, sourceMode = 'auto') {
  return arbiter.pickPreferredState(sources, sourceMode, Date.now());
}

function getSystemTheme() {
  return nativeTheme.shouldUseDarkColors ? 'night' : 'pastel';
}

function setThemeMode(mode) {
  const next = normalizeThemeMode(mode);
  savePetPatch({ theme: next });
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('hajimi:command', {
      type: 'theme-mode',
      value: next,
      systemTheme: getSystemTheme(),
    });
  }
  buildTrayMenu();
}

function setSourceMode(mode) {
  const next = normalizeSourceMode(mode);
  savePetPatch({ sourceMode: next });
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('hajimi:command', {
      type: 'source-mode',
      value: next,
    });
  }
  buildTrayMenu();
  return next;
}

function savePetPatch(patch) {
  if (VERIFY_CAPTURE_PATH) {
    return loadPetState();
  }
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
      'sourceMode',
      'activeForm',
      'alwaysOnTop',
      'autoExitWithAntigravity',
      'miniMode',
      'miniScale',
      'manualLockUntil',
      'quotaDismissal',
      'x',
      'y',
    ]) {
      if (patch[key] !== undefined) {
        if (key === 'theme') next[key] = normalizeThemeMode(patch[key]);
        else if (key === 'sourceMode') next[key] = normalizeSourceMode(patch[key]);
        else if (key === 'miniScale') next[key] = normalizeMiniScale(patch[key]);
        else next[key] = patch[key];
      }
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

function loadDirSpritesBase64(dirPath, filesMap) {
  const assets = {};
  const availableSlots = [];
  for (const [k, file] of Object.entries(filesMap || SPRITE_FILE_MAP)) {
    const fullPath = path.join(dirPath, file);
    try {
      const buf = fs.readFileSync(fullPath);
      assets[k] = `data:image/png;base64,${buf.toString('base64')}`;
      availableSlots.push(k);
    } catch {
      assets[k] = '';
    }
  }
  return { assets, availableSlots, nativeCount: availableSlots.length };
}

function loadSpritesBase64() {
  return loadDirSpritesBase64(SPRITES_DIR, SPRITE_FILE_MAP).assets;
}

function loadFormsBundle() {
  const agLoaded = loadDirSpritesBase64(SPRITES_DIR, SPRITE_FILE_MAP);
  const forms = {
    antigravity: {
      id: 'antigravity',
      source: 'antigravity',
      name: '星穹哈基米 (AG)',
      badge: '✦ AG',
      brandTitle: '✦ 哈基米 OS v3.4',
      miniLabel: '⠿ 哈基米',
      accent: '#FF4DA6',
      accentSecondary: '#A78BFA',
      accentGlow: 'rgba(255, 77, 166, 0.40)',
      stageTint: '',
      fallbackFilter: '',
      spritesDirPath: SPRITES_DIR,
      rawDirPath: path.join(path.dirname(SPRITES_DIR), 'raw'),
      files: { ...SPRITE_FILE_MAP },
      slots: Object.keys(SPRITE_FILE_MAP),
      allowedStates: Object.keys(SPRITE_FILE_MAP),
      speech: null,
      assets: agLoaded.assets,
      availableSlots: agLoaded.availableSlots,
      nativeCount: agLoaded.nativeCount,
    },
  };

  let subDirs = [];
  try {
    if (fs.existsSync(FORMS_DIR)) {
      subDirs = fs.readdirSync(FORMS_DIR, { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^[a-z0-9_-]+$/i.test(d.name))
        .map((d) => d.name.toLowerCase());
    }
  } catch {}

  if (!subDirs.includes('codex')) subDirs.push('codex');

  for (const dirId of subDirs) {
    if (dirId === 'antigravity') continue;
    const formDir = path.join(FORMS_DIR, dirId);
    const manifestPath = path.join(formDir, 'form.json');
    const rawMeta = readJsonSafe(manifestPath, {});
    const base = dirId === 'codex' ? DEFAULT_CODEX_FORM_META : {
      id: dirId,
      source: dirId,
      name: `${dirId} 形态`,
      badge: `⚡ ${dirId.toUpperCase()}`,
      brandTitle: `✦ 哈基米 · ${dirId.toUpperCase()}`,
      miniLabel: `⚡ ${dirId}`,
      accent: '#10B981',
      accentSecondary: '#38BDF8',
      accentGlow: 'rgba(16, 185, 129, 0.45)',
      stageTint: '',
      fallbackFilter: 'hue-rotate(152deg) saturate(1.22) brightness(1.06)',
      spritesDir: 'sprites_512',
      files: { ...SPRITE_FILE_MAP },
      slots: Object.keys(SPRITE_FILE_MAP),
      allowedStates: Object.keys(SPRITE_FILE_MAP),
      speech: null,
    };
    const declaredSlots = Array.isArray(rawMeta?.slots) && rawMeta.slots.length > 0
      ? rawMeta.slots
      : (Array.isArray(base.slots) && base.slots.length > 0 ? base.slots : Object.keys(SPRITE_FILE_MAP));
    const filesMap = {};
    for (const slotKey of declaredSlots) {
      if (rawMeta && rawMeta.files && typeof rawMeta.files[slotKey] === 'string') {
        filesMap[slotKey] = rawMeta.files[slotKey];
      } else if (base.files && typeof base.files[slotKey] === 'string') {
        filesMap[slotKey] = base.files[slotKey];
      } else if (SPRITE_FILE_MAP[slotKey]) {
        filesMap[slotKey] = SPRITE_FILE_MAP[slotKey];
      }
    }
    const spritesSubDir = (rawMeta && typeof rawMeta.spritesDir === 'string' && rawMeta.spritesDir.trim())
      ? rawMeta.spritesDir.trim()
      : 'sprites_512';
    const spritesDirPath = path.join(formDir, spritesSubDir);
    const loaded = loadDirSpritesBase64(spritesDirPath, filesMap);
    forms[dirId] = {
      ...base,
      ...(rawMeta && typeof rawMeta === 'object' ? rawMeta : {}),
      id: dirId,
      source: (rawMeta && typeof rawMeta.source === 'string' && rawMeta.source.trim()) ? rawMeta.source.trim().toLowerCase() : base.source,
      slots: declaredSlots,
      allowedStates: Array.isArray(rawMeta?.allowedStates) ? rawMeta.allowedStates : (base.allowedStates || declaredSlots),
      files: filesMap,
      spritesDir: spritesSubDir,
      spritesDirPath,
      rawDirPath: path.join(formDir, 'raw'),
      assets: loaded.assets,
      availableSlots: loaded.availableSlots,
      nativeCount: loaded.nativeCount,
    };
  }

  return forms;
}

function getFormsSignature() {
  const parts = [];
  try {
    const agTransformStat = fs.statSync(path.join(SPRITES_DIR, 'transform_sheet.png'));
    parts.push(`antigravity:s:transform_sheet.png:${agTransformStat.mtimeMs}:${agTransformStat.size}`);
  } catch {}
  try {
    if (!fs.existsSync(FORMS_DIR)) return parts.join('|');
    const dirs = fs.readdirSync(FORMS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    for (const d of dirs) {
      const formDir = path.join(FORMS_DIR, d);
      const manifestPath = path.join(formDir, 'form.json');
      try {
        const ms = fs.statSync(manifestPath);
        parts.push(`${d}:m:${ms.mtimeMs}:${ms.size}`);
      } catch {}
      const spDir = path.join(formDir, 'sprites_512');
      try {
        if (fs.existsSync(spDir)) {
          const files = fs.readdirSync(spDir).sort();
          for (const f of files) {
            try {
              const fsStat = fs.statSync(path.join(spDir, f));
              parts.push(`${d}:s:${f}:${fsStat.mtimeMs}:${fsStat.size}`);
            } catch {}
          }
        }
      } catch {}
    }
  } catch {}
  return parts.join('|');
}

function broadcastFormsUpdated() {
  const forms = loadFormsBundle();
  lastFormsSig = getFormsSignature();
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('hajimi:forms-updated', forms);
  }
  return forms;
}

function formatQuotaMenuLabel() {
  if (!latestQuota || !latestQuota.available) {
    return '🔋 AG 额度：未连接 Monitor (127.0.0.1:4599)';
  }
  const s5 = quotaState.formatQuotaPercent(latestQuota.fiveHourPct);
  const sw = quotaState.formatQuotaPercent(latestQuota.weeklyPct);
  const grp = latestQuota.shortGroupLabel ? ` · ${latestQuota.shortGroupLabel}` : '';
  const icon = latestQuota.isLow ? '⚠️' : '🔋';
  return `${icon} AG 额度：5h ${s5} · 周 ${sw}${grp}`;
}

function updateTrayTooltip() {
  if (!tray || tray.isDestroyed()) return;
  if (!latestQuota || !latestQuota.available) {
    tray.setToolTip('哈基米 · 星穹幻梦桌宠 v3.4');
    return;
  }
  const s5 = quotaState.formatQuotaPercent(latestQuota.fiveHourPct);
  const sw = quotaState.formatQuotaPercent(latestQuota.weeklyPct);
  const prefix = latestQuota.isLow ? '⚠️ 钱包空空 · ' : '';
  tray.setToolTip(`哈基米桌宠 · ${prefix}5h ${s5} · 周 ${sw}`);
}

function isQuotaAlertActiveForMenu(st) {
  if (!latestQuota || !latestQuota.available || !latestQuota.isLow) return false;
  const res = quotaState.reconcileQuotaAlert(st?.quotaDismissal, latestQuota);
  return Boolean(res.active);
}

function fetchAntigravityQuota(timeoutMs = 1800) {
  if (VERIFY_QUOTA) {
    return Promise.resolve(quotaState.createMockQuotaInfo(VERIFY_QUOTA));
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port: MONITOR_PORT,
        path: '/api/snapshot',
        headers: { Host: `127.0.0.1:${MONITOR_PORT}` },
        timeout: timeoutMs,
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          finish(quotaState.emptyQuotaInfo(`http-${res.statusCode}`));
          return;
        }
        const chunks = [];
        let total = 0;
        const maxBytes = 1024 * 1024;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > maxBytes) {
            res.destroy();
            finish(quotaState.emptyQuotaInfo('payload-too-large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            finish(quotaState.extractQuotaFromSnapshot(parsed?.snapshot ?? null, Date.now()));
          } catch {
            finish(quotaState.emptyQuotaInfo('parse-error'));
          }
        });
        res.on('error', () => finish(quotaState.emptyQuotaInfo('read-error')));
      },
    );
    req.on('timeout', () => {
      req.destroy();
      finish(quotaState.emptyQuotaInfo('timeout'));
    });
    req.on('error', () => finish(quotaState.emptyQuotaInfo('offline')));
  });
}

async function pollQuotaOnce({ forceSend = false, timeoutMs = 1800 } = {}) {
  if (quotaFetchInFlight && !forceSend) return latestQuota;
  quotaFetchInFlight = true;
  try {
    const next = await fetchAntigravityQuota(timeoutMs);
    latestQuota = next;
    const sig = quotaState.quotaSignature(next);
    if (forceSend || sig !== lastQuotaSig) {
      lastQuotaSig = sig;
      if (mainWin && !mainWin.isDestroyed()) {
        mainWin.webContents.send('hajimi:quota-state', latestQuota);
      }
      updateTrayTooltip();
      buildTrayMenu();
    }
    return latestQuota;
  } finally {
    quotaFetchInFlight = false;
  }
}

function startQuotaWatcher() {
  clearInterval(quotaWatchTimer);
  void pollQuotaOnce({ forceSend: false });
  if (VERIFY_QUOTA) return;
  quotaWatchTimer = setInterval(() => {
    if (!mainWin || mainWin.isDestroyed()) return;
    void pollQuotaOnce({ forceSend: false });
  }, 5000);
}

function buildTrayMenu() {
  if (!tray) return;
  const st = loadPetState();
  const mode = normalizeThemeMode(st.theme);
  const srcMode = normalizeSourceMode(st.sourceMode);
  const sys = getSystemTheme();
  const menu = Menu.buildFromTemplate([
    {
      label: formatQuotaMenuLabel(),
      enabled: false,
    },
    { type: 'separator' },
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
      label: '形态与状态源',
      submenu: [
        {
          label: '🔄 自动联动（同时工作时优先 AG）',
          type: 'radio',
          checked: srcMode === 'auto',
          click: () => setSourceMode('auto'),
        },
        {
          label: '✦ 锁定 Antigravity 形态',
          type: 'radio',
          checked: srcMode === 'antigravity',
          click: () => setSourceMode('antigravity'),
        },
        {
          label: '⚡ 锁定 Codex 形态',
          type: 'radio',
          checked: srcMode === 'codex',
          click: () => setSourceMode('codex'),
        },
        {
          label: '🪄 播放换装变身动作',
          click: () => {
            if (mainWin && !mainWin.isDestroyed()) {
              mainWin.webContents.send('hajimi:command', { type: 'trigger-transform' });
            }
          },
        },
        { type: 'separator' },
        {
          label: '↻ 重新加载形态素材',
          click: () => {
            broadcastFormsUpdated();
            if (mainWin && !mainWin.isDestroyed()) {
              mainWin.webContents.send('hajimi:command', { type: 'toast', value: '↻ 已重新加载形态素材' });
            }
          },
        },
      ],
    },
    {
      label: '外观皮肤',
      submenu: [
        {
          label: `跟随系统（当前：${sys === 'night' ? '深色' : '浅色'}）`,
          type: 'radio',
          checked: mode === 'system',
          click: () => setThemeMode('system'),
        },
        {
          label: '🌙 深色星夜',
          type: 'radio',
          checked: mode === 'night',
          click: () => setThemeMode('night'),
        },
        {
          label: '🌸 浅色樱紫',
          type: 'radio',
          checked: mode === 'pastel',
          click: () => setThemeMode('pastel'),
        },
      ],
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
  clearInterval(quotaWatchTimer);
  clearInterval(miniHitPollTimer);
  miniHitPollTimer = null;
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
  const miniSize = getMiniWindowSize(miniScale);
  const targetW = nextMini ? miniSize.width : FULL_W;
  const targetH = nextMini ? miniSize.height : FULL_H;
  const clamped = clampToWorkArea(b.x, anchorBottom - targetH, targetW, targetH);
  isMini = nextMini;
  miniHitRects = [];
  miniForceInteractive = false;
  setBoundsSafe(mainWin, { x: clamped.x, y: clamped.y, width: targetW, height: targetH });
  if (isTopmost) applyTopmost(mainWin, true);
  syncMiniHitPolling();
  savePetPatch({ miniMode: isMini, x: clamped.x, y: clamped.y });
  buildTrayMenu();
  return isMini;
}

function setMiniScale(scale) {
  const next = normalizeMiniScale(scale);
  if (!mainWin || mainWin.isDestroyed() || !isMini || isZeroG || isModalOpen || miniDragOffset || feedingFiles) {
    return miniScale;
  }
  if (next === miniScale) return miniScale;
  const b = mainWin.getBounds();
  const centerX = b.x + b.width / 2;
  const anchorBottom = b.y + b.height;
  miniScale = next;
  miniHitRects = [];
  const size = getMiniWindowSize(miniScale);
  const clamped = clampToWorkArea(centerX - size.width / 2, anchorBottom - size.height, size.width, size.height);
  setBoundsSafe(mainWin, { x: clamped.x, y: clamped.y, width: size.width, height: size.height });
  if (isTopmost) applyTopmost(mainWin, true);
  evaluateMiniClickThrough();
  savePetPatch({ miniScale, x: clamped.x, y: clamped.y });
  return miniScale;
}

function sendCommand(cmd) {
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('hajimi:command', cmd);
  }
}

function showMiniContextMenu() {
  if (!mainWin || mainWin.isDestroyed()) return;
  const st = loadPetState();
  const srcMode = normalizeSourceMode(st.sourceMode);
  const sizePresets = [
    { label: '0.75x (迷你)', value: 0.75 },
    { label: '1.00x (默认)', value: 1.0 },
    { label: '1.20x (稍大)', value: 1.2 },
    { label: '1.40x (超大)', value: 1.4 },
  ];
  const alertActive = isQuotaAlertActiveForMenu(st);
  const fishLabel = alertActive
    ? '🐟 喂鲷鱼烧（解除钱包空空状态）'
    : (latestQuota && latestQuota.available ? '🐟 喂鲷鱼烧（互动投喂）' : '🐟 喂鲷鱼烧 (+35% Token)');
  const menu = Menu.buildFromTemplate([
    { label: formatQuotaMenuLabel(), enabled: false },
    { type: 'separator' },
    { label: fishLabel, click: () => sendCommand({ type: 'toy', value: 'fish' }) },
    { label: '🪙 喂星币 (+50% Token)', click: () => sendCommand({ type: 'toy', value: 'coin' }) },
    { label: '❄️ 散热扇降温', click: () => sendCommand({ type: 'toy', value: 'cool' }) },
    { label: '⚡ 超频咖啡', click: () => sendCommand({ type: 'toy', value: 'overclock' }) },
    { type: 'separator' },
    { label: '🪄 换装变身 (AG ↔ Codex)', click: () => sendCommand({ type: 'trigger-transform' }) },
    { label: '🪐 全屏反重力漫游', click: () => sendCommand({ type: 'zerog', value: true }) },
    {
      label: '形态与状态源',
      submenu: [
        {
          label: '🔄 自动联动（同时工作时优先 AG）',
          type: 'radio',
          checked: srcMode === 'auto',
          click: () => setSourceMode('auto'),
        },
        {
          label: '✦ 锁定 Antigravity 形态',
          type: 'radio',
          checked: srcMode === 'antigravity',
          click: () => setSourceMode('antigravity'),
        },
        {
          label: '⚡ 锁定 Codex 形态',
          type: 'radio',
          checked: srcMode === 'codex',
          click: () => setSourceMode('codex'),
        },
      ],
    },
    { type: 'separator' },
    {
      label: '🔍 小宠大小',
      submenu: sizePresets.map((p) => ({
        label: p.label,
        type: 'radio',
        checked: Math.abs(miniScale - p.value) < 0.04,
        click: () => {
          const actual = setMiniScale(p.value);
          sendCommand({ type: 'mini-scale', value: actual });
        },
      })),
    },
    {
      label: '🔊 8-bit 音效',
      type: 'checkbox',
      checked: Boolean(st.sound),
      click: () => sendCommand({ type: 'toggle-sfx' }),
    },
    {
      label: '📌 始终置顶',
      type: 'checkbox',
      checked: isTopmost,
      click: (item) => setTopmost(item.checked),
    },
    { type: 'separator' },
    {
      label: '⬆️ 展开完整面板',
      click: () => {
        setMiniMode(false);
        sendCommand({ type: 'mini', value: false });
      },
    },
    { label: '📍 归位左下角', click: () => resetPosition() },
    {
      label: '🙈 隐藏到托盘',
      click: () => {
        if (mainWin && !mainWin.isDestroyed()) mainWin.hide();
        buildTrayMenu();
      },
    },
  ]);
  menu.popup({ window: mainWin });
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
    setBoundsSafe(mainWin, { x: clamped.x, y: clamped.y, width: MODAL_W, height: MODAL_H });
  } else {
    isModalOpen = false;
    miniHitRects = [];
    const miniSize = getMiniWindowSize(miniScale);
    const restore = dockedBounds || {
      x: b.x,
      y: b.y + b.height - (isMini ? miniSize.height : FULL_H),
      width: isMini ? miniSize.width : FULL_W,
      height: isMini ? miniSize.height : FULL_H,
    };
    const clamped = clampToWorkArea(restore.x, restore.y, restore.width, restore.height);
    setBoundsSafe(mainWin, { x: clamped.x, y: clamped.y, width: restore.width, height: restore.height });
  }
  if (isTopmost) applyTopmost(mainWin, true);
  syncMiniHitPolling();
}

function setBoundsSafe(win, bounds) {
  if (!win || win.isDestroyed()) return;
  const wasResizable = win.isResizable();
  if (!wasResizable) win.setResizable(true);
  win.setBounds(bounds, false);
  if (!wasResizable) win.setResizable(false);
}

function setZeroG(active) {
  if (!mainWin) return { active: false };
  const next = Boolean(active);
  if (next === isZeroG) return { active: isZeroG };

  if (next) {
    dockedBounds = mainWin.getBounds();
    isModalOpen = false;
    isZeroG = true;
    syncMiniHitPolling();
    const disp = screen.getDisplayMatching(dockedBounds) || screen.getPrimaryDisplay();
    const wa = disp.workArea;
    setBoundsSafe(mainWin, { x: wa.x, y: wa.y, width: wa.width, height: wa.height });
    setWindowIgnoreMouse(true);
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
    miniHitRects = [];
    setWindowIgnoreMouse(false);
    const miniSize = getMiniWindowSize(miniScale);
    const restore = dockedBounds || {
      ...getDefaultDockedPos(isMini ? miniSize.width : FULL_W, isMini ? miniSize.height : FULL_H),
      width: isMini ? miniSize.width : FULL_W,
      height: isMini ? miniSize.height : FULL_H,
    };
    const clamped = clampToWorkArea(restore.x, restore.y, restore.width, restore.height);
    setBoundsSafe(mainWin, { x: clamped.x, y: clamped.y, width: restore.width, height: restore.height });
    if (isTopmost) applyTopmost(mainWin, true);
    syncMiniHitPolling();
    return { active: false };
  }
}

function resetPosition() {
  if (!mainWin) return;
  if (isZeroG) setZeroG(false);
  isModalOpen = false;
  miniHitRects = [];
  const miniSize = getMiniWindowSize(miniScale);
  const w = isMini ? miniSize.width : FULL_W;
  const h = isMini ? miniSize.height : FULL_H;
  const pos = getDefaultDockedPos(w, h);
  setBoundsSafe(mainWin, { x: pos.x, y: pos.y, width: w, height: h });
  if (!mainWin.isVisible()) mainWin.show();
  mainWin.focus();
  syncMiniHitPolling();
  savePetPatch({ x: pos.x, y: pos.y });
  buildTrayMenu();
}

function startLiveStateWatcher() {
  clearInterval(liveWatchTimer);
  try {
    const stat = fs.statSync(LIVE_STATE_PATH);
    lastLiveMtime = stat.mtimeMs;
    liveSources.antigravity = normalizeLivePayload(readJsonSafe(LIVE_STATE_PATH, null), 'antigravity');
  } catch {
    lastLiveMtime = 0;
  }
  try {
    const cxStat = fs.statSync(CODEX_LIVE_STATE_PATH);
    lastCodexMtime = cxStat.mtimeMs;
    liveSources.codex = normalizeLivePayload(readJsonSafe(CODEX_LIVE_STATE_PATH, null), 'codex');
  } catch {
    lastCodexMtime = 0;
  }
  // A quit signal may arrive while the window is still initializing.
  // Its timestamp is checked against APP_START_MS when it is first read.
  lastControlMtime = 0;
  lastFormsSig = getFormsSignature();
  formsCheckTick = 0;

  liveWatchTimer = setInterval(() => {
    if (!mainWin || mainWin.isDestroyed()) return;

    fs.stat(LIVE_STATE_PATH, (err, stat) => {
      if (err || !stat) return;
      if (stat.mtimeMs !== lastLiveMtime) {
        lastLiveMtime = stat.mtimeMs;
        const data = normalizeLivePayload(readJsonSafe(LIVE_STATE_PATH, null), 'antigravity');
        if (data && mainWin && !mainWin.isDestroyed()) {
          liveSources.antigravity = data;
          mainWin.webContents.send('hajimi:live-state', { ...data, sources: { ...liveSources } });
        }
      }
    });

    fs.stat(CODEX_LIVE_STATE_PATH, (err, stat) => {
      if (err || !stat) return;
      if (stat.mtimeMs !== lastCodexMtime) {
        lastCodexMtime = stat.mtimeMs;
        const data = normalizeLivePayload(readJsonSafe(CODEX_LIVE_STATE_PATH, null), 'codex');
        if (data && mainWin && !mainWin.isDestroyed()) {
          liveSources.codex = data;
          mainWin.webContents.send('hajimi:live-state', { ...data, sources: { ...liveSources } });
        }
      }
    });

    formsCheckTick++;
    if (formsCheckTick >= 3) {
      formsCheckTick = 0;
      const nextSig = getFormsSignature();
      if (nextSig !== lastFormsSig) {
        lastFormsSig = nextSig;
        appendLog('forms directory change detected; hot-reloading forms');
        broadcastFormsUpdated();
      }
    }

    fs.stat(CONTROL_PATH, (err, stat) => {
      if (err || !stat) return;
      if (stat.mtimeMs !== lastControlMtime) {
        const ctrl = readJsonSafe(CONTROL_PATH, null);
        if (!ctrl) return;
        lastControlMtime = stat.mtimeMs;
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
  miniScale = VERIFY_SCALE ? normalizeMiniScale(VERIFY_SCALE) : normalizeMiniScale(saved.miniScale);
  isTopmost = saved.alwaysOnTop !== false;
  const miniSize = getMiniWindowSize(miniScale);
  const w = isMini ? miniSize.width : FULL_W;
  const h = isMini ? miniSize.height : FULL_H;
  const wa = screen.getPrimaryDisplay().workArea;
  const def = FEED_ISOLATED ? { x: wa.x + 32, y: wa.y + Math.round((wa.height - h) / 2) } : getDefaultDockedPos(w, h);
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
    title: FEED_ISOLATED ? '哈基米 · 文件投喂独立测试' : undefined,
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
    syncMiniHitPolling();
  });
  mainWin.on('show', () => {
    if (isTopmost && mainWin && !mainWin.isDestroyed()) applyTopmost(mainWin, true);
    syncMiniHitPolling();
  });
  mainWin.on('hide', () => {
    syncMiniHitPolling();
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
    updateTrayTooltip();
    tray.on('click', () => toggleVisibility());
    buildTrayMenu();
  } catch (err) {
    console.warn('[hajimi] tray init skipped:', err.message);
  }
}

let feedingFiles = false;
let previewDraftWindow = null;
function showPreviewDraft(result) {
  if (!previewDraftWindow || previewDraftWindow.isDestroyed()) {
    previewDraftWindow = new BrowserWindow({ width: 580, height: 320, title: '哈基米 · 新聊天草稿预览', webPreferences: { contextIsolation: true, nodeIntegration: false } });
  }
  const escape = (value) => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const agent = result.source === 'codex' ? 'Codex' : 'Antigravity';
  const html = `<!doctype html><meta charset="utf-8"><style>body{font:15px 'Microsoft YaHei',sans-serif;background:#171826;color:#f4ecff;padding:22px}h2{font-size:18px}p{color:#c8bddb}textarea{box-sizing:border-box;width:100%;height:116px;border:1px solid #a47bb0;border-radius:12px;background:#222337;color:#f8f1ff;padding:12px;font:13px Consolas,monospace;resize:none}</style><h2>新聊天 · ${agent}（独立预览）</h2><p>哈基米刚叼来的文件路径，等待确认发出。</p><textarea readonly>${escape(result.draft)}</textarea>`;
  previewDraftWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  previewDraftWindow.showInactive();
}

ipcMain.handle('hajimi:feed-files', async (event, files, source) => {
  if (!mainWin || event.sender !== mainWin.webContents || feedingFiles) return { ok: false };
  if (!['antigravity', 'codex'].includes(source)) return { ok: false };
  feedingFiles = true;
  try {
    const result = await feedFiles(files, source, { preview: FEED_PREVIEW });
    if (result.preview) showPreviewDraft(result);
    return result;
  } catch (error) {
    appendLog(`[file-feed] ${error.message}`);
    return { ok: false, error: error.message };
  } finally { feedingFiles = false; }
});

ipcMain.handle('hajimi:get-bootstrap', async () => {
  const petState = loadPetState();
  const ag = normalizeLivePayload(readJsonSafe(LIVE_STATE_PATH, null), 'antigravity');
  const cx = normalizeLivePayload(readJsonSafe(CODEX_LIVE_STATE_PATH, null), 'codex');
  liveSources = { antigravity: ag, codex: cx };
  const forms = loadFormsBundle();
  if (!VERIFY_QUOTA && (!latestQuota || latestQuota.reason === 'starting')) {
    latestQuota = await fetchAntigravityQuota(900);
    lastQuotaSig = quotaState.quotaSignature(latestQuota);
    updateTrayTooltip();
    buildTrayMenu();
  }
  return {
    petState: {
      ...petState,
      theme: normalizeThemeMode(petState.theme),
      sourceMode: normalizeSourceMode(petState.sourceMode),
    },
    systemTheme: getSystemTheme(),
    liveState: getLatestLiveState(liveSources, normalizeSourceMode(petState.sourceMode)),
    liveSources,
    quotaState: latestQuota,
    assets: forms.antigravity.assets,
    forms,
    verifyForm: VERIFY_FORM || null,
    verifyState: VERIFY_STATE || null,
    verifyQuota: VERIFY_QUOTA || null,
    verifyHover: VERIFY_HOVER,
    alwaysOnTop: petState.alwaysOnTop !== false,
    miniMode: isMini,
    miniScale,
  };
});

ipcMain.handle('hajimi:refresh-quota', async () => pollQuotaOnce({ forceSend: true }));

ipcMain.handle('hajimi:save-state', (_e, patch) => {
  const saved = savePetPatch(patch);
  if (patch && (patch.theme !== undefined || patch.sourceMode !== undefined || patch.quotaDismissal !== undefined)) buildTrayMenu();
  return saved;
});
ipcMain.handle('hajimi:set-source-mode', (_e, mode) => setSourceMode(mode));
ipcMain.handle('hajimi:reload-forms', () => broadcastFormsUpdated());
ipcMain.handle('hajimi:save-form-sprite', (_e, payload) => {
  const formId = String(payload?.formId || '').trim().toLowerCase();
  const slot = String(payload?.slot || '').trim();
  const dataUrl = String(payload?.dataUrl || '');
  if (!/^[a-z0-9_-]+$/.test(formId) || (formId === 'antigravity' && slot !== 'transform')) {
    return { ok: false, error: 'Unsupported or protected formId' };
  }
  if (!Object.prototype.hasOwnProperty.call(SPRITE_FILE_MAP, slot)) {
    return { ok: false, error: 'Invalid sprite slot' };
  }
  if (formId !== 'antigravity') {
    const fm = readJsonSafe(path.join(FORMS_DIR, formId, 'form.json'), {});
    const allowedSlots = Array.isArray(fm?.slots) ? fm.slots : null;
    if (allowedSlots && !allowedSlots.includes(slot)) {
      return { ok: false, error: `Slot ${slot} is not enabled for form ${formId}` };
    }
  }
  const m = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (!m) {
    return { ok: false, error: 'Expected PNG base64 data URL' };
  }
  let targetPath;
  if (formId === 'antigravity') {
    targetPath = path.join(SPRITES_DIR, SPRITE_FILE_MAP.transform);
  } else {
    const formDir = path.join(FORMS_DIR, formId);
    const manifest = readJsonSafe(path.join(formDir, 'form.json'), {});
    const spritesSubDir = (manifest && typeof manifest.spritesDir === 'string' && manifest.spritesDir.trim())
      ? manifest.spritesDir.trim()
      : 'sprites_512';
    const fileName = (manifest && manifest.files && typeof manifest.files[slot] === 'string')
      ? manifest.files[slot]
      : SPRITE_FILE_MAP[slot];
    targetPath = path.join(formDir, spritesSubDir, path.basename(fileName));
  }
  try {
    writeBufferAtomic(targetPath, Buffer.from(m[1], 'base64'));
    broadcastFormsUpdated();
    appendLog(`saved form sprite ${formId}/${slot} -> ${targetPath}`);
    return { ok: true, filePath: targetPath };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});
ipcMain.handle('hajimi:set-topmost', (_e, flag) => { setTopmost(flag); return loadPetState().alwaysOnTop !== false; });
ipcMain.handle('hajimi:set-mini', (_e, flag) => setMiniMode(flag));
ipcMain.handle('hajimi:set-mini-scale', (_e, scale) => setMiniScale(scale));
ipcMain.handle('hajimi:show-mini-menu', () => { showMiniContextMenu(); return true; });
ipcMain.on('hajimi:drag-mini', (event, phase, offset) => {
  if (!mainWin || mainWin.isDestroyed() || event.sender !== mainWin.webContents) return;
  if (phase === 'end') {
    if (miniDragOffset && isMini && !isZeroG && !isModalOpen) {
      const b = mainWin.getBounds();
      const pos = clampToWorkArea(b.x, b.y, b.width, b.height);
      mainWin.setPosition(pos.x, pos.y);
      savePetPatch(pos);
    }
    miniDragOffset = null;
    evaluateMiniClickThrough();
    return;
  }
  if (!isMini || isZeroG || isModalOpen) return;
  if (phase === 'start') {
    if (!Number.isFinite(offset?.x) || !Number.isFinite(offset?.y)) return;
    miniDragOffset = offset;
    setWindowIgnoreMouse(false);
  }
  if ((phase === 'start' || phase === 'move') && miniDragOffset) {
    const cursor = screen.getCursorScreenPoint();
    mainWin.setPosition(Math.round(cursor.x - miniDragOffset.x), Math.round(cursor.y - miniDragOffset.y));
  }
});
ipcMain.handle('hajimi:set-modal', (_e, open) => { setModalExpanded(open); return true; });
ipcMain.handle('hajimi:set-zerog', (_e, active) => setZeroG(active));
ipcMain.on('hajimi:set-click-through', (event, ignore) => {
  if (!mainWin || mainWin.isDestroyed() || event.sender !== mainWin.webContents) return;
  if (isZeroG) {
    setWindowIgnoreMouse(Boolean(ignore));
    return;
  }
  if (isMini && !isModalOpen && !miniDragOffset && !miniForceInteractive) {
    setWindowIgnoreMouse(Boolean(ignore));
  }
});
ipcMain.on('hajimi:set-mini-hit-region', (event, payload) => {
  if (!mainWin || mainWin.isDestroyed() || event.sender !== mainWin.webContents) return;
  const rects = Array.isArray(payload?.rects)
    ? payload.rects.filter((r) => (
      r && Number.isFinite(r.left) && Number.isFinite(r.top)
      && Number.isFinite(r.right) && Number.isFinite(r.bottom)
      && r.right > r.left && r.bottom > r.top
    ))
    : [];
  miniHitRects = rects;
  miniForceInteractive = Boolean(payload?.forceInteractive);
  evaluateMiniClickThrough();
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

const gotLock = VERIFY_CAPTURE_PATH ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  if (!VERIFY_CAPTURE_PATH) {
    app.on('second-instance', () => {
      if (mainWin) {
        if (!mainWin.isVisible()) mainWin.show();
        if (mainWin.isMinimized()) mainWin.restore();
        mainWin.focus();
        buildTrayMenu();
      }
    });
  }

  app.whenReady().then(() => {
    createWindow();
    if (!VERIFY_CAPTURE_PATH) {
      createTray();
      if (!FEED_ISOLATED) {
        startLiveStateWatcher();
        startQuotaWatcher();
      }
    }
    nativeTheme.on('updated', () => {
      const sys = getSystemTheme();
      if (mainWin && !mainWin.isDestroyed()) {
        mainWin.webContents.send('hajimi:command', { type: 'system-theme', value: sys });
      }
      buildTrayMenu();
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    clearInterval(liveWatchTimer);
    clearInterval(quotaWatchTimer);
    clearInterval(miniHitPollTimer);
    miniHitPollTimer = null;
    try {
      if (tray && !tray.isDestroyed()) tray.destroy();
    } catch {}
    tray = null;
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
