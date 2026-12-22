(() => {
  const api = window.hajimiDesktop;
  const STATE_KEYS = [
    'idle', 'typing', 'overload', 'tokenOut',
    'thinking', 'tool', 'approval', 'done',
    'petting', 'eating', 'slacking', 'sleepy',
  ];
  const STATE_LABELS = {
    idle: '待机 (Idle)',
    typing: '敲码 (Typing)',
    overload: '过载 (Overload)',
    tokenOut: '断粮 (Token Out)',
    thinking: '思考 (Thinking)',
    tool: '工具 (Tool)',
    approval: '求批 (Approval)',
    done: '完工 (Done)',
    petting: '摸头 (Petting)',
    eating: '干饭 (Eating)',
    slacking: '摸鱼 (Slacking)',
    sleepy: '打盹 (Sleepy)',
  };
  const STATE_SPEECH = {
    idle: '贴贴~ 哈基米待机就绪，随时听候差遣喵！✨',
    typing: '哒哒哒！全速帮你敲代码中！💻',
    overload: '呜哇！红电池疯狂闪烁，脑子要冒烟啦！🔥',
    tokenOut: '呜呜钱包空空，一滴 Token 都没啦… 😭',
    thinking: '托腮转转小齿轮~ 深度思考找灵感喵！💡',
    tool: '护目镜戴好！正在敲终端跑工具喵~ 🔧',
    approval: '星星眼摇小旗~ 羊总快点 Allow 批准喵！🚩',
    done: '大功告成！抱紧大爱心蹦跳撒花喵~ 💖✨',
    petting: '呼噜呼噜~ 摸头好舒服喵！💖',
    eating: '嚼嚼嚼！金黄鲷鱼烧超香的喵~ 🐟',
    slacking: '趁羊总不注意偷偷逗会儿小金鱼喵~ 🐠',
    sleepy: '呼噜…深夜困困打盹中 Zzz… 💤',
  };
  const BASE_FPS = {
    idle: 4.2,
    typing: 8.0,
    overload: 11.5,
    tokenOut: 5.5,
    thinking: 4.8,
    tool: 7.5,
    approval: 6.5,
    done: 6.8,
    petting: 5.8,
    eating: 6.2,
    slacking: 4.6,
    sleepy: 2.8,
  };

  const SPRITE_BANK = {};
  STATE_KEYS.forEach((k) => {
    SPRITE_BANK[k] = { frames: [], rawDataUrl: null, is2x2: true, isCustom: false };
  });

  let preloadedAssets = {};
  let currentState = 'idle';
  let tokenPct = 85;
  let tempPct = 22;
  let affinityXp = 35;
  let speedMultiplier = 1.0;
  let theme = 'night';
  let alwaysOnTop = true;
  let miniMode = false;
  let zeroGMode = false;
  let wandMode = false;
  let swapSourceSlot = null;
  let manualLockUntil = 0;
  let autoRevertTimer = null;
  let lastActiveAt = Date.now();
  let liveEvent = null;
  let liveUpdatedAt = 0;

  let petCombo = 0;
  let comboTimer = null;
  let speechTimer = null;
  let saveTimer = null;
  let animFrameIdx = 0;
  let frameAccumMs = 0;
  let jellyTime = 0;
  let wandOffset = { x: 0, y: 0, rot: 0 };
  let lastClickThrough = true;
  const particles = [];

  const $ = (id) => document.getElementById(id);
  const fullShell = $('full-shell');
  const appFrame = $('app-frame');
  const miniView = $('mini-view');
  const hajimiPerch = $('hajimi-perch');
  const hajimiCanvas = $('hajimi-canvas');
  const hajimiCtx = hajimiCanvas.getContext('2d');
  const miniCanvas = $('mini-canvas');
  const miniCtx = miniCanvas.getContext('2d');
  const miniCanvasWrap = $('mini-canvas-wrap');
  const zerogPet = $('zerog-pet');
  const zerogCanvas = $('zerog-canvas');
  const zerogCtx = zerogCanvas.getContext('2d');
  const wandStar = $('wand-star');
  const fpsBadge = $('fps-badge');
  const spriteModal = $('sprite-modal');
  const modalSlotsContainer = $('modal-slots-container');

  // =======================================================================
  // 8-bit WebAudio SFX
  // =======================================================================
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
      setEnabled(v) { enabled = Boolean(v); return enabled; },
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
      chime() {
        play(659.25, 0.08, 'triangle', 0.04, 0);
        play(880, 0.12, 'sine', 0.04, 0.08);
      },
    };
  })();

  // =======================================================================
  // 2×2 Sprite Sheet Slicer (transparent / white / black bg)
  // =======================================================================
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
    let hBlank = 0, vBlank = 0;
    const mid = s >> 1;
    for (let i = 4; i < s - 4; i++) {
      if (isBlank(i, mid) || isBlank(i, mid - 1) || isBlank(i, mid + 1)) hBlank++;
      if (isBlank(mid, i) || isBlank(mid - 1, i) || isBlank(mid + 1, i)) vBlank++;
    }
    return hBlank / (s - 8) > 0.72 && vBlank / (s - 8) > 0.72;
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
        let head = 0, tail = 0;
        const matchesBg = (idx) => {
          const p = idx * 4;
          if (d[p + 3] < 20) return true;
          if (bgMode === 'white') return d[p] > 234 && d[p + 1] > 234 && d[p + 2] > 234;
          return d[p] < 45 && d[p + 1] < 45 && d[p + 2] < 45;
        };
        const enq = (x, y) => {
          const idx = y * w + x;
          if (!visited[idx] && matchesBg(idx)) { visited[idx] = 1; queue[tail++] = idx; }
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

  function sliceAndAlignSpriteSheet(img, force2x2 = null) {
    const is2x2 = force2x2 !== null ? force2x2 : detectIs2x2Grid(img);
    const rawSlices = [];
    if (is2x2) {
      const halfW = Math.floor(img.width / 2), halfH = Math.floor(img.height / 2);
      const scale = Math.min(1, 320 / Math.max(halfW, halfH));
      const qw = Math.max(1, Math.round(halfW * scale)), qh = Math.max(1, Math.round(halfH * scale));
      for (const [sx, sy] of [[0, 0], [halfW, 0], [0, halfH], [halfW, halfH]]) {
        const c = document.createElement('canvas');
        c.width = qw; c.height = qh;
        c.getContext('2d').drawImage(img, sx, sy, halfW, halfH, 0, 0, qw, qh);
        rawSlices.push(removeOuterBgAndGetBBox(c));
      }
    } else {
      const scale = Math.min(1, 320 / Math.max(img.width, img.height));
      const qw = Math.max(1, Math.round(img.width * scale)), qh = Math.max(1, Math.round(img.height * scale));
      const c = document.createElement('canvas');
      c.width = qw; c.height = qh;
      c.getContext('2d').drawImage(img, 0, 0, qw, qh);
      rawSlices.push(removeOuterBgAndGetBBox(c));
    }

    const maxBW = Math.max(...rawSlices.map((s) => s.bbox.w));
    const maxBH = Math.max(...rawSlices.map((s) => s.bbox.h));
    const outSize = 256, pad = 14;
    const uniformScale = Math.min((outSize - pad * 2) / maxBW, (outSize - pad * 2) / maxBH);

    const alignedFrames = rawSlices.map(({ canvas, bbox }) => {
      const out = document.createElement('canvas');
      out.width = outSize; out.height = outSize;
      const dw = Math.round(bbox.w * uniformScale), dh = Math.round(bbox.h * uniformScale);
      const dx = Math.round((outSize - dw) / 2), dy = Math.round(outSize - pad - dh);
      out.getContext('2d').drawImage(canvas, bbox.minX, bbox.minY, bbox.w, bbox.h, dx, dy, dw, dh);
      return out;
    });

    return { frames: alignedFrames, is2x2 };
  }

  async function loadPreloadedSprites() {
    await Promise.all(STATE_KEYS.map(async (k) => {
      const src = preloadedAssets[k];
      if (!src) return;
      try {
        const img = await loadImage(src);
        const { frames } = sliceAndAlignSpriteSheet(img, true);
        SPRITE_BANK[k] = { frames, rawDataUrl: src, is2x2: true, isCustom: false };
      } catch (err) {
        console.warn('[Hajimi] preload failed:', k, err);
      }
    }));
    updateStageBatchBadge();
  }

  function updateStageBatchBadge() {
    const anyCustom = STATE_KEYS.some((k) => SPRITE_BANK[k].isCustom);
    const btn = $('btn-stage-batch');
    if (!btn) return;
    if (anyCustom) {
      btn.classList.remove('live-dot');
      btn.textContent = '🎞️ 自定义序列帧';
    } else if (liveUpdatedAt > 0) {
      btn.classList.add('live-dot');
      const m = {
        SessionStart: '会话联动中',
        PreInvocation: '思考/敲码中',
        PostToolUse: '工具联动中',
        Stop: '实时联动中',
      };
      btn.textContent = `● ${m[liveEvent] || '实时联动中'}`;
    } else {
      btn.classList.remove('live-dot');
      btn.textContent = '🎞️ 12套序列帧';
    }
  }

  // =======================================================================
  // UI Helpers & State Transitions
  // =======================================================================
  function touchActivity() {
    lastActiveAt = Date.now();
  }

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
    }, 2000);
  }

  function say(text, ms = 2600) {
    if (!text) return;
    const el = zeroGMode ? $('zerog-speech') : (miniMode ? $('mini-speech') : $('hajimi-speech'));
    $('hajimi-speech').classList.add('hidden');
    $('mini-speech').classList.add('hidden');
    $('zerog-speech').classList.add('hidden');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(speechTimer);
    if (ms > 0) speechTimer = setTimeout(() => el.classList.add('hidden'), ms);
  }

  function applyThemeAndChrome() {
    document.documentElement.setAttribute('data-theme', theme);
    $('btn-theme').textContent = theme === 'night' ? '🌙' : '🌸';
    $('btn-sfx').textContent = SFX.isEnabled() ? '🔊' : '🔇';
    $('btn-pin').classList.toggle('pinned', alwaysOnTop);
    $('btn-pin').title = alwaysOnTop ? '已始终置顶（点击取消）' : '未置顶（点击开启置顶）';
    const miniPin = $('btn-pin-mini');
    if (miniPin) {
      miniPin.classList.toggle('pinned', alwaysOnTop);
      miniPin.title = alwaysOnTop ? '已始终置顶（点击取消）' : '未置顶（点击开启置顶）';
    }
    fullShell.classList.toggle('hidden', miniMode || zeroGMode);
    miniView.classList.toggle('hidden', !miniMode || zeroGMode);
  }

  function scheduleSave(immediate = false) {
    clearTimeout(saveTimer);
    const run = () => {
      api.saveState({
        theme,
        sound: SFX.isEnabled(),
        speedMul: speedMultiplier,
        affinity: affinityXp,
        tokenPct,
        tempPct,
        mood: currentState,
        alwaysOnTop,
        miniMode,
        manualLockUntil,
      }).catch(() => {});
    };
    if (immediate) run();
    else saveTimer = setTimeout(run, 300);
  }

  function setState(next, { lockMs = 0, persist = false, autoRevertMs = 0, revertMood = 'idle' } = {}) {
    if (!STATE_KEYS.includes(next)) return;
    currentState = next;
    animFrameIdx = 0;
    if (lockMs > 0) manualLockUntil = Date.now() + lockMs;

    clearTimeout(autoRevertTimer);
    if (autoRevertMs > 0) {
      autoRevertTimer = setTimeout(() => {
        if (currentState === next && Date.now() >= manualLockUntil) {
          setState(revertMood, { persist: false });
        }
      }, autoRevertMs);
    }

    document.querySelectorAll('.state-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.state === next);
    });
    appFrame.classList.toggle('approval-alert', next === 'approval');
    if (next === 'overload') {
      appFrame.classList.add('overload-alert', 'frame-shake');
      setTimeout(() => appFrame.classList.remove('frame-shake'), 350);
    } else {
      appFrame.classList.remove('overload-alert');
    }
    if (next === 'done') {
      spawnCanvasParticles('💖', '#FF4DA6', 6, 'up');
      spawnCanvasParticles('✨', '#FFC845', 6, 'up');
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
    $('affinity-label').textContent = `Lv.${lv} 星穹铲屎官`;
    $('affinity-bar').style.width = `${affinityXp % 100}%`;
  }

  function getLiveFps() {
    let base = BASE_FPS[currentState] || 4.2;
    if (currentState === 'overload') base = 11.5 + Math.max(0, (tempPct - 85) / 15) * 2.5;
    return Math.max(1.5, Math.min(18, base * speedMultiplier));
  }

  function spawnCanvasParticles(char, color, count = 4, dir = 'up') {
    for (let i = 0; i < count; i++) {
      particles.push({
        char, color,
        x: 56 + Math.random() * 144,
        y: dir === 'up' ? 76 + Math.random() * 68 : 95 + Math.random() * 25,
        vx: (Math.random() - 0.5) * 1.8,
        vy: dir === 'up' ? -(1.2 + Math.random() * 1.5) : (1.5 + Math.random() * 1.5),
        life: 1.0,
        size: 15 + Math.random() * 8,
      });
    }
  }

  function triggerJelly() { jellyTime = 1.0; }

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
      sx = 1 + s; sy = 1 - s;
      dy = -Math.abs(Math.sin(jellyTime * Math.PI)) * 12;
    }
    const jx = currentState === 'overload' ? (Math.random() - 0.5) * 6 : 0;
    const jy = currentState === 'overload' ? (Math.random() - 0.5) * 4 : 0;

    ctx.save();
    ctx.translate(w / 2 + wandOffset.x + jx, h - 14 + dy + wandOffset.y + jy);
    ctx.rotate(wandOffset.rot + extraRot);
    ctx.scale(sx, sy);
    ctx.shadowColor = 'rgba(45, 27, 84, 0.28)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;
    if (frameCanvas) {
      const drawSize = w * 0.92;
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
    if (jellyTime > 0) jellyTime = Math.max(0, jellyTime - dt * 0.0024);

    const fps = getLiveFps();
    fpsBadge.textContent = `${fps.toFixed(1)} FPS`;
    frameAccumMs += dt;
    const frameDur = 1000 / fps;
    if (frameAccumMs >= frameDur) {
      frameAccumMs %= frameDur;
      const bank = SPRITE_BANK[currentState] || SPRITE_BANK.idle;
      animFrameIdx = (animFrameIdx + 1) % (bank.frames.length || 1);
    }

    ambientTimer += dt;
    if (currentState === 'idle' && ambientTimer > 1600) {
      ambientTimer = 0; spawnCanvasParticles('✦', '#FFC845', 1, 'up');
    } else if (currentState === 'typing' && ambientTimer > 320) {
      ambientTimer = 0; spawnCanvasParticles(['0', '1', '✦'][Math.floor(Math.random() * 3)], '#FFC845', 1, 'up');
    } else if (currentState === 'overload' && ambientTimer > 220) {
      ambientTimer = 0; spawnCanvasParticles(Math.random() < 0.5 ? '⚡' : '💨', '#FF4DA6', 1, 'up');
    } else if (currentState === 'tokenOut' && ambientTimer > 420) {
      ambientTimer = 0; spawnCanvasParticles(Math.random() < 0.25 ? '🪙' : '💧', '#67E8F9', 1, 'down');
    } else if (currentState === 'thinking' && ambientTimer > 900) {
      ambientTimer = 0; spawnCanvasParticles(Math.random() < 0.5 ? '💡' : '✦', '#FFC845', 1, 'up');
    } else if (currentState === 'tool' && ambientTimer > 480) {
      ambientTimer = 0; spawnCanvasParticles(Math.random() < 0.5 ? '🔧' : '⚡', '#67E8F9', 1, 'up');
    } else if (currentState === 'approval' && ambientTimer > 650) {
      ambientTimer = 0; spawnCanvasParticles(Math.random() < 0.5 ? '🚩' : '✦', '#FFC845', 1, 'up');
    } else if (currentState === 'done' && ambientTimer > 340) {
      ambientTimer = 0; spawnCanvasParticles(['💖', '✨', '✦'][Math.floor(Math.random() * 3)], '#FF4DA6', 1, 'up');
    } else if (currentState === 'petting' && ambientTimer > 460) {
      ambientTimer = 0; spawnCanvasParticles(Math.random() < 0.65 ? '💖' : '✦', '#FF4DA6', 1, 'up');
    } else if (currentState === 'eating' && ambientTimer > 560) {
      ambientTimer = 0; spawnCanvasParticles(Math.random() < 0.55 ? '🐟' : '💖', '#FFC845', 1, 'up');
    } else if (currentState === 'slacking' && ambientTimer > 950) {
      ambientTimer = 0; spawnCanvasParticles(Math.random() < 0.55 ? '🫧' : '🐠', '#67E8F9', 1, 'up');
    } else if (currentState === 'sleepy' && ambientTimer > 1350) {
      ambientTimer = 0; spawnCanvasParticles(Math.random() < 0.5 ? 'Z' : 'z', '#C4B5FD', 1, 'up');
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx; p.y += p.vy; p.life -= dt * 0.0012;
      if (p.life <= 0) particles.splice(i, 1);
    }

    const bank = SPRITE_BANK[currentState] || SPRITE_BANK.idle;
    const curFrame = bank.frames[animFrameIdx % (bank.frames.length || 1)] || SPRITE_BANK.idle.frames[0];

    if (zeroGMode) {
      updateZeroGPhysics();
      drawSpriteOnCanvas(zerogCtx, zerogCanvas.width, zerogCanvas.height, curFrame, (zg.rot * Math.PI) / 180);
    } else if (miniMode) {
      drawSpriteOnCanvas(miniCtx, miniCanvas.width, miniCanvas.height, curFrame, 0);
    } else {
      drawSpriteOnCanvas(hajimiCtx, hajimiCanvas.width, hajimiCanvas.height, curFrame, 0);
    }

    if (!spriteModal.classList.contains('hidden')) {
      STATE_KEYS.forEach((st) => {
        const mc = document.getElementById(`mini-anim-${st}`);
        if (mc) {
          const mctx = mc.getContext('2d');
          const mf = SPRITE_BANK[st].frames[animFrameIdx % (SPRITE_BANK[st].frames.length || 1)];
          mctx.clearRect(0, 0, mc.width, mc.height);
          if (mf) mctx.drawImage(mf, 0, 0, mc.width, mc.height);
        }
      });
    }

    requestAnimationFrame(mainAnimLoop);
  }

  // =======================================================================
  // Petting, Eating, Parabolic Feeding, Drag-Feed, Wand
  // =======================================================================
  const PET_LINES = ['呼噜呼噜~ 摸头好舒服喵！💖', '贴贴~ 呆毛要翘起来啦！✦', '再摸两下干活翻倍喵！', '粉金异色瞳比心 ♥'];

  function doPet() {
    touchActivity();
    triggerJelly();
    petCombo++;
    clearTimeout(comboTimer);
    comboTimer = setTimeout(() => { petCombo = 0; $('combo-badge').classList.add('hidden'); }, 2200);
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
    setState('petting', { lockMs: 2200, autoRevertMs: 2200, revertMood: 'idle', persist: false });
    spawnCanvasParticles('💖', '#FF4DA6', 4, 'up');
    spawnCanvasParticles('✦', '#FFC845', 2, 'up');
    say(PET_LINES[Math.floor(Math.random() * PET_LINES.length)]);
    scheduleSave();
  }

  hajimiPerch.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    if (!wandMode) doPet();
  });
  miniCanvasWrap.addEventListener('click', () => doPet());
  miniCanvasWrap.addEventListener('dblclick', () => toggleMini(false));

  let lastRubX = null, rubDist = 0;
  hajimiPerch.addEventListener('mousemove', (e) => {
    if (wandMode) return;
    if (lastRubX !== null) {
      rubDist += Math.abs(e.clientX - lastRubX);
      if (rubDist > 48) { rubDist = 0; doPet(); }
    }
    lastRubX = e.clientX;
  });
  hajimiPerch.addEventListener('mouseleave', () => { lastRubX = null; rubDist = 0; });
  $('toy-pet').addEventListener('click', doPet);

  function launchProjectile(fromEl, emoji, onHit) {
    const r1 = fromEl.getBoundingClientRect();
    const r2 = hajimiPerch.getBoundingClientRect();
    const sx = r1.left + r1.width / 2, sy = r1.top + r1.height / 2;
    const ex = r2.left + r2.width / 2, ey = r2.top + r2.height / 2;
    const proj = document.createElement('div');
    proj.className = 'flying-projectile';
    proj.textContent = emoji;
    document.body.appendChild(proj);
    const start = performance.now(), dur = 360;
    function step(now) {
      const t = Math.min(1, (now - start) / dur);
      proj.style.left = `${sx + (ex - sx) * t}px`;
      proj.style.top = `${sy + (ey - sy) * t - 66 * Math.sin(Math.PI * t)}px`;
      proj.style.transform = `translate(-50%, -50%) scale(${1.15 - 0.35 * t}) rotate(${t * 360}deg)`;
      if (t < 1) requestAnimationFrame(step);
      else { proj.remove(); if (onHit) onHit(); }
    }
    requestAnimationFrame(step);
  }

  function applyToy(toy) {
    touchActivity();
    if (toy === 'fish') {
      SFX.fish(); tokenPct = Math.min(100, tokenPct + 35); affinityXp += 15; renderBars();
      setState('eating', { lockMs: 3500, autoRevertMs: 3500, revertMood: 'idle', persist: true });
      triggerJelly(); spawnCanvasParticles('🐟', '#FFC845', 5, 'up'); spawnCanvasParticles('💖', '#FF4DA6', 3, 'up');
      say('嚼嚼嚼！金黄鲷鱼烧超香，Token +35% 🐟');
    } else if (toy === 'coin') {
      SFX.coin(); tokenPct = Math.min(100, tokenPct + 50); affinityXp += 12; renderBars();
      setState('done', { lockMs: 3200, autoRevertMs: 3200, revertMood: 'idle', persist: true });
      triggerJelly(); spawnCanvasParticles('🪙', '#FFC845', 7, 'up');
      say('叮铃铃！钱包鼓起来啦！Token +50% ✨');
    } else if (toy === 'overclock') {
      SFX.overload(); tempPct = Math.min(100, Math.max(92, tempPct + 35)); renderBars();
      setState('overload', { lockMs: 7000, persist: true });
      spawnCanvasParticles('⚡', '#FFC845', 5, 'up'); spawnCanvasParticles('💨', '#FF4DA6', 4, 'up');
      say('过载啦！快点❄️散热扇救猫！🔥');
    } else if (toy === 'cool') {
      SFX.cool(); tempPct = Math.max(15, tempPct - 35); renderBars();
      spawnCanvasParticles('❄️', '#67E8F9', 7, 'up');
      if (tempPct < 85 && currentState === 'overload') {
        setState('idle', { lockMs: 4000, persist: true });
        say('呼——凉快下来啦！散热成功 ❄️');
      } else {
        triggerJelly(); say('冰冰凉凉好舒服喵~ ❄️'); scheduleSave(true);
      }
    }
  }

  const dragGhost = $('drag-ghost');
  let dragging = null;
  document.querySelectorAll('.toy-draggable').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => {
      touchActivity();
      dragging = { toy: btn.dataset.toy, emoji: btn.dataset.emoji, btn, sx: e.clientX, sy: e.clientY, moved: false };
    });
  });
  window.addEventListener('mousemove', (e) => {
    if (dragging) {
      if (!dragging.moved && Math.hypot(e.clientX - dragging.sx, e.clientY - dragging.sy) > 8) {
        dragging.moved = true; dragGhost.textContent = dragging.emoji; dragGhost.style.display = 'block';
      }
      if (dragging.moved) { dragGhost.style.left = `${e.clientX}px`; dragGhost.style.top = `${e.clientY}px`; }
    }
    if (wandMode && !zeroGMode && !miniMode) {
      wandStar.style.display = 'block';
      wandStar.style.left = `${e.clientX}px`;
      wandStar.style.top = `${e.clientY}px`;
      const r = hajimiPerch.getBoundingClientRect();
      const dx = Math.max(-20, Math.min(20, (e.clientX - (r.left + r.width / 2)) * 0.14));
      const dy = Math.max(-12, Math.min(8, (e.clientY - (r.top + r.height / 2)) * 0.08));
      wandOffset = { x: dx, y: dy, rot: dx * 0.012 };
    }
    if (zeroGMode) {
      const r = zerogPet.getBoundingClientRect();
      const over = zg.drag || (e.clientX >= r.left - 14 && e.clientX <= r.right + 14 && e.clientY >= r.top - 14 && e.clientY <= r.bottom + 40);
      const nextIgnore = !over;
      if (nextIgnore !== lastClickThrough) {
        lastClickThrough = nextIgnore;
        api.setClickThrough(nextIgnore);
      }
    }
  });
  window.addEventListener('mouseup', (e) => {
    if (!dragging) return;
    const d = dragging;
    dragging = null;
    dragGhost.style.display = 'none';
    if (!d.moved) { launchProjectile(d.btn, d.emoji, () => applyToy(d.toy)); return; }
    const r = hajimiPerch.getBoundingClientRect();
    if (e.clientX >= r.left - 28 && e.clientX <= r.right + 28 && e.clientY >= r.top - 28 && e.clientY <= r.bottom + 28) {
      applyToy(d.toy);
    }
  });

  $('toy-wand').addEventListener('click', () => {
    touchActivity();
    wandMode = !wandMode;
    $('toy-wand').classList.toggle('wand-on', wandMode);
    if (wandMode) { SFX.pet(4); say('喵？！星光点别跑！抓住你！✨'); }
    else { wandStar.style.display = 'none'; wandOffset = { x: 0, y: 0, rot: 0 }; }
  });

  // =======================================================================
  // Full-Desktop ZERO-G Mode
  // =======================================================================
  const zg = { x: 100, y: 180, vx: 2.5, vy: -2.1, rot: 0, vrot: 0.4, drag: false, lx: 0, ly: 0 };

  function updateZeroGPhysics() {
    if (!zg.drag) {
      zg.x += zg.vx; zg.y += zg.vy; zg.rot += zg.vrot;
      zg.vx *= 0.996; zg.vy *= 0.996; zg.vrot *= 0.985;
      if (Math.hypot(zg.vx, zg.vy) < 0.85) {
        zg.vx += (Math.random() - 0.5) * 0.18;
        zg.vy += (Math.random() - 0.5) * 0.18;
      }
      const maxX = Math.max(12, window.innerWidth - 150);
      const maxY = Math.max(12, window.innerHeight - 176);
      let hit = false;
      if (zg.x <= 6) { zg.x = 6; zg.vx = Math.abs(zg.vx) * 0.88 + 0.9; hit = true; }
      if (zg.x >= maxX) { zg.x = maxX; zg.vx = -Math.abs(zg.vx) * 0.88 - 0.9; hit = true; }
      if (zg.y <= 6) { zg.y = 6; zg.vy = Math.abs(zg.vy) * 0.88 + 0.9; hit = true; }
      if (zg.y >= maxY) { zg.y = maxY; zg.vy = -Math.abs(zg.vy) * 0.88 - 0.9; hit = true; }
      if (hit) { SFX.pet(2); triggerJelly(); zg.vrot = (Math.random() - 0.5) * 2.4; spawnCanvasParticles('✦', '#67E8F9', 3, 'up'); }
    }
    zerogPet.style.left = `${Math.round(zg.x)}px`;
    zerogPet.style.top = `${Math.round(zg.y)}px`;
  }

  async function toggleZeroG(forceOff = false) {
    touchActivity();
    const target = forceOff ? false : !zeroGMode;
    if (target === zeroGMode) return;
    if (target) {
      wandMode = false;
      wandStar.style.display = 'none';
      $('toy-wand').classList.remove('wand-on');
      wandOffset = { x: 0, y: 0, rot: 0 };
      const res = await api.setZeroG(true);
      zeroGMode = true;
      lastClickThrough = true;
      if (res && res.dockOriginRelative) {
        zg.x = Math.max(16, res.dockOriginRelative.x + 24);
        zg.y = Math.max(16, res.dockOriginRelative.y + 40);
      }
      zg.vx = 2.8; zg.vy = -2.4; zg.rot = 0;
      applyThemeAndChrome();
      zerogPet.style.display = 'block';
      SFX.zerog();
      say('失重漫游中！拖我可以抛掷，点我回到工位~ 🪐', 3200);
    } else {
      zeroGMode = false;
      zerogPet.style.display = 'none';
      await api.setZeroG(false);
      applyThemeAndChrome();
      triggerJelly();
      say('安全降落回工位啦！✦');
    }
  }

  $('btn-zerog').addEventListener('click', () => toggleZeroG(false));
  $('btn-zerog-dock').addEventListener('click', (e) => { e.stopPropagation(); toggleZeroG(true); });
  zerogPet.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) return;
    touchActivity();
    zg.drag = true; zg.lx = e.clientX; zg.ly = e.clientY;
    lastClickThrough = false; api.setClickThrough(false);
    say('哇被抓住了！松手抛出去喵~', 1400);
  });
  window.addEventListener('mousemove', (e) => {
    if (!zg.drag) return;
    const dx = e.clientX - zg.lx, dy = e.clientY - zg.ly;
    zg.x += dx; zg.y += dy; zg.vx = dx * 0.65; zg.vy = dy * 0.65; zg.vrot = dx * 0.12;
    zg.lx = e.clientX; zg.ly = e.clientY;
  });
  window.addEventListener('mouseup', () => { zg.drag = false; });

  // =======================================================================
  // Top Bar Buttons & 12-State Manual Pills
  // =======================================================================
  async function toggleMini(force) {
    touchActivity();
    const next = typeof force === 'boolean' ? force : !miniMode;
    miniMode = await api.setMini(next);
    applyThemeAndChrome();
  }

  $('btn-mini').addEventListener('click', () => toggleMini(true));
  $('btn-expand-mini').addEventListener('click', () => toggleMini(false));
  $('btn-theme').addEventListener('click', () => {
    touchActivity();
    theme = theme === 'night' ? 'pastel' : 'night';
    applyThemeAndChrome();
    SFX.pet(2);
    scheduleSave(true);
  });
  $('btn-sfx').addEventListener('click', () => {
    touchActivity();
    SFX.toggle();
    applyThemeAndChrome();
    scheduleSave(true);
  });
  async function toggleTopmost() {
    touchActivity();
    alwaysOnTop = await api.setTopmost(!alwaysOnTop);
    applyThemeAndChrome();
    showToast(alwaysOnTop ? '📌 已开启始终置顶' : '已取消置顶');
  }
  $('btn-pin').addEventListener('click', toggleTopmost);
  $('btn-pin-mini').addEventListener('click', toggleTopmost);
  $('btn-hide').addEventListener('click', () => api.hide());

  document.querySelectorAll('.state-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      touchActivity();
      const s = btn.dataset.state;
      setState(s, { lockMs: 8000, persist: true });
      if (s === 'overload') SFX.overload();
      else if (s === 'tokenOut') SFX.cry();
      else if (s === 'typing' || s === 'tool') SFX.key();
      else if (s === 'done') SFX.fanfare();
      else if (s === 'approval') SFX.chime();
      else if (s === 'eating') SFX.fish();
      else SFX.pet(1);
      say(STATE_SPEECH[s] || '', 3200);
    });
  });

  // =======================================================================
  // 12-State Sprite Manager Modal
  // =======================================================================
  function renderManagerSlots() {
    modalSlotsContainer.innerHTML = '';
    STATE_KEYS.forEach((st) => {
      const bank = SPRITE_BANK[st];
      const card = document.createElement('div');
      card.className = `slot-card q-card${swapSourceSlot === st ? ' slot-swap-selected' : ''}`;
      card.innerHTML = `
        <div class="slot-head">
          <div class="slot-meta">
            <div class="slot-thumb"><canvas id="mini-anim-${st}" width="96" height="96" class="pixel-canvas"></canvas></div>
            <div>
              <div class="slot-title">${STATE_LABELS[st]}</div>
              <div class="slot-sub">${bank.isCustom ? '自定义导入' : '预装高清去底帧'} · ${bank.frames.length}帧 · ${BASE_FPS[st]} FPS</div>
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
        const f = e.target.files[0]; if (!f) return;
        const slot = inp.dataset.slot;
        const dataUrl = await fileToDataUrl(f);
        const img = await loadImage(dataUrl);
        const { frames, is2x2 } = sliceAndAlignSpriteSheet(img, null);
        SPRITE_BANK[slot] = { frames, rawDataUrl: dataUrl, is2x2, isCustom: true };
        updateStageBatchBadge(); renderManagerSlots(); SFX.coin();
        showToast(`✨ 已更新【${STATE_LABELS[slot]}】`);
      });
    });

    modalSlotsContainer.querySelectorAll('.btn-toggle-grid').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slot = btn.dataset.slot, bank = SPRITE_BANK[slot];
        if (!bank.rawDataUrl) return;
        const next2x2 = !bank.is2x2;
        const img = await loadImage(bank.rawDataUrl);
        const { frames } = sliceAndAlignSpriteSheet(img, next2x2);
        SPRITE_BANK[slot] = { ...bank, frames, is2x2: next2x2 };
        renderManagerSlots(); SFX.pet(2);
      });
    });

    modalSlotsContainer.querySelectorAll('.btn-swap').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = btn.dataset.slot;
        if (!swapSourceSlot) { swapSourceSlot = slot; renderManagerSlots(); showToast(`已选中【${STATE_LABELS[slot]}】`); }
        else if (swapSourceSlot === slot) { swapSourceSlot = null; renderManagerSlots(); }
        else {
          const a = swapSourceSlot, tmp = SPRITE_BANK[a];
          SPRITE_BANK[a] = SPRITE_BANK[slot]; SPRITE_BANK[slot] = tmp;
          swapSourceSlot = null; renderManagerSlots(); SFX.coin();
          showToast(`🔄 已互换【${STATE_LABELS[a]}】与【${STATE_LABELS[slot]}】`);
        }
      });
    });
  }

  async function openModal() {
    touchActivity();
    swapSourceSlot = null;
    await api.setModal(true);
    renderManagerSlots();
    spriteModal.classList.remove('hidden');
  }

  async function closeModal() {
    spriteModal.classList.add('hidden');
    await api.setModal(false);
  }

  $('btn-open-manager').addEventListener('click', openModal);
  $('btn-stage-batch').addEventListener('click', (e) => { e.stopPropagation(); openModal(); });
  $('btn-close-modal').addEventListener('click', closeModal);
  $('btn-done-modal').addEventListener('click', closeModal);

  $('speed-slider').addEventListener('input', (e) => {
    speedMultiplier = parseFloat(e.target.value);
    $('speed-readout').textContent = `${speedMultiplier.toFixed(1)}x`;
    scheduleSave();
  });
  $('btn-reset-sprites').addEventListener('click', async () => {
    await loadPreloadedSprites();
    swapSourceSlot = null;
    renderManagerSlots();
    showToast('↺ 已恢复预装 12 套序列帧');
  });

  // =======================================================================
  // Real-time Antigravity Hook Sync + Idle Easter Eggs (slacking / sleepy)
  // =======================================================================
  function handleLiveState(data) {
    if (!data || typeof data !== 'object') return;
    if (typeof data.updatedAt === 'number' && data.updatedAt <= liveUpdatedAt) return;
    liveUpdatedAt = data.updatedAt || Date.now();
    liveEvent = data.event || null;
    touchActivity();
    updateStageBatchBadge();
    if (Date.now() < manualLockUntil) return;
    if (typeof data.tokenPct === 'number') tokenPct = data.tokenPct;
    if (typeof data.tempPct === 'number') tempPct = data.tempPct;
    renderBars();
    if (STATE_KEYS.includes(data.mood)) {
      const autoRevertMs = typeof data.autoRevertMs === 'number' && data.autoRevertMs > 0 ? data.autoRevertMs : 0;
      const revertMood = STATE_KEYS.includes(data.revertMood) ? data.revertMood : 'idle';
      setState(data.mood, { autoRevertMs, revertMood, persist: false });
      if (data.mood === 'done') SFX.fanfare();
      else if (data.mood === 'approval') SFX.chime();
    }
    if (data.speech) say(data.speech, 3200);
  }

  api.onLiveState(handleLiveState);
  api.onCommand((cmd) => {
    if (!cmd) return;
    if (cmd.type === 'topmost') { alwaysOnTop = Boolean(cmd.value); applyThemeAndChrome(); }
    if (cmd.type === 'mini') { miniMode = Boolean(cmd.value); applyThemeAndChrome(); }
  });

  // Natural cooldown
  setInterval(() => {
    if (currentState !== 'overload' && tempPct > 22) { tempPct -= 1; renderBars(); }
  }, 3200);

  // Idle easter-egg checker: 3m -> slacking, 8m (or 23:30-06:00 2m) -> sleepy
  setInterval(() => {
    if (Date.now() < manualLockUntil) return;
    if (currentState !== 'idle' && currentState !== 'slacking') return;
    const idleMs = Date.now() - lastActiveAt;
    const d = new Date();
    const hour = d.getHours();
    const min = d.getMinutes();
    const lateNight = (hour === 23 && min >= 30) || hour < 6;
    if ((lateNight && idleMs >= 2 * 60 * 1000) || idleMs >= 8 * 60 * 1000) {
      if (currentState !== 'sleepy') {
        setState('sleepy', { persist: false });
        say(STATE_SPEECH.sleepy, 4000);
      }
    } else if (currentState === 'idle' && idleMs >= 3 * 60 * 1000) {
      setState('slacking', { persist: false });
      say(STATE_SPEECH.slacking, 3600);
    }
  }, 5000);

  // =======================================================================
  // Boot
  // =======================================================================
  async function boot() {
    const bootData = await api.getBootstrap();
    const ps = bootData.petState || {};
    preloadedAssets = bootData.assets || {};
    theme = ps.theme === 'pastel' ? 'pastel' : 'night';
    SFX.setEnabled(Boolean(ps.sound));
    speedMultiplier = typeof ps.speedMul === 'number' ? Math.max(0.5, Math.min(2.0, ps.speedMul)) : 1.0;
    affinityXp = typeof ps.affinity === 'number' ? ps.affinity : 35;
    tokenPct = typeof ps.tokenPct === 'number' ? ps.tokenPct : 85;
    tempPct = typeof ps.tempPct === 'number' ? ps.tempPct : 22;
    alwaysOnTop = bootData.alwaysOnTop !== false;
    miniMode = Boolean(bootData.miniMode);
    $('speed-slider').value = String(speedMultiplier);
    $('speed-readout').textContent = `${speedMultiplier.toFixed(1)}x`;

    applyThemeAndChrome();
    renderBars();
    await loadPreloadedSprites();
    setState(STATE_KEYS.includes(ps.mood) ? ps.mood : 'idle', { persist: false });
    if (bootData.liveState) handleLiveState(bootData.liveState);
    say('12 态满血哈基米上线啦！快点新动作按钮试试喵~ ✦', 3600);
    requestAnimationFrame(mainAnimLoop);
  }

  boot();
})();
