import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

/* =========================================================================
   1. 核心常量与数据结构（完全还原 v3.0 Q版像素贴纸风参考实现）
   ========================================================================= */
const STATE_KEYS = ['idle', 'typing', 'overload', 'tokenOut'];
const STATE_LABELS = {
  idle: '待机 (Idle)',
  typing: '敲代码 (Typing)',
  overload: '过载 (Overload)',
  tokenOut: '断粮 (Token Out)',
};
const BASE_FPS = { idle: 3.8, typing: 6.5, overload: 10.5, tokenOut: 4.5 };
const PRELOADED_ASSETS = window.__HAJIMI_ASSETS__ || {};

const SPRITE_BANK = {
  idle: { frames: [], rawDataUrl: null, is2x2: true, isCustom: false, isPreloaded: false },
  typing: { frames: [], rawDataUrl: null, is2x2: true, isCustom: false, isPreloaded: false },
  overload: { frames: [], rawDataUrl: null, is2x2: true, isCustom: false, isPreloaded: false },
  tokenOut: { frames: [], rawDataUrl: null, is2x2: true, isCustom: false, isPreloaded: false },
};

let speedMultiplier = 1.0;

// MCP App bridge state
const isStandalone = Boolean(window.__HAJIMI_STANDALONE__);
const app = isStandalone ? null : new App({ name: '哈基米桌宠', version: '3.0.0' }, {});
let canSendToHost = false;
let sendToHostEnabled = false;
let hostConnected = false;
let hostTheme = null;
let themeOverride = null; // null = follow host | 'pastel' | 'night'
let pollInFlight = false;
let saveTimer = null;
let manualLockUntil = 0;
let liveEvent = null;
let liveUpdatedAt = 0;

/* =========================================================================
   2. 图像切片 + 透明/白底/黑底自动抠图 + 底部居中防抖对齐 + 智能分类
   ========================================================================= */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

function detectIs2x2Grid(img) {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, s, s);
  const d = ctx.getImageData(0, 0, s, s).data;

  // Check corners to determine background color type
  const corners = [0, (s - 1) * 4, ((s - 1) * s) * 4, (s * s - 1) * 4];
  const allTrans = corners.every((i) => d[i + 3] < 25);
  const allWhite = !allTrans && corners.every((i) => d[i] > 230 && d[i + 1] > 230 && d[i + 2] > 230);
  const allBlack = !allTrans && !allWhite && corners.every((i) => d[i] < 45 && d[i + 1] < 45 && d[i + 2] < 45);

  const isBlank = (x, y) => {
    const p = (y * s + x) * 4;
    if (d[p + 3] < 25) return true;
    if (allWhite && d[p] > 232 && d[p + 1] > 232 && d[p + 2] > 232) return true;
    if (allBlack && d[p] < 45 && d[p + 1] < 45 && d[p + 2] < 45) return true;
    return false;
  };

  let hBlank = 0;
  let vBlank = 0;
  const mid = s >> 1;
  for (let i = 4; i < s - 4; i++) {
    if (isBlank(i, mid) || isBlank(i, mid - 1) || isBlank(i, mid + 1)) hBlank++;
    if (isBlank(mid, i) || isBlank(mid - 1, i) || isBlank(mid + 1, i)) vBlank++;
  }
  const total = s - 8;
  return hBlank / total > 0.72 && vBlank / total > 0.72;
}

function removeOuterBgAndGetBBox(sourceCanvas) {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const corners = [0, (w - 1) * 4, ((h - 1) * w) * 4, (w * h - 1) * 4];
  const alreadyTransparent = corners.every((i) => d[i + 3] < 20);

  if (!alreadyTransparent) {
    const isWhite = (i) => d[i] > 232 && d[i + 1] > 232 && d[i + 2] > 232 && (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])) < 30;
    const isBlack = (i) => d[i] < 45 && d[i + 1] < 45 && d[i + 2] < 45;
    let bgMode = null;
    if (corners.every(isWhite)) bgMode = 'white';
    else if (corners.every(isBlack)) bgMode = 'black';

    if (bgMode) {
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;

      const matchesBg = (idx) => {
        const p = idx * 4;
        if (d[p + 3] < 20) return true;
        if (bgMode === 'white') return d[p] > 234 && d[p + 1] > 234 && d[p + 2] > 234;
        return d[p] < 45 && d[p + 1] < 45 && d[p + 2] < 45;
      };
      const enq = (x, y) => {
        const idx = y * w + x;
        if (!visited[idx] && matchesBg(idx)) {
          visited[idx] = 1;
          queue[tail++] = idx;
        }
      };

      for (let x = 0; x < w; x++) { enq(x, 0); enq(x, h - 1); }
      for (let y = 0; y < h; y++) { enq(0, y); enq(w - 1, y); }

      while (head < tail) {
        const idx = queue[head++];
        d[idx * 4 + 3] = 0;
        const x = idx % w;
        const y = (idx - x) / w;
        if (x > 0) enq(x - 1, y);
        if (x < w - 1) enq(x + 1, y);
        if (y > 0) enq(x, y - 1);
        if (y < h - 1) enq(x, y + 1);
      }

      // Black-bg enclosed pure-black hole removal
      if (bgMode === 'black') {
        const seen = new Uint8Array(w * h);
        const comp = [];
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const start = y * w + x;
            if (visited[start] || seen[start] || !matchesBg(start)) continue;
            comp.length = 0;
            let hasPureBlack = false;
            let ch = 0;
            seen[start] = 1;
            comp.push(start);
            while (ch < comp.length) {
              const cur = comp[ch++];
              const p = cur * 4;
              if (d[p] < 18 && d[p + 1] < 18 && d[p + 2] < 18) hasPureBlack = true;
              const cx = cur % w;
              const cy = (cur - cx) / w;
              if (cx > 0 && !visited[cur - 1] && !seen[cur - 1] && matchesBg(cur - 1)) { seen[cur - 1] = 1; comp.push(cur - 1); }
              if (cx < w - 1 && !visited[cur + 1] && !seen[cur + 1] && matchesBg(cur + 1)) { seen[cur + 1] = 1; comp.push(cur + 1); }
              if (cy > 0 && !visited[cur - w] && !seen[cur - w] && matchesBg(cur - w)) { seen[cur - w] = 1; comp.push(cur - w); }
              if (cy < h - 1 && !visited[cur + w] && !seen[cur + w] && matchesBg(cur + w)) { seen[cur + w] = 1; comp.push(cur + w); }
            }
            if (hasPureBlack) {
              for (let i = 0; i < comp.length; i++) d[comp[i] * 4 + 3] = 0;
            }
          }
        }
      }

      // 1px anti-alias matte cleanup
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const idx = y * w + x;
          if (visited[idx]) continue;
          if (visited[idx - 1] || visited[idx + 1] || visited[idx - w] || visited[idx + w]) {
            const p = idx * 4;
            if (bgMode === 'white' && d[p] + d[p + 1] + d[p + 2] > 640) {
              d[p + 3] = Math.round(d[p + 3] * 0.25);
            } else if (bgMode === 'black' && (Math.max(d[p], d[p + 1], d[p + 2]) - Math.min(d[p], d[p + 1], d[p + 2])) < 28) {
              const avg = (d[p] + d[p + 1] + d[p + 2]) / 3;
              if (avg < 70) d[p + 3] = 0;
              else if (avg < 235) {
                d[p] = 255; d[p + 1] = 255; d[p + 2] = 255;
                d[p + 3] = Math.min(255, Math.round((avg / 235) * 255));
              }
            }
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
    }
  }

  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 28) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const valid = maxX > minX && maxY > minY;
  return {
    canvas: sourceCanvas,
    bbox: valid ? { minX, minY, w: maxX - minX + 1, h: maxY - minY + 1 } : { minX: 0, minY: 0, w, h },
  };
}

function scoreFrameFeatures(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  let ovHit = 0, ovTot = 0;
  let tyHit = 0, tyTot = 0;
  let idHit = 0, idTot = 0;
  let toHit = 0, toTot = 0;

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const p = (y * w + x) * 4;
      const r = d[p], g = d[p + 1], b = d[p + 2], a = d[p + 3];
      if (a < 30) continue;

      if (ny >= 0.02 && ny <= 0.34 && nx >= 0.16 && nx <= 0.84) {
        ovTot++;
        if (r > 185 && g < 115 && b < 115) ovHit++;
      }
      if (ny >= 0.62 && ny <= 0.96 && nx >= 0.22 && nx <= 0.78) {
        tyTot++;
        if (r >= 28 && r <= 122 && g >= 22 && g <= 112 && b >= 58 && b <= 165 && b > r + 10) tyHit++;
      }
      if (nx >= 0.05 && nx <= 0.32 && ny >= 0.20 && ny <= 0.50) {
        idTot++;
        if (r > 195 && g > 140 && b < 115) idHit++;
      }
      if (ny >= 0.34 && ny <= 0.58 && nx >= 0.24 && nx <= 0.76) {
        toTot++;
        if (b > 175 && g > 170 && r < 180 && b > r + 15) toHit++;
      }
    }
  }
  return {
    overload: ovTot ? ovHit / ovTot : 0,
    typing: tyTot ? tyHit / tyTot : 0,
    idle: idTot ? idHit / idTot : 0,
    tokenOut: toTot ? toHit / toTot : 0,
  };
}

function sliceAndAlignSpriteSheet(img, force2x2 = null) {
  const is2x2 = force2x2 !== null ? force2x2 : detectIs2x2Grid(img);
  const rawSlices = [];

  if (is2x2) {
    const halfW = Math.floor(img.width / 2);
    const halfH = Math.floor(img.height / 2);
    const scale = Math.min(1, 320 / Math.max(halfW, halfH));
    const qw = Math.max(1, Math.round(halfW * scale));
    const qh = Math.max(1, Math.round(halfH * scale));
    const coords = [[0, 0], [halfW, 0], [0, halfH], [halfW, halfH]];
    for (const [sx, sy] of coords) {
      const c = document.createElement('canvas');
      c.width = qw;
      c.height = qh;
      c.getContext('2d').drawImage(img, sx, sy, halfW, halfH, 0, 0, qw, qh);
      rawSlices.push(removeOuterBgAndGetBBox(c));
    }
  } else {
    const scale = Math.min(1, 320 / Math.max(img.width, img.height));
    const qw = Math.max(1, Math.round(img.width * scale));
    const qh = Math.max(1, Math.round(img.height * scale));
    const c = document.createElement('canvas');
    c.width = qw;
    c.height = qh;
    c.getContext('2d').drawImage(img, 0, 0, qw, qh);
    rawSlices.push(removeOuterBgAndGetBBox(c));
  }

  const maxBW = Math.max(...rawSlices.map((s) => s.bbox.w));
  const maxBH = Math.max(...rawSlices.map((s) => s.bbox.h));
  const outSize = 256;
  const pad = 16;
  const uniformScale = Math.min((outSize - pad * 2) / maxBW, (outSize - pad * 2) / maxBH);

  const alignedFrames = rawSlices.map(({ canvas, bbox }) => {
    const out = document.createElement('canvas');
    out.width = outSize;
    out.height = outSize;
    const dw = Math.round(bbox.w * uniformScale);
    const dh = Math.round(bbox.h * uniformScale);
    const dx = Math.round((outSize - dw) / 2);
    const dy = Math.round(outSize - pad - dh);
    out.getContext('2d').drawImage(canvas, bbox.minX, bbox.minY, bbox.w, bbox.h, dx, dy, dw, dh);
    return out;
  });

  const avgScores = { overload: 0, typing: 0, idle: 0, tokenOut: 0 };
  alignedFrames.forEach((fc) => {
    const sc = scoreFrameFeatures(fc);
    STATE_KEYS.forEach((k) => { avgScores[k] += sc[k] / alignedFrames.length; });
  });

  return { frames: alignedFrames, is2x2, scores: avgScores };
}

async function loadPreloadedSprites() {
  await Promise.all(
    STATE_KEYS.map(async (k) => {
      const src = PRELOADED_ASSETS[k];
      if (!src) return;
      try {
        const img = await loadImage(src);
        const { frames } = sliceAndAlignSpriteSheet(img, true);
        SPRITE_BANK[k] = {
          frames,
          rawDataUrl: src,
          is2x2: true,
          isCustom: false,
          isPreloaded: true,
        };
      } catch (err) {
        console.warn('[Hajimi] preload failed:', k, err);
      }
    })
  );
  updateStageBatchBadge();
}

function updateStageBatchBadge() {
  const anyCustom = STATE_KEYS.some((k) => SPRITE_BANK[k].isCustom);
  const btn = document.getElementById('btn-stage-batch');
  if (!btn) return;
  if (anyCustom) {
    btn.classList.remove('cta-pulse');
    btn.textContent = '🎞️ 自定义序列帧';
  } else if (liveUpdatedAt > 0) {
    btn.classList.remove('cta-pulse');
    const lblMap = {
      SessionStart: '会话联动中',
      PreInvocation: '思考联动中',
      PostToolUse: '工具联动中',
      Stop: '实时联动中',
    };
    btn.textContent = `● ${lblMap[liveEvent] || '实时联动'}`;
  } else {
    btn.classList.remove('cta-pulse');
    btn.textContent = '🎞️ 4套序列帧';
  }
}

async function handleBatchFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/')).slice(0, 4);
  if (!files.length) return;

  showToast(`🎞️ 正在自动切片、去底色并对齐 (${files.length}张)...`);

  const items = [];
  for (const f of files) {
    try {
      const dataUrl = await fileToDataUrl(f);
      const img = await loadImage(dataUrl);
      const res = sliceAndAlignSpriteSheet(img, null);
      items.push({ ...res, rawDataUrl: dataUrl });
    } catch (err) {
      console.error('Batch sprite error:', err);
    }
  }
  if (!items.length) return;

  const pairs = [];
  items.forEach((it, idx) => {
    const norm = {
      overload: it.scores.overload * 1.5,
      typing: it.scores.typing * 1.0,
      idle: it.scores.idle * 2.2,
      tokenOut: it.scores.tokenOut * 2.0,
    };
    STATE_KEYS.forEach((st) => pairs.push({ idx, st, val: norm[st] }));
  });
  pairs.sort((a, b) => b.val - a.val);

  const usedI = new Set();
  const usedS = new Set();
  for (const p of pairs) {
    if (!usedI.has(p.idx) && !usedS.has(p.st)) {
      usedI.add(p.idx);
      usedS.add(p.st);
      const it = items[p.idx];
      SPRITE_BANK[p.st] = {
        frames: it.frames,
        rawDataUrl: it.rawDataUrl,
        is2x2: it.is2x2,
        isCustom: true,
        isPreloaded: false,
      };
    }
  }

  updateStageBatchBadge();
  if (!document.getElementById('sprite-modal').classList.contains('hidden')) {
    renderManagerSlots();
  }
  SFX.fanfare();
  triggerJelly();
  spawnCanvasParticles('✦', '#FFC845', 8, 'up');
  say(`哇！${items.length} 套 2×2 序列帧已切片对齐，动起来啦！🎞️✨`, 3400);
  showToast(`🎉 成功装载 ${items.length} 套动态序列帧！`);
}

/* =========================================================================
   3. Web Audio API 8-bit 复古音效合成器
   ========================================================================= */
const SFX = (() => {
  let ctx = null;
  let enabled = false;
  function ensure() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function play(freq, dur, type = 'triangle', vol = 0.045, delay = 0) {
    const c = ensure();
    if (!c) return;
    try {
      const now = c.currentTime + delay;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + dur + 0.015);
    } catch {}
  }
  return {
    isEnabled() { return enabled; },
    setEnabled(val) { enabled = Boolean(val); return enabled; },
    toggle() { enabled = !enabled; if (enabled) play(784, 0.07); return enabled; },
    pet(combo = 1) {
      const b = 560 + Math.min(combo, 10) * 32;
      play(b, 0.06, 'sine', 0.05, 0);
      play(b * 1.25, 0.09, 'triangle', 0.045, 0.05);
    },
    key() { play(540 + Math.random() * 200, 0.02, 'square', 0.016); },
    fish() {
      play(360, 0.05, 'sawtooth', 0.035, 0);
      play(540, 0.06, 'triangle', 0.045, 0.06);
      play(880, 0.12, 'triangle', 0.045, 0.12);
    },
    coin() {
      play(987.77, 0.06, 'square', 0.035, 0);
      play(1318.5, 0.18, 'square', 0.04, 0.07);
    },
    overload() {
      play(220, 0.09, 'sawtooth', 0.04, 0);
      play(175, 0.12, 'sawtooth', 0.04, 0.1);
    },
    cool() {
      [880, 1046.5, 1318.5].forEach((f, i) => play(f, 0.08, 'sine', 0.035, i * 0.045));
    },
    cry() {
      play(659, 0.09, 'triangle', 0.04, 0);
      play(523, 0.11, 'triangle', 0.04, 0.1);
      play(392, 0.18, 'triangle', 0.04, 0.21);
    },
    zerog() {
      play(360, 0.12, 'sine', 0.035, 0);
      play(640, 0.16, 'triangle', 0.04, 0.09);
    },
    fanfare() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => play(f, 0.11, 'triangle', 0.048, i * 0.07));
    },
  };
})();

/* =========================================================================
   4. 核心状态 & Canvas 逐帧动画循环（动态 FPS + 果冻物理 + 粒子层）
   ========================================================================= */
let currentState = 'idle';
let tokenPct = 85;
let tempPct = 22;
let affinityXp = 35;
let petCombo = 0;
let comboTimer = null;
let speechTimer = null;
let typingTimer = null;
let isStreaming = false;
let wandMode = false;
let zeroGMode = false;
let swapSourceSlot = null;

let animFrameIdx = 0;
let frameAccumMs = 0;
let typingBoost = 0;
let jellyTime = 0;
let wandOffset = { x: 0, y: 0, rot: 0 };
const particles = [];

const $ = (id) => document.getElementById(id);
const appFrame = $('app-frame');
const chatFeed = $('chat-feed');
const chatInput = $('chat-input');
const hajimiPerch = $('hajimi-perch');
const hajimiCanvas = $('hajimi-canvas');
const hajimiCtx = hajimiCanvas.getContext('2d');
const hajimiSpeech = $('hajimi-speech');
const zerogPet = $('zerog-pet');
const zerogCanvas = $('zerog-canvas');
const zerogCtx = zerogCanvas.getContext('2d');
const zerogSpeech = $('zerog-speech');
const wandStar = $('wand-star');
const fpsBadge = $('fps-badge');
const sendModeChip = $('btn-send-mode');

function activeTheme() {
  if (themeOverride) return themeOverride;
  if (hostTheme === 'dark') return 'night';
  return 'pastel';
}

function applyEffectiveTheme() {
  const t = activeTheme();
  document.documentElement.setAttribute('data-theme', t);
  $('btn-theme').textContent = t === 'night' ? '🌙' : '🌸';
  $('btn-sfx').textContent = SFX.isEnabled() ? '🔊' : '🔇';
}

function updateSendModeChip() {
  if (!sendModeChip) return;
  if (!canSendToHost) {
    sendModeChip.style.display = 'none';
    return;
  }
  sendModeChip.style.display = 'inline-flex';
  sendModeChip.textContent = sendToHostEnabled ? '🔗 发往主对话' : '💬 桌宠陪聊';
  sendModeChip.classList.toggle('mode-host-on', sendToHostEnabled);
  chatInput.placeholder = sendToHostEnabled
    ? '打字飙到 14 FPS！回车直接发到主对话喵~'
    : '打字越快，哈基米敲电脑越快~（仅本地陪聊）';
}

function scheduleSave(immediate = false) {
  if (!app || !hostConnected) return;
  clearTimeout(saveTimer);
  const run = () => {
    app.callServerTool({
      name: 'hajimi_save_state',
      arguments: {
        affinity: affinityXp,
        tokenPct,
        tempPct,
        sound: SFX.isEnabled(),
        speedMul: speedMultiplier,
        themeOverride: themeOverride === 'night' ? 'dark' : themeOverride === 'pastel' ? 'light' : null,
        mood: currentState,
        manualLockUntil,
      },
    }).catch(() => {});
  };
  if (immediate) run();
  else saveTimer = setTimeout(run, 380);
}

function getLiveFps() {
  let base = BASE_FPS[currentState] || 4;
  if (currentState === 'typing') base = 6 + typingBoost * 8;
  else if (currentState === 'overload') base = 10 + Math.max(0, (tempPct - 80) / 20) * 4;
  return Math.max(2, Math.min(18, base * speedMultiplier));
}

function spawnCanvasParticles(char, color, count = 4, dir = 'up') {
  for (let i = 0; i < count; i++) {
    particles.push({
      char,
      color,
      x: 64 + Math.random() * 128,
      y: dir === 'up' ? 80 + Math.random() * 60 : 95 + Math.random() * 25,
      vx: (Math.random() - 0.5) * 1.8,
      vy: dir === 'up' ? -(1.4 + Math.random() * 1.6) : (1.5 + Math.random() * 1.5),
      life: 1.0,
      size: 16 + Math.random() * 8,
    });
  }
}

function triggerJelly() {
  jellyTime = 1.0;
}

function drawSpriteOnCanvas(ctx, w, h, frameCanvas, extraRot = 0) {
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.fillStyle = 'rgba(45, 27, 84, 0.16)';
  ctx.beginPath();
  ctx.ellipse(w / 2, h - 18, w * 0.28, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  let sx = 1, sy = 1, dy = 0;
  if (jellyTime > 0) {
    const s = Math.sin(jellyTime * Math.PI * 3) * jellyTime * 0.22;
    sx = 1 + s;
    sy = 1 - s;
    dy = -Math.abs(Math.sin(jellyTime * Math.PI)) * 12;
  }

  const jx = currentState === 'overload' ? (Math.random() - 0.5) * 6 : 0;
  const jy = currentState === 'overload' ? (Math.random() - 0.5) * 4 : 0;

  ctx.save();
  ctx.translate(w / 2 + wandOffset.x + jx, h - 16 + dy + wandOffset.y + jy);
  ctx.rotate(wandOffset.rot + extraRot);
  ctx.scale(sx, sy);

  ctx.shadowColor = 'rgba(45, 27, 84, 0.28)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 4;

  if (frameCanvas) {
    const drawSize = w * 0.9;
    ctx.drawImage(frameCanvas, -drawSize / 2, -drawSize, drawSize, drawSize);
  }
  ctx.restore();

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.font = `900 ${Math.round(p.size)}px system-ui, sans-serif`;
    ctx.fillStyle = p.color;
    ctx.textAlign = 'center';
    ctx.fillText(p.char, p.x * (w / 256), p.y * (h / 256));
    ctx.restore();
  }
}

let lastRafTime = performance.now();
let ambientTimer = 0;

function mainAnimLoop(now) {
  const dt = Math.min(80, now - lastRafTime);
  lastRafTime = now;

  typingBoost = Math.max(0, typingBoost - dt * 0.00055);
  if (jellyTime > 0) jellyTime = Math.max(0, jellyTime - dt * 0.0024);

  const fps = getLiveFps();
  fpsBadge.textContent = `${Math.round(fps)} FPS`;
  frameAccumMs += dt;
  const frameDur = 1000 / fps;
  if (frameAccumMs >= frameDur) {
    frameAccumMs %= frameDur;
    const bank = SPRITE_BANK[currentState];
    const count = bank.frames.length || 1;
    animFrameIdx = (animFrameIdx + 1) % count;
  }

  ambientTimer += dt;
  if (currentState === 'idle' && ambientTimer > 1400) {
    ambientTimer = 0;
    spawnCanvasParticles('✦', '#FFC845', 1, 'up');
  } else if (currentState === 'typing' && ambientTimer > 320) {
    ambientTimer = 0;
    const syms = ['0', '1', '✦'];
    spawnCanvasParticles(syms[Math.floor(Math.random() * syms.length)], '#FFC845', 1, 'up');
  } else if (currentState === 'overload' && ambientTimer > 220) {
    ambientTimer = 0;
    spawnCanvasParticles(Math.random() < 0.5 ? '⚡' : '💨', '#FF4DA6', 1, 'up');
  } else if (currentState === 'tokenOut' && ambientTimer > 380) {
    ambientTimer = 0;
    spawnCanvasParticles(Math.random() < 0.25 ? '🪙' : '💧', '#67E8F9', 1, 'down');
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.life -= dt * 0.0012;
    if (p.life <= 0) particles.splice(i, 1);
  }

  const bank = SPRITE_BANK[currentState];
  const curFrame = bank.frames[animFrameIdx % (bank.frames.length || 1)];

  if (!zeroGMode) {
    drawSpriteOnCanvas(hajimiCtx, hajimiCanvas.width, hajimiCanvas.height, curFrame, 0);
  } else {
    updateZeroGPhysics();
    drawSpriteOnCanvas(zerogCtx, zerogCanvas.width, zerogCanvas.height, curFrame, (zg.rot * Math.PI) / 180);
  }

  if (!$('sprite-modal').classList.contains('hidden')) {
    STATE_KEYS.forEach((st) => {
      const mc = document.getElementById(`mini-anim-${st}`);
      if (mc) {
        const mctx = mc.getContext('2d');
        const stFrames = SPRITE_BANK[st].frames;
        const mf = stFrames[animFrameIdx % (stFrames.length || 1)];
        mctx.clearRect(0, 0, mc.width, mc.height);
        if (mf) mctx.drawImage(mf, 0, 0, mc.width, mc.height);
      }
    });
  }

  requestAnimationFrame(mainAnimLoop);
}

/* =========================================================================
   5. UI 反馈、状态切换与双状态条渲染
   ========================================================================= */
function showToast(msg) {
  const box = $('toast-box');
  const el = document.createElement('div');
  el.className = 'q-pill toast-item';
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 250);
  }, 2200);
}

function say(text, ms = 2500) {
  if (!text) return;
  const el = zeroGMode ? zerogSpeech : hajimiSpeech;
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(speechTimer);
  if (ms > 0) speechTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

function setState(next, lockMs = 0, persist = false) {
  if (!STATE_KEYS.includes(next)) return;
  currentState = next;
  animFrameIdx = 0;
  if (lockMs > 0) manualLockUntil = Date.now() + lockMs;

  document.querySelectorAll('.state-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.state === next);
  });

  if (next === 'overload') {
    appFrame.classList.add('overload-alert', 'frame-shake');
    setTimeout(() => appFrame.classList.remove('frame-shake'), 350);
  } else {
    appFrame.classList.remove('overload-alert');
  }
  if (persist) scheduleSave(true);
}

function renderBars() {
  tokenPct = Math.max(0, Math.min(100, Math.round(tokenPct)));
  tempPct = Math.max(15, Math.min(100, Math.round(tempPct)));

  const segBox = $('token-segments');
  segBox.innerHTML = '';
  const filled = Math.ceil(tokenPct / 10);
  for (let i = 0; i < 10; i++) {
    const c = document.createElement('div');
    c.className = 'token-seg';
    if (i < filled) {
      if (tokenPct <= 20) c.classList.add('seg-low');
      else if (i < 4) c.classList.add('seg-cyan');
      else if (i < 7) c.classList.add('seg-lav');
      else c.classList.add('seg-pink');
    } else {
      c.classList.add('seg-empty');
    }
    segBox.appendChild(c);
  }
  $('token-text').textContent = `${tokenPct}%`;

  const tEl = $('temp-text');
  const tFill = $('temp-fill');
  tEl.textContent = `${tempPct}%`;
  tEl.style.color = tempPct >= 85 ? '#FF4DA6' : tempPct >= 55 ? '#F59E0B' : '#38BDF8';
  tFill.style.width = `${tempPct}%`;
  tFill.classList.toggle('temp-hot', tempPct >= 85);

  const lv = Math.min(9, Math.floor(affinityXp / 100) + 1);
  const prog = affinityXp % 100;
  $('affinity-label').textContent = `Lv.${lv} 星穹铲屎官`;
  $('affinity-bar').style.width = `${prog}%`;
}

/* =========================================================================
   6. 搓头贴贴 & 抛物线投喂 & 拖拽投喂 & 逗猫棒
   ========================================================================= */
const PET_LINES = ['贴贴~ 呆毛要翘起来啦！✦', '呼噜呼噜~好舒服喵', '再摸两下写代码翻倍！', '粉金异色瞳比心 ♥'];

function doPet() {
  triggerJelly();
  petCombo++;
  clearTimeout(comboTimer);
  comboTimer = setTimeout(() => {
    petCombo = 0;
    $('combo-badge').classList.add('hidden');
  }, 2000);

  if (petCombo >= 2) {
    const b = $('combo-badge');
    b.textContent = `×${petCombo} 贴贴!`;
    b.classList.remove('hidden');
  }

  if (currentState === 'tokenOut') {
    SFX.cry();
    say('没币了呜呜…先喂鲷鱼烧或星币嘛 😭');
    spawnCanvasParticles('💧', '#67E8F9', 4, 'down');
    return;
  }

  SFX.pet(petCombo);
  affinityXp += 12;
  renderBars();
  spawnCanvasParticles('💖', '#FF4DA6', 4, 'up');
  spawnCanvasParticles('✦', '#FFC845', 2, 'up');
  say(PET_LINES[Math.floor(Math.random() * PET_LINES.length)]);
  scheduleSave();
}

hajimiPerch.addEventListener('click', (e) => {
  if (e.target.closest('button')) return;
  if (!wandMode) doPet();
});

let lastRubX = null;
let rubDist = 0;
const handleRub = (x) => {
  if (wandMode) return;
  if (lastRubX !== null) {
    rubDist += Math.abs(x - lastRubX);
    if (rubDist > 50) { rubDist = 0; doPet(); }
  }
  lastRubX = x;
};
hajimiPerch.addEventListener('mousemove', (e) => handleRub(e.clientX));
hajimiPerch.addEventListener('mouseleave', () => { lastRubX = null; rubDist = 0; });
hajimiPerch.addEventListener('touchmove', (e) => { if (e.touches[0]) handleRub(e.touches[0].clientX); }, { passive: true });
hajimiPerch.addEventListener('touchend', () => { lastRubX = null; rubDist = 0; });
$('toy-pet').addEventListener('click', doPet);

function launchProjectile(fromEl, emoji, onHit) {
  const targetEl = zeroGMode ? zerogPet : hajimiPerch;
  const r1 = fromEl.getBoundingClientRect();
  const r2 = targetEl.getBoundingClientRect();
  const sx = r1.left + r1.width / 2;
  const sy = r1.top + r1.height / 2;
  const ex = r2.left + r2.width / 2;
  const ey = r2.top + r2.height / 2;

  const proj = document.createElement('div');
  proj.className = 'flying-projectile';
  proj.textContent = emoji;
  document.body.appendChild(proj);

  const start = performance.now();
  const dur = 390;
  function step(now) {
    const t = Math.min(1, (now - start) / dur);
    const x = sx + (ex - sx) * t;
    const y = sy + (ey - sy) * t - 72 * Math.sin(Math.PI * t);
    proj.style.left = `${x}px`;
    proj.style.top = `${y}px`;
    proj.style.transform = `translate(-50%, -50%) scale(${1.15 - 0.35 * t}) rotate(${t * 360}deg)`;
    if (t < 1) requestAnimationFrame(step);
    else { proj.remove(); if (onHit) onHit(); }
  }
  requestAnimationFrame(step);
}

function applyToy(toy) {
  if (toy === 'fish') {
    SFX.fish();
    tokenPct = Math.min(100, tokenPct + 35);
    affinityXp += 15;
    renderBars();
    if (currentState === 'tokenOut') setState('idle', 5000, true);
    else scheduleSave(true);
    triggerJelly();
    spawnCanvasParticles('🐟', '#FFC845', 5, 'up');
    say('嗷呜！鲷鱼烧超香！Token +35% 🐟');
  } else if (toy === 'coin') {
    SFX.coin();
    tokenPct = Math.min(100, tokenPct + 50);
    affinityXp += 12;
    renderBars();
    if (currentState === 'tokenOut') setState('idle', 5000, true);
    else scheduleSave(true);
    triggerJelly();
    spawnCanvasParticles('🪙', '#FFC845', 7, 'up');
    say('叮铃铃！钱包鼓起来啦！Token +50%');
  } else if (toy === 'overclock') {
    SFX.overload();
    tempPct = Math.min(100, Math.max(92, tempPct + 35));
    renderBars();
    setState('overload', 7000, true);
    spawnCanvasParticles('⚡', '#FFC845', 5, 'up');
    spawnCanvasParticles('💨', '#FF4DA6', 4, 'up');
    say('过载啦！CPU 极其冒烟，快点❄️散热！🔥');
  } else if (toy === 'cool') {
    SFX.cool();
    tempPct = Math.max(15, tempPct - 35);
    renderBars();
    spawnCanvasParticles('❄️', '#67E8F9', 7, 'up');
    if (tempPct < 85 && currentState === 'overload') {
      setState('idle', 5000, true);
      say('呼——凉快下来啦！散热成功 ❄️');
    } else {
      triggerJelly();
      say('冰冰凉凉好舒服喵~ ❄️');
      scheduleSave(true);
    }
  }
}

const dragGhost = $('drag-ghost');
let dragging = null;
document.querySelectorAll('.toy-draggable').forEach((btn) => {
  const start = (cx, cy) => {
    dragging = { toy: btn.dataset.toy, emoji: btn.dataset.emoji, btn, sx: cx, sy: cy, moved: false };
  };
  btn.addEventListener('mousedown', (e) => start(e.clientX, e.clientY));
  btn.addEventListener('touchstart', (e) => { if (e.touches[0]) start(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
});

const moveDrag = (cx, cy) => {
  if (!dragging) return;
  if (!dragging.moved && Math.hypot(cx - dragging.sx, cy - dragging.sy) > 8) {
    dragging.moved = true;
    dragGhost.textContent = dragging.emoji;
    dragGhost.style.display = 'block';
  }
  if (dragging.moved) {
    dragGhost.style.left = `${cx}px`;
    dragGhost.style.top = `${cy}px`;
  }
};

const endDrag = (cx, cy) => {
  if (!dragging) return;
  const d = dragging;
  dragging = null;
  dragGhost.style.display = 'none';
  if (!d.moved) {
    launchProjectile(d.btn, d.emoji, () => applyToy(d.toy));
    return;
  }
  const r = (zeroGMode ? zerogPet : hajimiPerch).getBoundingClientRect();
  if (cx >= r.left - 28 && cx <= r.right + 28 && cy >= r.top - 28 && cy <= r.bottom + 28) {
    applyToy(d.toy);
  }
};

window.addEventListener('mousemove', (e) => moveDrag(e.clientX, e.clientY));
window.addEventListener('mouseup', (e) => endDrag(e.clientX, e.clientY));
window.addEventListener('touchmove', (e) => { if (dragging && e.touches[0]) moveDrag(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
window.addEventListener('touchend', (e) => { if (dragging && e.changedTouches[0]) endDrag(e.changedTouches[0].clientX, e.changedTouches[0].clientY); });

const wandBtn = $('toy-wand');
wandBtn.addEventListener('click', () => {
  wandMode = !wandMode;
  wandBtn.classList.toggle('wand-on', wandMode);
  if (wandMode) {
    SFX.pet(4);
    say('喵？！星光点别跑！抓住你！✨');
    showToast('✨ 逗猫棒已开启：在窗口内滑动逗哈基米！');
  } else {
    wandStar.style.display = 'none';
    wandOffset = { x: 0, y: 0, rot: 0 };
  }
});

const handleWandMove = (cx, cy) => {
  if (!wandMode || zeroGMode) return;
  wandStar.style.display = 'block';
  wandStar.style.left = `${cx}px`;
  wandStar.style.top = `${cy}px`;
  const rect = hajimiPerch.getBoundingClientRect();
  const dx = Math.max(-22, Math.min(22, (cx - (rect.left + rect.width / 2)) * 0.14));
  const dy = Math.max(-14, Math.min(8, (cy - (rect.top + rect.height / 2)) * 0.08));
  wandOffset = { x: dx, y: dy, rot: dx * 0.012 };
};
window.addEventListener('mousemove', (e) => handleWandMove(e.clientX, e.clientY));
window.addEventListener('touchmove', (e) => { if (wandMode && e.touches[0]) handleWandMove(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });

/* =========================================================================
   7. 对话系统 + 打字速度实时驱动 14 FPS + 可选直发 Antigravity 主对话
   ========================================================================= */
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function addMsg(role, html) {
  const row = document.createElement('div');
  row.className = `msg-row ${role === 'user' ? 'msg-row-user' : 'msg-row-ai'}`;
  if (role === 'user') {
    row.innerHTML = `<div class="bubble-user">${esc(html)}</div>`;
  } else {
    row.innerHTML = `
      <div class="bubble-ai">
        <div class="bubble-sender">✦ 哈基米 Agent</div>
        <div class="msg-body">${html}</div>
      </div>`;
  }
  chatFeed.appendChild(row);
  chatFeed.scrollTop = chatFeed.scrollHeight;
  return row.querySelector('.msg-body');
}

chatInput.addEventListener('input', () => {
  if (isStreaming || currentState === 'tokenOut' || currentState === 'overload') return;
  SFX.key();
  typingBoost = Math.min(1, typingBoost + 0.32);
  if (currentState !== 'typing') setState('typing', 1500);
  else manualLockUntil = Date.now() + 1500;
  spawnCanvasParticles('✦', '#FFC845', 2, 'up');
  hajimiPerch.classList.remove('stage-tap-shake');
  void hajimiPerch.offsetWidth;
  hajimiPerch.classList.add('stage-tap-shake');
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    if (!isStreaming && currentState === 'typing') setState('idle');
  }, 1150);
});

async function sendPrompt(custom, forceLocalDemo = false) {
  const text = (custom ?? chatInput.value).trim();
  if (!text || isStreaming) return;
  chatInput.value = '';
  clearTimeout(typingTimer);

  // If user typed a real prompt with "发往主对话" enabled, forward to the active Antigravity thread!
  if (!forceLocalDemo && canSendToHost && sendToHostEnabled && app) {
    addMsg('user', text);
    typingBoost = 0.9;
    setState('typing', 4000);
    say('发射给主对话啦！全速等回复中~ 🚀', 2800);
    try {
      await app.sendMessage({
        role: 'user',
        content: [{ type: 'text', text }],
      });
      addMsg('ai', `已把消息发往 Antigravity 主对话啦喵！我会自动跟着思考/工具进度切换状态~ ✨`);
    } catch (err) {
      addMsg('ai', `发送到主对话失败，改为本地陪聊：${esc(err?.message || err)}`);
    }
    return;
  }

  if (tokenPct <= 0) {
    SFX.cry();
    setState('tokenOut', 5000, true);
    say('没币了呜呜！快点🐟鲷鱼烧或🪙星币！😭');
    addMsg('user', text);
    addMsg('ai', '呜呜…零钱包倒空啦！先点上面的 <b>🐟 鲷鱼烧</b> 或 <b>🪙 星币</b> 给我充能再继续喵！');
    return;
  }

  addMsg('user', text);
  const isHeavy = text.includes('三倍并发') || text.includes('过载');
  const isDrain = text.includes('掏空') || text.includes('榨干');
  tokenPct = isDrain ? 0 : Math.max(0, tokenPct - (isHeavy ? 20 : 15));
  tempPct = Math.min(100, tempPct + (isHeavy ? 68 : 16));
  renderBars();

  typingBoost = 0.85;
  setState('typing', 3500);
  say('敲敲敲！光速生成代码中！💻✦');

  let reply = `收到「${esc(text)}」喵~ ✨ 已经优雅安排好啦！快看看打字框正上方 2×2 序列帧动起来的效果！`;
  if (text.includes('炫酷按钮')) {
    reply = `好嘞！送上 Q 版像素贴纸风按钮配方：<code class="q-code-block">border: 3px solid #2D1B54;\nbox-shadow: 4px 4px 0 #2D1B54;\nbackground: linear-gradient(135deg, #FF4DA6, #FFC845);</code>按下去自带果冻回弹手感喵！✦`;
  } else if (isHeavy) {
    reply = `呜哇哇！三倍并发需求同时砸过来了——算力温度飙升中！快点旁边的 <b>❄️ 散热扇</b> 救猫啊！！🔥`;
  } else if (text.includes('夸夸')) {
    affinityXp += 25;
    renderBars();
    reply = `嘿嘿~ 被夸奖啦！亲密度 +25 💖 今天也要一起把代码写得又快又可爱喵！`;
  } else if (isDrain) {
    reply = `呜哇…最后一枚星币也从零钱包里掉出来了！Token 彻底归零啦，快喂我 <b>🐟 鲷鱼烧</b> 或 <b>🪙 星币</b> 救命喵！😭`;
  }

  isStreaming = true;
  const bodyEl = addMsg('ai', '');
  let i = 0;
  const iv = setInterval(() => {
    i += 3;
    typingBoost = 0.85;
    if (i % 6 === 0) SFX.key();
    bodyEl.innerHTML = reply.slice(0, i);
    chatFeed.scrollTop = chatFeed.scrollHeight;
    if (i >= reply.length) {
      clearInterval(iv);
      bodyEl.innerHTML = reply;
      isStreaming = false;
      if (tokenPct <= 0) {
        SFX.cry();
        setState('tokenOut', 6000, true);
        say('没币了呜呜！快喂我星币！😭');
      } else if (tempPct >= 85) {
        SFX.overload();
        setState('overload', 7000, true);
        say('过载啦！快点❄️散热扇！🔥');
      } else {
        setState('idle', 0, true);
        say('搞定啦！快摸摸我头夸夸我~ ✦');
      }
    }
  }, 22);
}

$('btn-send').addEventListener('click', () => sendPrompt());
chatInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendPrompt(); });
document.querySelectorAll('.quick-chip').forEach((btn) => {
  btn.addEventListener('click', () => sendPrompt(btn.dataset.prompt, true));
});
if (sendModeChip) {
  sendModeChip.addEventListener('click', () => {
    if (!canSendToHost) return;
    sendToHostEnabled = !sendToHostEnabled;
    updateSendModeChip();
    showToast(sendToHostEnabled ? '🔗 已切换：回车直发 Antigravity 主对话' : '💬 已切换：仅在桌宠窗口内陪聊');
  });
}

/* =========================================================================
   8. Zero-G 反重力悬浮桌宠
   ========================================================================= */
const zg = { x: 80, y: 120, vx: 2.3, vy: -1.9, rot: 0, vrot: 0.4, drag: false, lx: 0, ly: 0 };

function updateZeroGPhysics() {
  if (!zg.drag) {
    zg.x += zg.vx;
    zg.y += zg.vy;
    zg.rot += zg.vrot;
    zg.vx *= 0.995;
    zg.vy *= 0.995;
    zg.vrot *= 0.985;
    if (Math.hypot(zg.vx, zg.vy) < 0.75) {
      zg.vx += (Math.random() - 0.5) * 0.16;
      zg.vy += (Math.random() - 0.5) * 0.16;
    }
    const maxX = Math.max(12, window.innerWidth - 148);
    const maxY = Math.max(12, window.innerHeight - 166);
    let hit = false;
    if (zg.x <= 6) { zg.x = 6; zg.vx = Math.abs(zg.vx) * 0.85 + 0.9; hit = true; }
    if (zg.x >= maxX) { zg.x = maxX; zg.vx = -Math.abs(zg.vx) * 0.85 - 0.9; hit = true; }
    if (zg.y <= 6) { zg.y = 6; zg.vy = Math.abs(zg.vy) * 0.85 + 0.9; hit = true; }
    if (zg.y >= maxY) { zg.y = maxY; zg.vy = -Math.abs(zg.vy) * 0.85 - 0.9; hit = true; }
    if (hit) {
      SFX.pet(2);
      triggerJelly();
      zg.vrot = (Math.random() - 0.5) * 2.5;
      spawnCanvasParticles('✦', '#67E8F9', 3, 'up');
    }
  }
  zerogPet.style.left = `${zg.x}px`;
  zerogPet.style.top = `${zg.y}px`;
}

function toggleZeroG(forceOff = false) {
  zeroGMode = forceOff ? false : !zeroGMode;
  const emptyEl = $('zerog-empty');
  if (zeroGMode) {
    SFX.zerog();
    const r = hajimiPerch.getBoundingClientRect();
    zg.x = Math.max(12, Math.min(window.innerWidth - 154, r.left));
    zg.y = Math.max(12, Math.min(window.innerHeight - 170, r.top - 40));
    zg.vx = 2.4; zg.vy = -2.2; zg.rot = 0;
    hajimiCanvas.classList.add('hidden');
    emptyEl.classList.remove('hidden');
    zerogPet.style.display = 'block';
    say('失重啦！抓住我抛着玩喵~ 🪐✨', 3200);
  } else {
    zerogPet.style.display = 'none';
    hajimiCanvas.classList.remove('hidden');
    emptyEl.classList.add('hidden');
    triggerJelly();
    say('安全降落回工位啦！✦');
  }
}

$('btn-zerog').addEventListener('click', () => toggleZeroG());
$('btn-zerog-dock').addEventListener('click', (e) => { e.stopPropagation(); toggleZeroG(true); });

const zgStart = (cx, cy) => { zg.drag = true; zg.lx = cx; zg.ly = cy; say('哇被抓住了！轻点抛喵~', 1400); };
const zgMove = (cx, cy) => {
  if (!zg.drag) return;
  const dx = cx - zg.lx;
  const dy = cy - zg.ly;
  zg.x += dx; zg.y += dy; zg.vx = dx * 0.65; zg.vy = dy * 0.65; zg.vrot = dx * 0.12;
  zg.lx = cx; zg.ly = cy;
};
const zgEnd = () => { zg.drag = false; };
zerogPet.addEventListener('mousedown', (e) => { if (!e.target.closest('button')) zgStart(e.clientX, e.clientY); });
window.addEventListener('mousemove', (e) => zgMove(e.clientX, e.clientY));
window.addEventListener('mouseup', zgEnd);
zerogPet.addEventListener('touchstart', (e) => { if (!e.target.closest('button') && e.touches[0]) zgStart(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
window.addEventListener('touchmove', (e) => { if (zg.drag && e.touches[0]) zgMove(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
window.addEventListener('touchend', zgEnd);

/* =========================================================================
   9. 2×2 序列帧管理器弹窗
   ========================================================================= */
const spriteModal = $('sprite-modal');
const modalSlotsContainer = $('modal-slots-container');

function renderManagerSlots() {
  modalSlotsContainer.innerHTML = '';
  STATE_KEYS.forEach((st) => {
    const bank = SPRITE_BANK[st];
    const card = document.createElement('div');
    card.className = `slot-card q-card${swapSourceSlot === st ? ' slot-swap-selected' : ''}`;
    card.dataset.slot = st;

    card.innerHTML = `
      <div class="slot-head">
        <div class="slot-meta">
          <div class="slot-thumb"><canvas id="mini-anim-${st}" width="96" height="96" class="pixel-canvas"></canvas></div>
          <div>
            <div class="slot-title">${STATE_LABELS[st]}</div>
            <div class="slot-sub">${bank.isCustom ? '自定义导入' : '预装高清去底帧'} · ${bank.frames.length}帧</div>
          </div>
        </div>
        <div class="slot-actions">
          <button class="btn-toggle-grid q-pill mini-btn bg-lav-soft" data-slot="${st}">${bank.is2x2 ? '2×2' : '单图'}</button>
          <button class="btn-swap q-pill mini-btn bg-cyan-soft" data-slot="${st}">🔄 互换</button>
          <label class="q-pill mini-btn bg-gold-soft">换图<input type="file" accept="image/*" class="hidden single-slot-input" data-slot="${st}" /></label>
        </div>
      </div>
      <div class="slot-strip" id="strip-${st}"></div>
    `;
    modalSlotsContainer.appendChild(card);

    const strip = card.querySelector(`#strip-${st}`);
    for (let i = 0; i < 4; i++) {
      const cell = document.createElement('div');
      cell.className = 'strip-cell';
      const fc = bank.frames[i];
      if (fc) {
        const img = document.createElement('img');
        img.src = fc.toDataURL('image/png');
        img.className = 'strip-img pixel-canvas';
        cell.appendChild(img);
      } else {
        cell.innerHTML = '<div class="strip-empty">—</div>';
      }
      const lbl = document.createElement('span');
      lbl.className = 'strip-lbl font-mono-code';
      lbl.textContent = `F${i + 1}`;
      cell.appendChild(lbl);
      strip.appendChild(cell);
    }
  });

  modalSlotsContainer.querySelectorAll('.single-slot-input').forEach((inp) => {
    inp.addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const slot = inp.dataset.slot;
      const dataUrl = await fileToDataUrl(f);
      const img = await loadImage(dataUrl);
      const { frames, is2x2 } = sliceAndAlignSpriteSheet(img, null);
      SPRITE_BANK[slot] = { frames, rawDataUrl: dataUrl, is2x2, isCustom: true, isPreloaded: false };
      updateStageBatchBadge();
      renderManagerSlots();
      SFX.coin();
      showToast(`✨ 已更新【${STATE_LABELS[slot]}】(${frames.length}帧)`);
    });
  });

  modalSlotsContainer.querySelectorAll('.btn-toggle-grid').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const slot = btn.dataset.slot;
      const bank = SPRITE_BANK[slot];
      if (!bank.rawDataUrl) return;
      const next2x2 = !bank.is2x2;
      const img = await loadImage(bank.rawDataUrl);
      const { frames } = sliceAndAlignSpriteSheet(img, next2x2);
      SPRITE_BANK[slot] = { ...bank, frames, is2x2: next2x2 };
      renderManagerSlots();
      SFX.pet(2);
      showToast(`已切换为 ${next2x2 ? '2×2 四帧' : '单图'} 模式`);
    });
  });

  modalSlotsContainer.querySelectorAll('.btn-swap').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slot = btn.dataset.slot;
      if (!swapSourceSlot) {
        swapSourceSlot = slot;
        renderManagerSlots();
        showToast(`已选中【${STATE_LABELS[slot]}】，请再点另一个槽位互换`);
      } else if (swapSourceSlot === slot) {
        swapSourceSlot = null;
        renderManagerSlots();
      } else {
        const a = swapSourceSlot;
        const tmp = SPRITE_BANK[a];
        SPRITE_BANK[a] = SPRITE_BANK[slot];
        SPRITE_BANK[slot] = tmp;
        swapSourceSlot = null;
        renderManagerSlots();
        SFX.coin();
        showToast(`🔄 已互换【${STATE_LABELS[a]}】与【${STATE_LABELS[slot]}】`);
      }
    });
  });
}

$('btn-open-manager').addEventListener('click', () => {
  swapSourceSlot = null;
  renderManagerSlots();
  spriteModal.classList.remove('hidden');
});
$('btn-close-modal').addEventListener('click', () => spriteModal.classList.add('hidden'));
$('btn-done-modal').addEventListener('click', () => spriteModal.classList.add('hidden'));
spriteModal.addEventListener('click', (e) => { if (e.target === spriteModal) spriteModal.classList.add('hidden'); });

$('speed-slider').addEventListener('input', (e) => {
  speedMultiplier = parseFloat(e.target.value);
  $('speed-readout').textContent = `${speedMultiplier.toFixed(1)}x`;
  scheduleSave();
});

$('btn-reset-sprites').addEventListener('click', async () => {
  await loadPreloadedSprites();
  swapSourceSlot = null;
  renderManagerSlots();
  showToast('↺ 已恢复预装 4 套高清去底序列帧');
});

/* =========================================================================
   10. 顶栏开关、导入、拖拽、粘贴 & MCP App 宿主状态联动
   ========================================================================= */
$('btn-theme').addEventListener('click', () => {
  const next = activeTheme() === 'night' ? 'pastel' : 'night';
  themeOverride = next;
  applyEffectiveTheme();
  SFX.pet(2);
  scheduleSave();
});

$('btn-sfx').addEventListener('click', () => {
  SFX.toggle();
  applyEffectiveTheme();
  scheduleSave();
});

document.querySelectorAll('.state-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    const s = btn.dataset.state;
    setState(s, 8000, true);
    if (s === 'overload') { SFX.overload(); say('过载啦！红电池疯狂闪烁！🔥'); }
    else if (s === 'tokenOut') { SFX.cry(); say('没币了呜呜！钱包倒空啦！😭'); }
    else if (s === 'typing') { typingBoost = 0.7; SFX.key(); say('敲敲敲！左右手狂拍键盘！💻'); }
    else { SFX.pet(1); say('贴贴~ 哈基米向你挥手眨眼！✨'); }
  });
});

const globalBatchInput = $('global-batch-input');
$('btn-stage-batch').addEventListener('click', (e) => {
  e.stopPropagation();
  swapSourceSlot = null;
  renderManagerSlots();
  spriteModal.classList.remove('hidden');
});
$('btn-modal-batch').addEventListener('click', () => {
  globalBatchInput.value = '';
  globalBatchInput.click();
});
globalBatchInput.addEventListener('change', (e) => handleBatchFiles(e.target.files));

const dropOverlay = $('drop-overlay');
let dragCounter = 0;
window.addEventListener('dragenter', (e) => {
  if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
    e.preventDefault();
    dragCounter++;
    dropOverlay.style.display = 'flex';
  }
});
window.addEventListener('dragover', (e) => { e.preventDefault(); });
window.addEventListener('dragleave', () => {
  dragCounter = Math.max(0, dragCounter - 1);
  if (dragCounter === 0) dropOverlay.style.display = 'none';
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragCounter = 0;
  dropOverlay.style.display = 'none';
  if (e.dataTransfer && e.dataTransfer.files.length) handleBatchFiles(e.dataTransfer.files);
});

window.addEventListener('paste', (e) => {
  const items = e.clipboardData && e.clipboardData.items;
  if (!items) return;
  const files = [];
  for (const it of items) {
    if (it.type.startsWith('image/')) {
      const f = it.getAsFile();
      if (f) files.push(f);
    }
  }
  if (files.length) handleBatchFiles(files);
});

function applyServerState(data, allowSpeech = false) {
  if (!data || typeof data !== 'object') return;
  if (typeof data.affinity === 'number') affinityXp = data.affinity;
  if (typeof data.sound === 'boolean') SFX.setEnabled(data.sound);
  if (typeof data.speedMul === 'number' && data.speedMul >= 0.5 && data.speedMul <= 2.5) {
    speedMultiplier = data.speedMul;
    $('speed-slider').value = String(data.speedMul);
    $('speed-readout').textContent = `${data.speedMul.toFixed(1)}x`;
  }
  if (data.themeOverride === 'dark') themeOverride = 'night';
  else if (data.themeOverride === 'light') themeOverride = 'pastel';
  else if (data.themeOverride === null) themeOverride = null;

  const prevLiveTs = liveUpdatedAt;
  if (typeof data.liveUpdatedAt === 'number') liveUpdatedAt = data.liveUpdatedAt;
  if (data.liveEvent) liveEvent = data.liveEvent;

  const locked = Date.now() < manualLockUntil;
  const newHookEvent = typeof data.liveUpdatedAt === 'number' && data.liveUpdatedAt > prevLiveTs;

  if (!locked && !isStreaming) {
    if (data.source === 'hook') {
      if (typeof data.liveTokenPct === 'number') tokenPct = data.liveTokenPct;
      if (typeof data.liveTempPct === 'number') tempPct = data.liveTempPct;
    } else {
      if (typeof data.tokenPct === 'number') tokenPct = data.tokenPct;
      if (typeof data.tempPct === 'number') tempPct = data.tempPct;
    }
    if (STATE_KEYS.includes(data.mood)) {
      const changed = data.mood !== currentState;
      setState(data.mood, 0, false);
      if ((allowSpeech || newHookEvent || changed) && data.speech) say(data.speech, 3200);
    }
  } else if (allowSpeech && data.speech) {
    say(data.speech, 2800);
  }

  applyEffectiveTheme();
  renderBars();
  updateStageBatchBadge();
}

async function pollLiveState() {
  if (!app || !hostConnected || pollInFlight) return;
  pollInFlight = true;
  try {
    const res = await app.callServerTool({ name: 'hajimi_get_state', arguments: {} });
    if (res && res.structuredContent) applyServerState(res.structuredContent, false);
  } catch {}
  finally {
    pollInFlight = false;
  }
}

if (app) {
  app.ontoolinput = () => {};
  app.ontoolresult = (result) => {
    if (result && result.structuredContent) applyServerState(result.structuredContent, true);
  };
  app.onhostcontextchanged = (ctx) => {
    if (ctx?.theme) {
      hostTheme = ctx.theme;
      applyDocumentTheme(ctx.theme);
    }
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    applyEffectiveTheme();
  };
}

// Natural cooldown timer
setInterval(() => {
  if (currentState !== 'overload' && tempPct > 22) {
    tempPct -= 1;
    renderBars();
  }
}, 3200);

/* =========================================================================
   11. 启动初始化
   ========================================================================= */
async function boot() {
  applyEffectiveTheme();
  updateSendModeChip();
  renderBars();
  await loadPreloadedSprites();
  setState('idle');

  addMsg('ai', '哈喽！新版 <b>v3.0 Q版像素星穹桌宠</b>已就位喵~ 🎞️✨ 我就坐在<b>打字框正上方</b>，4 套 2×2 高清去底序列帧已预装完成！');
  addMsg('ai', '在下面<b>快速打字</b>看我的敲电脑帧率飙升到 <b>14 FPS</b>，点击或拖拽 <b>🐟鲷鱼烧 / 🪙星币 / ⚡超频咖啡 / ❄️散热扇 / ✨逗猫棒</b>，点顶栏 <b>🪐</b> 还能全屏反重力弹跳哦！');
  say('我就坐在打字框上面啦！快敲键盘试试喵~ ✦', 3400);

  requestAnimationFrame(mainAnimLoop);

  if (app) {
    try {
      await app.connect();
      hostConnected = true;
      const caps = app.getHostCapabilities();
      canSendToHost = Boolean(caps && caps.message);
      sendToHostEnabled = canSendToHost;
      const ctx = app.getHostContext();
      if (ctx?.theme) {
        hostTheme = ctx.theme;
        applyDocumentTheme(ctx.theme);
      }
      if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
      applyEffectiveTheme();
      updateSendModeChip();
      await pollLiveState();
      setInterval(pollLiveState, 1500);
    } catch {}
  }
}

boot();
