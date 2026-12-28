(() => {
  const api = window.hajimiDesktop;
  const arbiter = window.HajimiSourceArbiter;
  const quotaHelper = window.HajimiQuotaState;
  const STATE_KEYS = [
    'idle', 'typing', 'overload', 'tokenOut',
    'thinking', 'tool', 'approval', 'done',
    'petting', 'eating', 'fileEating', 'slacking', 'sleepy',
    'transform',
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
    fileEating: '吃文件 (File Eating)',
    slacking: '摸鱼 (Slacking)',
    sleepy: '打盹 (Sleepy)',
    transform: '换装 (Transform)',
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
    fileEating: '啊呜~ 知识的味道！哈基米正在啃文件喵！',
    slacking: '趁羊总不注意偷偷逗会儿小金鱼喵~ 🐠',
    sleepy: '呼噜…深夜困困打盹中 Zzz… 💤',
    transform: '星光跃迁换装中！正在切换形态喵~ ✨🪄',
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
    fileEating: 3.2,
    slacking: 4.6,
    sleepy: 2.8,
    transform: 8.5,
  };

  const FORM_STATE_FALLBACK = {
    typing: ['tool', 'thinking', 'idle'],
    tool: ['typing', 'thinking', 'idle'],
    thinking: ['idle', 'typing', 'tool'],
    approval: ['thinking', 'idle'],
    overload: ['approval', 'tool', 'idle'],
    tokenOut: ['sleepy', 'idle'],
    done: ['petting', 'idle'],
    petting: ['done', 'idle'],
    eating: ['done', 'idle'],
    fileEating: ['eating', 'done', 'idle'],
    slacking: ['sleepy', 'idle'],
    sleepy: ['slacking', 'idle'],
    idle: ['thinking', 'done', 'tool'],
  };

  const ACTIVE_BUSY_MOODS = new Set(['thinking', 'typing', 'tool', 'approval', 'overload']);

  const FORMS_META = {};
  const FORM_BANKS = {};

  function ensureFormBank(formId) {
    if (!FORM_BANKS[formId]) {
      FORM_BANKS[formId] = {};
      STATE_KEYS.forEach((k) => {
        FORM_BANKS[formId][k] = { frames: [], rawDataUrl: null, is2x2: true, isCustom: false, hasNative: false };
      });
    }
    return FORM_BANKS[formId];
  }

  ensureFormBank('antigravity');
  ensureFormBank('codex');

  let sourceMode = 'auto'; // 'auto' | 'antigravity' | 'codex'
  let activeForm = 'antigravity';
  let activeSource = 'antigravity';
  let modalFormId = 'antigravity';
  let morphTime = 0;
  let isConflictActive = false;
  let lastUpdatedBySource = { antigravity: 0, codex: 0 };
  let sourceStates = { antigravity: null, codex: null };
  let transformState = {
    active: false,
    fromForm: 'antigravity',
    toForm: 'codex',
    startedAt: 0,
    durationMs: 900,
    pendingMood: 'idle',
    pendingAutoRevertMs: 0,
    pendingRevertMood: 'idle',
    pendingSpeech: '',
    timer: null,
  };

  let preloadedAssets = {};
  let currentState = 'idle';
  let tokenPct = 85;
  let tempPct = 22;
  let affinityXp = 35;
  let quotaInfo = quotaHelper.emptyQuotaInfo('starting');
  let quotaAlertState = quotaHelper.createQuotaAlertState();
  let quotaAlertActive = false;
  let quotaAlertDismissed = false;
  let quotaAlertReasons = [];
  let speedMultiplier = 1.0;
  let themeMode = 'system'; // 'system' | 'night' | 'pastel'
  let systemTheme = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'night' : 'pastel';
  function getEffectiveTheme() {
    return themeMode === 'system' ? systemTheme : themeMode;
  }
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMqChange = (e) => {
      systemTheme = e.matches ? 'night' : 'pastel';
      applyThemeAndChrome();
    };
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onMqChange);
    else if (typeof mq.addListener === 'function') mq.addListener(onMqChange);
  }
  let alwaysOnTop = true;
  let miniMode = false;
  let miniScale = 1.0;
  let miniScaleFlashTimer = null;
  let miniHoverTimer = null;
  let miniHoverLeaveTimer = null;
  let miniDragTilt = 0;
  let miniDragTiltTarget = 0;
  let miniLastDizzyAt = 0;
  let miniGazeTarget = { x: 0, y: 0, rot: 0 };
  let miniRubLastX = null;
  let miniRubDist = 0;
  let miniRubLastDir = 0;
  let miniRubFlips = 0;
  let miniRubLastMoveAt = 0;
  let miniRubLastTriggerAt = 0;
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
  const miniStage = $('mini-stage');
  const miniOrbLeft = document.querySelector('.mini-orb-left');
  const miniOrbRight = document.querySelector('.mini-orb-right');
  let miniScaleReqSeq = 0;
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
      transform() {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
          play(f, i === 4 ? 0.18 : 0.075, 'triangle', 0.045, i * 0.055);
        });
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

  function formHasAnyFrames(formId) {
    const bank = FORM_BANKS[formId];
    if (!bank) return false;
    return STATE_KEYS.some((k) => bank[k] && bank[k].frames.length > 0);
  }

  function getFormSlots(formId) {
    const metaSlots = FORMS_META[formId]?.slots;
    if (Array.isArray(metaSlots) && metaSlots.length > 0) {
      return metaSlots.filter((k) => STATE_KEYS.includes(k));
    }
    return STATE_KEYS;
  }

  function isMoodAllowedInForm(formId, mood) {
    if (formId === 'antigravity' || mood === 'transform') return true;
    const allowed = FORMS_META[formId]?.allowedStates;
    if (Array.isArray(allowed)) return allowed.includes(mood);
    return true;
  }

  function resolveVisualFormForMood(preferredForm, mood) {
    const f = FORMS_META[preferredForm] ? preferredForm : 'antigravity';
    return isMoodAllowedInForm(f, mood) ? f : 'antigravity';
  }

  function getFormNativeCount(formId) {
    const bank = FORM_BANKS[formId];
    if (!bank) return 0;
    return getFormSlots(formId).filter((k) => bank[k] && bank[k].hasNative && bank[k].frames.length > 0).length;
  }

  function getStateSpeech(stateKey) {
    const formSpeech = FORMS_META[activeForm]?.speech;
    if (formSpeech && typeof formSpeech[stateKey] === 'string' && formSpeech[stateKey]) {
      return formSpeech[stateKey];
    }
    return STATE_SPEECH[stateKey] || '';
  }

  function pickOneShotTransformFrame(frames, progress, { reverse = false, forPreview = false, frameIdx = 0 } = {}) {
    if (!frames || !frames.length) return null;
    if (forPreview || !transformState.active) {
      return frames[frameIdx % frames.length];
    }
    const clampedP = Math.min(1, Math.max(0, progress));
    const step = Math.min(frames.length - 1, Math.floor(clampedP * frames.length));
    const idx = reverse ? Math.max(0, frames.length - 1 - step) : step;
    return frames[idx];
  }

  function resolveRenderFrame(formId, stateKey, frameIdx, { forPreview = false } = {}) {
    if (stateKey === 'transform') {
      const p = transformState.active
        ? Math.min(1, Math.max(0, (performance.now() - transformState.startedAt) / transformState.durationMs))
        : ((performance.now() % 900) / 900);

      const targetDirect = FORM_BANKS[formId]?.transform;
      if (targetDirect && targetDirect.frames.length > 0) {
        return {
          frame: pickOneShotTransformFrame(targetDirect.frames, p, { reverse: false, forPreview, frameIdx }),
          isPlaceholder: false,
          filter: '',
          nativeCount: getFormNativeCount(formId),
          isTransformSprite: true,
          useProceduralTransform: false,
          transformProgress: p,
        };
      }
      for (const otherId of Object.keys(FORM_BANKS)) {
        if (otherId === formId) continue;
        const otherTr = FORM_BANKS[otherId]?.transform;
        if (otherTr && otherTr.frames.length > 0) {
          const reverse = Boolean(
            !forPreview
            && transformState.active
            && transformState.fromForm === otherId
            && transformState.toForm === 'antigravity',
          );
          return {
            frame: pickOneShotTransformFrame(otherTr.frames, p, { reverse, forPreview, frameIdx }),
            isPlaceholder: false,
            filter: '',
            nativeCount: getFormNativeCount(formId),
            isTransformSprite: true,
            useProceduralTransform: false,
            transformProgress: p,
          };
        }
      }
      const showFormId = p < 0.5 ? transformState.fromForm : transformState.toForm;
      const poseKey = (transformState.pendingMood && transformState.pendingMood !== 'transform')
        ? transformState.pendingMood
        : 'idle';
      const inner = resolveRenderFrame(showFormId, poseKey, frameIdx);
      return {
        ...inner,
        isTransformSprite: false,
        useProceduralTransform: true,
        transformProgress: p,
      };
    }

    const bank = FORM_BANKS[formId];
    const direct = bank?.[stateKey];
    if (direct && direct.frames.length > 0) {
      return {
        frame: direct.frames[frameIdx % direct.frames.length],
        isPlaceholder: false,
        filter: '',
        nativeCount: getFormNativeCount(formId),
        isTransformSprite: false,
        useProceduralTransform: false,
        transformProgress: 0,
      };
    }

    if (formId !== 'antigravity' && formHasAnyFrames(formId)) {
      const chain = FORM_STATE_FALLBACK[stateKey] || [];
      for (const fallbackKey of chain) {
        const fb = bank[fallbackKey];
        if (fb && fb.frames.length > 0) {
          return {
            frame: fb.frames[frameIdx % fb.frames.length],
            isPlaceholder: false,
            filter: '',
            nativeCount: getFormNativeCount(formId),
            isTransformSprite: false,
            useProceduralTransform: false,
            transformProgress: 0,
          };
        }
      }
      for (const anyKey of STATE_KEYS) {
        if (anyKey === 'transform') continue;
        const fb = bank[anyKey];
        if (fb && fb.frames.length > 0) {
          return {
            frame: fb.frames[frameIdx % fb.frames.length],
            isPlaceholder: false,
            filter: '',
            nativeCount: getFormNativeCount(formId),
            isTransformSprite: false,
            useProceduralTransform: false,
            transformProgress: 0,
          };
        }
      }
    }

    const agBank = ensureFormBank('antigravity');
    const agSlot = (agBank[stateKey]?.frames.length > 0 ? agBank[stateKey] : agBank.idle) || { frames: [] };
    const frame = agSlot.frames.length > 0 ? agSlot.frames[frameIdx % agSlot.frames.length] : null;
    return {
      frame,
      isPlaceholder: formId !== 'antigravity',
      filter: formId !== 'antigravity' ? (FORMS_META[formId]?.fallbackFilter || 'hue-rotate(152deg) saturate(1.22) brightness(1.06)') : '',
      nativeCount: getFormNativeCount(formId),
      isTransformSprite: false,
      useProceduralTransform: false,
      transformProgress: 0,
    };
  }

  function updateFormChrome() {
    document.documentElement.setAttribute('data-form', activeForm);
    const modeTag = sourceMode === 'auto' ? '自动' : '锁定';
    const isAgPriority = sourceMode === 'auto' && activeForm === 'antigravity' && isConflictActive;
    const badgeText = isAgPriority
      ? '✦ AG · 优先'
      : (activeForm === 'codex'
        ? `⚡ CODEX · ${modeTag}`
        : `✦ AG · ${modeTag}`);
    const brandBtn = $('brand-badge');
    if (brandBtn) {
      brandBtn.textContent = badgeText;
      const hint = isAgPriority
        ? '双 Agent 同时工作中：冲突保护生效，仅显示 Antigravity 状态（Codex 后台运行中）'
        : sourceMode === 'auto'
          ? '当前：自动联动（同时工作时优先 AG，点击切换为锁定 Codex 形态）'
          : sourceMode === 'codex'
            ? '当前：锁定 Codex 形态（点击切换为锁定 AG 形态）'
            : '当前：锁定 AG 形态（点击恢复自动联动）';
      brandBtn.title = hint;
    }
    updateStageBatchBadge();
  }

  function cancelTransform() {
    if (transformState.timer) {
      clearTimeout(transformState.timer);
      transformState.timer = null;
    }
    transformState.active = false;
    appFrame.classList.remove('transform-active');
  }

  function startFormTransform(nextFormId, {
    targetMood = null,
    autoRevertMs = 0,
    revertMood = 'idle',
    speech = '',
    forcePlay = false,
  } = {}) {
    const target = FORMS_META[nextFormId] ? nextFormId : 'antigravity';
    const fromForm = activeForm;
    if (fromForm === target && !forcePlay) {
      updateFormChrome();
      return false;
    }

    cancelTransform();
    const resolvedMood = (STATE_KEYS.includes(targetMood) && targetMood !== 'transform')
      ? targetMood
      : (currentState !== 'transform' ? currentState : 'idle');
    const durationMs = Number(FORMS_META[target]?.transformDurationMs) > 0
      ? Number(FORMS_META[target].transformDurationMs)
      : 900;

    transformState = {
      active: true,
      fromForm: fromForm === target ? (target === 'codex' ? 'antigravity' : 'codex') : fromForm,
      toForm: target,
      startedAt: performance.now(),
      durationMs,
      pendingMood: resolvedMood,
      pendingAutoRevertMs: autoRevertMs,
      pendingRevertMood: STATE_KEYS.includes(revertMood) ? revertMood : 'idle',
      pendingSpeech: speech || '',
      timer: null,
    };

    activeForm = target;
    morphTime = 1.0;
    currentState = 'transform';
    animFrameIdx = 0;
    updateFormChrome();
    triggerJelly();

    appFrame.classList.remove('form-morphing');
    void appFrame.offsetWidth;
    appFrame.classList.add('form-morphing', 'transform-active');
    setTimeout(() => appFrame.classList.remove('form-morphing'), 580);
    appFrame.classList.toggle('approval-alert', resolvedMood === 'approval');

    SFX.transform();
    if (target === 'codex') {
      spawnCanvasParticles('⚡', '#A78BFA', 7, 'up');
      spawnCanvasParticles('✨', '#FFC845', 6, 'up');
    } else {
      spawnCanvasParticles('🪄', '#FF4DA6', 6, 'up');
      spawnCanvasParticles('✦', '#FFC845', 6, 'up');
    }
    say(getStateSpeech('transform'), durationMs + 250);

    transformState.timer = setTimeout(() => {
      const doneMood = transformState.pendingMood || 'idle';
      const doneRevertMs = transformState.pendingAutoRevertMs || 0;
      const doneRevertMood = transformState.pendingRevertMood || 'idle';
      const doneSpeech = transformState.pendingSpeech || '';
      cancelTransform();
      setState(doneMood, { autoRevertMs: doneRevertMs, revertMood: doneRevertMood, persist: false });
      if (doneMood === 'done') SFX.fanfare();
      else if (doneMood === 'approval') SFX.chime();
      else if (doneMood === 'overload') SFX.overload();
      if (doneSpeech) say(doneSpeech, 3200);
    }, durationMs);
    return true;
  }

  function setForm(nextFormId, { triggerMorph = true, announce = false } = {}) {
    const target = FORMS_META[nextFormId] ? nextFormId : 'antigravity';
    const changed = target !== activeForm;
    if (changed && triggerMorph) {
      const meta = FORMS_META[target] || {};
      const landingMood = currentState !== 'transform' ? currentState : 'idle';
      startFormTransform(target, {
        targetMood: landingMood,
        speech: announce ? (meta.speech?.[landingMood] || `已切换为【${meta.name || target}】`) : '',
      });
      return;
    }
    activeForm = target;
    updateFormChrome();
  }

  async function loadFormSprites(formsBundle, { preserveCustom = true, onlyFormId = null } = {}) {
    if (!formsBundle || typeof formsBundle !== 'object') return;
    const entries = Object.entries(formsBundle);
    for (const [formId, meta] of entries) {
      if (onlyFormId && formId !== onlyFormId) continue;
      FORMS_META[formId] = meta;
      const bank = ensureFormBank(formId);
      const assets = meta.assets || {};
      await Promise.all(STATE_KEYS.map(async (k) => {
        if (preserveCustom && bank[k].isCustom) return;
        const src = assets[k];
        if (!src) {
          bank[k] = { frames: [], rawDataUrl: null, is2x2: true, isCustom: false, hasNative: false };
          return;
        }
        try {
          const img = await loadImage(src);
          const { frames } = sliceAndAlignSpriteSheet(img, true);
          bank[k] = { frames, rawDataUrl: src, is2x2: true, isCustom: false, hasNative: true };
        } catch (err) {
          console.warn('[Hajimi] preload failed:', formId, k, err);
          bank[k] = { frames: [], rawDataUrl: null, is2x2: true, isCustom: false, hasNative: false };
        }
      }));
    }
    if (!FORMS_META[modalFormId]) modalFormId = 'antigravity';
    updateFormChrome();
  }

  async function loadPreloadedSprites() {
    const agBank = ensureFormBank('antigravity');
    await Promise.all(STATE_KEYS.map(async (k) => {
      const src = preloadedAssets[k];
      if (!src) return;
      try {
        const img = await loadImage(src);
        const { frames } = sliceAndAlignSpriteSheet(img, true);
        agBank[k] = { frames, rawDataUrl: src, is2x2: true, isCustom: false, hasNative: true };
      } catch (err) {
        console.warn('[Hajimi] preload failed:', k, err);
      }
    }));
    updateStageBatchBadge();
  }

  function updateStageBatchBadge() {
    const bank = ensureFormBank(activeForm);
    const anyCustom = getFormSlots(activeForm).some((k) => bank[k].isCustom);
    const nativeCount = getFormNativeCount(activeForm);
    const totalSlots = getFormSlots(activeForm).length;
    const btn = $('btn-stage-batch');
    if (!btn) return;
    if (currentState === 'transform') {
      btn.classList.add('live-dot');
      btn.textContent = '🪄 换装变身中...';
    } else if (anyCustom) {
      btn.classList.remove('live-dot');
      btn.textContent = activeForm === 'codex' ? '⚡ 自定义 Codex 帧' : '🎞️ 自定义序列帧';
    } else if (activeForm === 'codex' && nativeCount === 0) {
      btn.classList.remove('live-dot');
      btn.textContent = '⚡ Codex 占位(待导入)';
    } else if (liveUpdatedAt > 0) {
      btn.classList.add('live-dot');
      const m = {
        SessionStart: '会话接入中',
        SessionEnd: '会话已收工',
        UserPromptSubmit: '思考推演中',
        PreInvocation: '思考/敲码中',
        PreToolUse: '执行工具中',
        PostToolUse: '工具联动中',
        PermissionRequest: '等待批准中',
        Interrupt: '已中断待命',
        Stop: '实时联动中',
      };
      const prefix = activeForm === 'codex' ? '⚡' : '●';
      btn.textContent = `${prefix} ${m[liveEvent] || '实时联动中'}`;
    } else {
      btn.classList.remove('live-dot');
      btn.textContent = activeForm === 'codex' ? `⚡ Codex (${nativeCount}/${totalSlots})` : `🎞️ ${totalSlots}套序列帧`;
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
    const eff = getEffectiveTheme();
    document.documentElement.setAttribute('data-theme', eff);
    const btnTheme = $('btn-theme');
    if (themeMode === 'system') {
      btnTheme.textContent = '🌓';
      btnTheme.title = `跟随系统（当前：${eff === 'night' ? '深色' : '浅色'}，点击固定深色）`;
    } else if (themeMode === 'night') {
      btnTheme.textContent = '🌙';
      btnTheme.title = '固定深色星夜（点击固定浅色）';
    } else {
      btnTheme.textContent = '🌸';
      btnTheme.title = '固定浅色樱紫（点击恢复跟随系统）';
    }
    $('btn-sfx').textContent = SFX.isEnabled() ? '🔊' : '🔇';
    $('btn-pin').classList.toggle('pinned', alwaysOnTop);
    $('btn-pin').title = alwaysOnTop ? '已始终置顶（点击取消）' : '未置顶（点击开启置顶）';
    fullShell.classList.toggle('hidden', miniMode || zeroGMode);
    miniView.classList.toggle('hidden', !miniMode || zeroGMode);
  }

  function isPointInRect(x, y, r) {
    return Boolean(r) && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  function getMiniPetHitRect() {
    if (!miniCanvasWrap || !miniMode || zeroGMode) return null;
    const r = miniCanvasWrap.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const padX = Math.round(r.width * 0.08);
    const padTop = Math.round(r.height * 0.07);
    const padBottom = Math.round(r.height * 0.05);
    return {
      left: Math.round(r.left + padX),
      top: Math.round(r.top + padTop),
      right: Math.round(r.right - padX),
      bottom: Math.round(r.bottom - padBottom),
    };
  }

  function getMiniOrbsHitRect() {
    if (!miniMode || zeroGMode || !miniView.classList.contains('hover-active') || !miniOrbLeft || !miniOrbRight) return null;
    const rL = miniOrbLeft.getBoundingClientRect();
    const rR = miniOrbRight.getBoundingClientRect();
    if (!rL.width || !rR.width) return null;
    return {
      left: Math.round(rL.left - 4),
      top: Math.round(Math.min(rL.top, rR.top) - 4),
      right: Math.round(rR.right + 4),
      bottom: Math.round(Math.max(rL.bottom, rR.bottom) + 4),
    };
  }

  function getMiniInteractiveRects() {
    const rects = [];
    const petRect = getMiniPetHitRect();
    if (petRect) rects.push(petRect);
    const orbsRect = getMiniOrbsHitRect();
    if (orbsRect) rects.push(orbsRect);
    return rects;
  }

  function isPointInMiniPet(x, y) {
    return isPointInRect(x, y, getMiniPetHitRect());
  }

  function syncMiniHitRegion() {
    if (!api.setMiniHitRegion || !miniMode || zeroGMode) return;
    const rects = getMiniInteractiveRects();
    const forceInteractive = Boolean(fileFeedChoosing || miniDrag);
    api.setMiniHitRegion({ rects, forceInteractive });
  }

  function setMiniHoverActive(active) {
    const next = Boolean(active);
    if (miniView.classList.contains('hover-active') === next) return;
    miniView.classList.toggle('hover-active', next);
    syncMiniHitRegion();
  }

  function applyMiniScale(scale, { flash = false } = {}) {
    const n = Number(scale);
    miniScale = Number.isFinite(n) ? Math.round(Math.max(0.75, Math.min(1.4, n)) * 100) / 100 : 1.0;
    document.documentElement.style.setProperty('--mini-wrap-size', `${Math.round(200 * miniScale)}px`);
    document.documentElement.style.setProperty('--mini-canvas-size', `${Math.round(194 * miniScale)}px`);
    syncMiniHitRegion();
    requestAnimationFrame(syncMiniHitRegion);
    if (flash) {
      const scaleEl = $('mini-stat-scale');
      const pillEl = $('mini-status-pill');
      if (scaleEl) {
        scaleEl.textContent = `🔍 ${Math.round(miniScale * 100)}%`;
        scaleEl.classList.remove('hidden');
      }
      if (pillEl) pillEl.classList.add('scale-flash');
      clearTimeout(miniScaleFlashTimer);
      miniScaleFlashTimer = setTimeout(() => {
        if (scaleEl) scaleEl.classList.add('hidden');
        if (pillEl) pillEl.classList.remove('scale-flash');
      }, 1400);
    }
  }

  function getRestingMood() {
    return (quotaAlertActive && sourceMode !== 'codex')
      ? quotaHelper.getDefaultIdleMood(true)
      : 'idle';
  }

  function resolveIdleMood(mood) {
    return mood === 'idle' ? getRestingMood() : mood;
  }

  function applyQuotaUpdate(nextQuota, { silent = false } = {}) {
    const wasActive = quotaAlertActive;
    const prevDismissSig = JSON.stringify(quotaAlertState);
    quotaInfo = (nextQuota && typeof nextQuota === 'object')
      ? nextQuota
      : quotaHelper.emptyQuotaInfo('offline');

    const rec = quotaHelper.reconcileQuotaAlert(quotaAlertState, quotaInfo);
    quotaAlertState = rec.alertState;
    quotaAlertActive = rec.active;
    quotaAlertDismissed = rec.dismissed;
    quotaAlertReasons = rec.reasons;

    if (quotaInfo.available && typeof quotaInfo.effectivePct === 'number') {
      tokenPct = Math.max(0, Math.min(100, Math.round(quotaInfo.effectivePct)));
    }

    if (JSON.stringify(quotaAlertState) !== prevDismissSig) {
      scheduleSave();
    }

    renderBars();

    if (silent || fileFeedActive || transformState.active || sourceMode === 'codex') {
      return;
    }

    const now = Date.now();
    if (quotaAlertActive && now >= manualLockUntil) {
      if (currentState === 'idle' || currentState === 'slacking' || currentState === 'sleepy') {
        if (activeForm !== 'antigravity') setForm('antigravity', { triggerMorph: false });
        setState('tokenOut', { persist: false });
        if (!wasActive) {
          SFX.cry();
          triggerJelly();
          spawnCanvasParticles('💧', '#67E8F9', 5, 'down');
          say(quotaHelper.buildLowQuotaSpeech(quotaInfo, quotaAlertReasons), 4600);
        }
      }
    } else if (wasActive && !quotaAlertActive && !quotaAlertDismissed && currentState === 'tokenOut' && now >= manualLockUntil) {
      setState('idle', { persist: false });
      SFX.chime();
      triggerJelly();
      spawnCanvasParticles('✨', '#FFC845', 6, 'up');
      say('额度恢复啦！钱包又鼓起来了喵~ ✨', 3600);
    }
  }

  function syncMiniOrbUrgency() {
    const coolOrb = $('mini-orb-cool');
    const fishOrb = $('mini-orb-fish');
    const showLowFish = Boolean(
      (quotaAlertActive && sourceMode !== 'codex')
      || (!quotaInfo.available && tokenPct <= 20)
      || currentState === 'tokenOut'
    );
    if (coolOrb) coolOrb.classList.toggle('orb-urgent', tempPct >= 85 || currentState === 'overload');
    if (fishOrb) {
      fishOrb.classList.toggle('orb-urgent', showLowFish);
      fishOrb.title = quotaAlertActive
        ? '喂鲷鱼烧（解除钱包空空状态）'
        : (quotaInfo.available ? '喂鲷鱼烧（投喂互动）' : '喂鲷鱼烧 (+35% Token)');
    }
  }

  function scheduleSave(immediate = false) {
    clearTimeout(saveTimer);
    const safeMood = currentState === 'transform' ? (transformState.pendingMood || getRestingMood()) : currentState;
    const run = () => {
      api.saveState({
        theme: themeMode,
        sound: SFX.isEnabled(),
        speedMul: speedMultiplier,
        affinity: affinityXp,
        tokenPct,
        tempPct,
        mood: safeMood,
        sourceMode,
        activeForm,
        alwaysOnTop,
        miniMode,
        manualLockUntil,
        quotaDismissal: quotaAlertState,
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
          const targetRevert = resolveIdleMood(revertMood);
          if (sourceMode === 'auto') {
            const curSnap = sourceStates[activeSource];
            if (curSnap && curSnap.mood === next && curSnap.autoRevertMs > 0) {
              // Ensure arbiter sees this snapshot as expired even if timers drift slightly
              sourceStates[activeSource] = { ...curSnap, mood: revertMood, autoRevertMs: 0, revertMood: null };
            }
            const switched = reconcileAutoSource({ allowMorph: true });
            if (switched) return;
          }
          if (targetRevert === 'tokenOut' && activeForm !== 'antigravity') {
            setForm('antigravity', { triggerMorph: false });
          }
          setState(targetRevert, { persist: false });
        }
      }, autoRevertMs);
    }

    document.querySelectorAll('.state-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.state === next);
    });
    appFrame.classList.toggle('approval-alert', next === 'approval');
    appFrame.classList.toggle('quota-low-alert', Boolean(quotaAlertActive && sourceMode !== 'codex' && next === 'tokenOut'));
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
    syncMiniOrbUrgency();
    if (persist) scheduleSave(true);
  }

  function renderBars() {
    tokenPct = Math.max(0, Math.min(100, Math.round(tokenPct)));
    tempPct = Math.max(15, Math.min(100, Math.round(tempPct)));

    const quotaRow = $('quota-row');
    const titleLbl = $('quota-title-label');
    const grpBadge = $('quota-group-badge');
    const disBadge = $('quota-dismissed-badge');
    const readout = $('quota-readout');
    const segBox = $('token-segments');
    const dualTracks = $('quota-dual-tracks');

    if (quotaRow) {
      quotaRow.title = quotaHelper.buildQuotaTooltip(quotaInfo, quotaAlertActive, quotaAlertDismissed);
    }

    if (quotaInfo && quotaInfo.available) {
      if (titleLbl) titleLbl.textContent = '🔋 AG 额度';
      if (grpBadge) {
        grpBadge.textContent = quotaInfo.shortGroupLabel || 'AG';
        grpBadge.classList.remove('hidden');
      }
      if (disBadge) disBadge.classList.toggle('hidden', !quotaAlertDismissed);
      if (segBox) segBox.classList.add('hidden');
      if (dualTracks) dualTracks.classList.remove('hidden');

      const p5 = quotaInfo.fiveHourPct;
      const pw = quotaInfo.weeklyPct;
      const clsFor = (v) => (v === null ? '' : v < quotaHelper.LOW_QUOTA_THRESHOLD ? ' quota-chip-low' : v < 30 ? ' quota-chip-warn' : '');
      if (readout) {
        readout.innerHTML = '';
        const c5 = document.createElement('span');
        c5.className = `quota-chip${clsFor(p5)}`;
        c5.textContent = `5h ${quotaHelper.formatQuotaPercent(p5)}`;
        const cw = document.createElement('span');
        cw.className = `quota-chip${clsFor(pw)}`;
        cw.textContent = `周 ${quotaHelper.formatQuotaPercent(pw)}`;
        readout.appendChild(c5);
        readout.appendChild(cw);
      }

      const f5 = $('quota-5h-fill');
      const fw = $('quota-weekly-fill');
      if (f5) {
        const w5 = p5 === null ? 0 : Math.max(0, Math.min(100, p5));
        f5.style.width = `${w5}%`;
        f5.className = `quota-mini-fill${p5 !== null && p5 < quotaHelper.LOW_QUOTA_THRESHOLD ? ' fill-low' : p5 !== null && p5 < 30 ? ' fill-warn' : ''}`;
      }
      if (fw) {
        const ww = pw === null ? 0 : Math.max(0, Math.min(100, pw));
        fw.style.width = `${ww}%`;
        fw.className = `quota-mini-fill fill-weekly${pw !== null && pw < quotaHelper.LOW_QUOTA_THRESHOLD ? ' fill-low' : pw !== null && pw < 30 ? ' fill-warn' : ''}`;
      }
    } else {
      if (titleLbl) titleLbl.textContent = '🔋 Token 能量';
      if (grpBadge) {
        grpBadge.textContent = '未连Monitor';
        grpBadge.classList.remove('hidden');
      }
      if (disBadge) disBadge.classList.add('hidden');
      if (segBox) segBox.classList.remove('hidden');
      if (dualTracks) dualTracks.classList.add('hidden');

      if (segBox) {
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
      }
      if (readout) {
        readout.innerHTML = '';
        const tv = document.createElement('span');
        tv.id = 'token-text';
        tv.className = 'token-val';
        tv.textContent = `${tokenPct}%`;
        readout.appendChild(tv);
      }
    }

    const tEl = $('temp-text');
    const tFill = $('temp-fill');
    tEl.textContent = `${tempPct}%`;
    tEl.style.color = tempPct >= 85 ? '#FF4DA6' : tempPct >= 55 ? '#F59E0B' : '#38BDF8';
    tFill.style.width = `${tempPct}%`;
    tFill.classList.toggle('temp-hot', tempPct >= 85);

    const lv = Math.min(9, Math.floor(affinityXp / 100) + 1);
    $('affinity-label').textContent = `Lv.${lv} 星穹铲屎官`;
    $('affinity-bar').style.width = `${affinityXp % 100}%`;

    const msToken = $('mini-stat-token');
    const msTemp = $('mini-stat-temp');
    const msLv = $('mini-stat-lv');
    const miniPill = $('mini-status-pill');
    if (msToken) {
      if (quotaInfo && quotaInfo.available) {
        const p5 = quotaInfo.fiveHourPct;
        const pw = quotaInfo.weeklyPct;
        const cls5 = p5 !== null && p5 < quotaHelper.LOW_QUOTA_THRESHOLD ? 'mini-quota-low' : p5 !== null && p5 < 30 ? 'mini-quota-warn' : '';
        const clsw = pw !== null && pw < quotaHelper.LOW_QUOTA_THRESHOLD ? 'mini-quota-low' : pw !== null && pw < 30 ? 'mini-quota-warn' : '';
        msToken.innerHTML = '';
        const s5 = document.createElement('span');
        if (cls5) s5.className = cls5;
        s5.textContent = `5h ${quotaHelper.formatQuotaPercent(p5)}`;
        const sep = document.createElement('span');
        sep.className = 'mini-stat-sep';
        sep.textContent = ' · ';
        const sw = document.createElement('span');
        if (clsw) sw.className = clsw;
        sw.textContent = `周${quotaHelper.formatQuotaPercent(pw)}`;
        msToken.appendChild(s5);
        msToken.appendChild(sep);
        msToken.appendChild(sw);
      } else {
        msToken.textContent = `🔋${tokenPct}%`;
      }
    }
    if (msTemp) msTemp.textContent = `🌡️${tempPct}%`;
    if (msLv) msLv.textContent = `Lv.${lv}`;
    if (miniPill) {
      miniPill.classList.toggle('quota-low-alert', Boolean(quotaAlertActive && sourceMode !== 'codex'));
    }
    appFrame.classList.toggle('quota-low-alert', Boolean(quotaAlertActive && sourceMode !== 'codex' && currentState === 'tokenOut'));
    syncMiniOrbUrgency();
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

  function drawSpriteOnCanvas(ctx, w, h, frameCanvas, extraRot = 0, filter = '', renderOpts = null) {
    ctx.clearRect(0, 0, w, h);
    const rotateAroundCenter = Boolean(renderOpts && renderOpts.rotateAroundCenter);
    if (!rotateAroundCenter) {
      ctx.save();
      ctx.fillStyle = 'rgba(45, 27, 84, 0.16)';
      ctx.beginPath();
      ctx.ellipse(w / 2, h - 18, w * 0.28, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const useProc = Boolean(renderOpts && renderOpts.useProceduralTransform);
    const isTrSprite = Boolean(renderOpts && renderOpts.isTransformSprite);
    const trP = useProc ? (renderOpts.transformProgress ?? 0.5) : 0;

    if (morphTime > 0 || (useProc && trP > 0.45)) {
      ctx.save();
      const ringProgress = useProc ? Math.max(0, (trP - 0.42) / 0.58) : (1 - morphTime);
      const ringAlpha = useProc ? Math.max(0, (1 - ringProgress) * 0.85) : Math.max(0, morphTime * 0.85);
      ctx.globalAlpha = ringAlpha;
      ctx.strokeStyle = activeForm === 'codex' ? '#A78BFA' : '#FF4DA6';
      ctx.lineWidth = Math.max(2, (1 - ringProgress) * 8);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * (0.18 + ringProgress * 0.34), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    let sx = 1, sy = 1, dy = 0;
    if (jellyTime > 0 && !isTrSprite) {
      const s = Math.sin(jellyTime * Math.PI * 3) * jellyTime * 0.22;
      sx = 1 + s; sy = 1 - s;
      dy = -Math.abs(Math.sin(jellyTime * Math.PI)) * 12;
    }
    if (useProc) {
      if (trP < 0.5) {
        sx = Math.max(0.12, Math.cos(trP * Math.PI));
        sy = 1 + Math.sin(trP * Math.PI) * 0.08;
        dy -= Math.sin(trP * Math.PI) * 18;
      } else {
        const t2 = (trP - 0.5) * 2;
        const pop = 1 + Math.sin(t2 * Math.PI) * 0.16;
        sx = (0.15 + 0.85 * Math.min(1, t2 * 1.15)) * pop;
        sy = pop;
        dy -= (1 - t2) * 14;
      }
    }

    const jx = currentState === 'overload' ? (Math.random() - 0.5) * 6 : 0;
    const jy = currentState === 'overload' ? (Math.random() - 0.5) * 4 : 0;

    ctx.save();
    if (rotateAroundCenter) {
      ctx.translate(w / 2 + jx, h / 2 + dy + jy);
      ctx.rotate(extraRot);
      ctx.scale(sx, sy);
    } else {
      ctx.translate(w / 2 + wandOffset.x + jx, h - 14 + dy + wandOffset.y + jy);
      ctx.rotate(wandOffset.rot + extraRot);
      ctx.scale(sx, sy);
    }
    ctx.shadowColor = 'rgba(45, 27, 84, 0.28)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;
    if (frameCanvas) {
      const drawSize = rotateAroundCenter ? w * 0.65 : w * 0.92;
      if (filter) ctx.filter = filter;
      if (rotateAroundCenter) {
        ctx.drawImage(frameCanvas, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
      } else {
        ctx.drawImage(frameCanvas, -drawSize / 2, -drawSize, drawSize, drawSize);
      }
      if (filter) ctx.filter = 'none';
    }
    ctx.restore();

    if (useProc && trP >= 0.38 && trP <= 0.62) {
      const flashAlpha = 1 - Math.abs(trP - 0.5) / 0.12;
      ctx.save();
      ctx.translate(w / 2, h / 2 - 4);
      ctx.globalAlpha = Math.max(0, Math.min(1, flashAlpha));
      const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, w * 0.44);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      grad.addColorStop(0.45, activeForm === 'codex' ? 'rgba(167, 139, 250, 0.72)' : 'rgba(255, 77, 166, 0.72)');
      grad.addColorStop(1, 'rgba(255, 200, 69, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.44, 0, Math.PI * 2);
      ctx.fill();

      const starR = w * (0.28 + flashAlpha * 0.16);
      const innerR = starR * 0.24;
      ctx.fillStyle = '#FFFBEB';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? starR : innerR;
        const ang = (i * Math.PI) / 4;
        const px = Math.cos(ang) * r;
        const py = Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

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
    if (morphTime > 0) morphTime = Math.max(0, morphTime - dt * 0.0018);

    const fps = getLiveFps();
    fpsBadge.textContent = `${fps.toFixed(1)} FPS`;
    frameAccumMs += dt;
    const frameDur = 1000 / fps;
    if (frameAccumMs >= frameDur) {
      frameAccumMs %= frameDur;
      const bank = ensureFormBank(activeForm);
      const activeLen = (bank[currentState]?.frames.length)
        || (ensureFormBank('antigravity')[currentState]?.frames.length)
        || 1;
      animFrameIdx = (animFrameIdx + 1) % activeLen;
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
    } else if (currentState === 'fileEating' && ambientTimer > 650) {
      ambientTimer = 0; spawnCanvasParticles('✨', '#FFC845', 1, 'up');
    } else if (currentState === 'slacking' && ambientTimer > 950) {
      ambientTimer = 0; spawnCanvasParticles(Math.random() < 0.55 ? '🫧' : '🐠', '#67E8F9', 1, 'up');
    } else if (currentState === 'sleepy' && ambientTimer > 1350) {
      ambientTimer = 0; spawnCanvasParticles(Math.random() < 0.5 ? 'Z' : 'z', '#C4B5FD', 1, 'up');
    } else if (currentState === 'transform' && ambientTimer > 140) {
      ambientTimer = 0;
      const chars = ['✨', '⚡', '✦'];
      const colors = ['#10B981', '#38BDF8', '#FFC845', '#FF4DA6'];
      spawnCanvasParticles(
        chars[Math.floor(Math.random() * chars.length)],
        colors[Math.floor(Math.random() * colors.length)],
        1,
        'up',
      );
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx; p.y += p.vy; p.life -= dt * 0.0012;
      if (p.life <= 0) particles.splice(i, 1);
    }

    const resolved = resolveRenderFrame(activeForm, currentState, animFrameIdx);
    const renderOpts = {
      useProceduralTransform: resolved.useProceduralTransform,
      transformProgress: resolved.transformProgress,
      isTransformSprite: resolved.isTransformSprite,
    };

    if (!miniDrag || !miniDrag.moved) {
      miniDragTiltTarget *= 0.82;
      if (Math.abs(miniDragTiltTarget) < 0.002) miniDragTiltTarget = 0;
    }
    miniDragTilt += (miniDragTiltTarget - miniDragTilt) * 0.22;
    if (Math.abs(miniDragTilt) < 0.001) miniDragTilt = 0;

    if (miniMode && !zeroGMode) {
      wandOffset.x += (miniGazeTarget.x - wandOffset.x) * 0.16;
      wandOffset.y += (miniGazeTarget.y - wandOffset.y) * 0.16;
      wandOffset.rot += (miniGazeTarget.rot - wandOffset.rot) * 0.16;
    }

    if (zeroGMode) {
      updateZeroGPhysics();
      drawSpriteOnCanvas(zerogCtx, zerogCanvas.width, zerogCanvas.height, resolved.frame, (zg.rot * Math.PI) / 180, resolved.filter, { ...renderOpts, rotateAroundCenter: true });
    } else if (miniMode) {
      drawSpriteOnCanvas(miniCtx, miniCanvas.width, miniCanvas.height, resolved.frame, miniDragTilt, resolved.filter, renderOpts);
    } else {
      drawSpriteOnCanvas(hajimiCtx, hajimiCanvas.width, hajimiCanvas.height, resolved.frame, 0, resolved.filter, renderOpts);
    }

    if (!spriteModal.classList.contains('hidden')) {
      getFormSlots(modalFormId).forEach((st) => {
        const mc = document.getElementById(`mini-anim-${st}`);
        if (mc) {
          const mctx = mc.getContext('2d');
          const mr = resolveRenderFrame(modalFormId, st, animFrameIdx, { forPreview: true });
          mctx.clearRect(0, 0, mc.width, mc.height);
          if (mr.frame) {
            if (mr.filter) mctx.filter = mr.filter;
            mctx.drawImage(mr.frame, 0, 0, mc.width, mc.height);
            if (mr.filter) mctx.filter = 'none';
          }
        }
      });
    }

    requestAnimationFrame(mainAnimLoop);
  }

  // =======================================================================
  // Petting, Eating, Parabolic Feeding, Drag-Feed, Wand
  // =======================================================================
  const PET_LINES = ['呼噜呼噜~ 摸头好舒服喵！💖', '贴贴~ 呆毛要翘起来啦！✦', '再摸两下干活翻倍喵！', '粉金异色瞳比心 ♥'];
  const ZONE_PET_CONFIG = {
    ears: {
      lines: ['唔！别乱扯呆毛，信号要歪掉啦喵！⚡', '猫耳很敏感的！再戳要炸毛了喵~ 💢✨', '摸头可以，呆毛是本体天线不许拔！📡'],
      particles: [['⚡', '#FFC845', 3], ['✦', '#FF4DA6', 2]],
    },
    cheek: {
      lines: ['蹭蹭掌心~ 脸颊贴贴最舒服啦喵！💖', '呼噜呼噜…粉金异色瞳朝你比心 ♥', '再揉两下脸蛋干活效率翻倍喵！✨'],
      particles: [['💖', '#FF4DA6', 4], ['🌸', '#F9A8D4', 2]],
    },
    belly: {
      lines: ['咕噜咕噜~ 露肚皮给你揉，今天特许喵！💖', '痒痒的哈哈！别挠肚肚啦喵~ 😆'],
      particles: [['💖', '#FF4DA6', 3], ['✦', '#FFC845', 3]],
    },
    tail: {
      lines: ['喵呀！尾巴不能随便捏啦！💨', '偷偷戳我小翅膀干嘛喵~ ✨'],
      particles: [['💨', '#67E8F9', 3], ['✨', '#FFC845', 2]],
    },
  };

  function doPet(options = {}) {
    if (fileFeedActive || fileFeedChoosing) return;
    const zone = options && typeof options.zone === 'string' ? options.zone : null;
    cancelTransform();
    if (activeForm !== 'antigravity') {
      setForm('antigravity', { triggerMorph: false });
    }
    touchActivity();
    triggerJelly();
    petCombo++;
    clearTimeout(comboTimer);
    comboTimer = setTimeout(() => {
      petCombo = 0;
      $('combo-badge').classList.add('hidden');
      const mb = $('mini-combo-badge');
      if (mb) mb.classList.add('hidden');
    }, 2200);
    if (petCombo >= 2) {
      const txt = `×${petCombo} 贴贴!`;
      const b = $('combo-badge');
      b.textContent = txt;
      b.classList.remove('hidden');
      const mb = $('mini-combo-badge');
      if (mb) {
        mb.textContent = txt;
        mb.classList.remove('hidden');
      }
    }
    if (currentState === 'tokenOut') {
      SFX.cry();
      say(
        quotaAlertActive
          ? quotaHelper.buildLowQuotaSpeech(quotaInfo, quotaAlertReasons)
          : '没币了呜呜…快喂我鲷鱼烧嘛 🐟😭',
        3400,
      );
      spawnCanvasParticles('💧', '#67E8F9', 4, 'down');
      return;
    }
    SFX.pet(petCombo);
    affinityXp += 12;
    renderBars();
    setState('petting', { lockMs: 2200, autoRevertMs: 2200, revertMood: getRestingMood(), persist: false });
    const zc = zone ? ZONE_PET_CONFIG[zone] : null;
    if (zc) {
      zc.particles.forEach(([ch, col, cnt]) => spawnCanvasParticles(ch, col, cnt, 'up'));
      say(zc.lines[Math.floor(Math.random() * zc.lines.length)]);
    } else {
      spawnCanvasParticles('💖', '#FF4DA6', 4, 'up');
      spawnCanvasParticles('✦', '#FFC845', 2, 'up');
      say(PET_LINES[Math.floor(Math.random() * PET_LINES.length)]);
    }
    scheduleSave();
  }

  function handleMiniClick(e) {
    if (fileFeedActive || fileFeedChoosing) return;
    if (currentState === 'overload') {
      applyToy('cool');
      return;
    }
    if (currentState === 'tokenOut') {
      applyToy('fish');
      return;
    }
    if (currentState === 'sleepy' || currentState === 'slacking') {
      const wasSleepy = currentState === 'sleepy';
      cancelTransform();
      touchActivity();
      SFX.chime();
      triggerJelly();
      setState('idle', { lockMs: 3000, persist: false });
      spawnCanvasParticles('❗', '#FF4DA6', 2, 'up');
      spawnCanvasParticles('✦', '#FFC845', 3, 'up');
      say(wasSleepy
        ? '喵呜？！被戳醒了！我没睡着，在后台编译呢… 😳'
        : '啊呀被发现了！这就收起小金鱼回去干活喵！💦', 3000);
      return;
    }
    const r = miniCanvasWrap.getBoundingClientRect();
    const relX = r.width > 0 ? (e.clientX - r.left) / r.width : 0.5;
    const relY = r.height > 0 ? (e.clientY - r.top) / r.height : 0.5;
    let zone = 'belly';
    if (relY < 0.36) zone = 'ears';
    else if (relY < 0.62) zone = 'cheek';
    else if (relX < 0.34 || relX > 0.66) zone = 'tail';
    doPet({ zone });
  }

  let fileFeedActive = false;
  let fileFeedChoosing = false;
  window.HajimiFileFeed.bind({
    getDropTarget(event) {
      if (zeroGMode) return zerogPet.contains(event.target) ? zerogPet : null;
      if (miniMode) return (miniCanvasWrap.contains(event.target) || isPointInMiniPet(event.clientX, event.clientY)) ? miniCanvasWrap : null;
      return (hajimiPerch.contains(event.target) || appFrame.contains(event.target)) ? hajimiPerch : null;
    },
    isSpriteImportOpen: () => !spriteModal.classList.contains('hidden'),
    onPickerChange(open) {
      fileFeedChoosing = open;
      if (open) {
        clearTimeout(miniHoverTimer);
        clearTimeout(miniHoverLeaveTimer);
        setMiniHoverActive(false);
        miniGazeTarget = { x: 0, y: 0, rot: 0 };
        resetMiniRub();
      }
      if (zeroGMode) {
        lastClickThrough = !open;
        api.setClickThrough(!open);
      } else if (miniMode) {
        syncMiniHitRegion();
      }
    },
    say,
    async onFeed(files, line, source) {
      const destinationName = source === 'codex' ? 'Codex' : 'Antigravity';
      const previousForm = activeForm;
      const previousMood = currentState;
      fileFeedActive = true;
      clearTimeout(miniHoverTimer);
      clearTimeout(miniHoverLeaveTimer);
      setMiniHoverActive(false);
      cancelTransform();
      touchActivity();
      setForm('antigravity', { triggerMorph: false });
      setState('fileEating', { lockMs: 2500, persist: false });
      SFX.fish();
      triggerJelly();
      spawnCanvasParticles('✨', '#FFC845', 5, 'up');
      say(line, 3000);
      try {
        const [result] = await Promise.all([api.feedFiles(files, source), new Promise(r => setTimeout(r, 1900))]);
        if (result.preview) say(`嚼嚼~ 已叼给 ${destinationName} 的预览聊天喵 ✨`, 4200);
        else if (result.ok) say(result.attached === result.count ? `嗝~ 已叼给 ${destinationName}，等你发话喵！` : `文件路径叼给 ${destinationName} 啦，等你发话喵！`, 4200);
        else say(result.error ? `呜… ${result.error}，文件还在原处喵！` : '呜… 找不到新聊天的碗，文件还在原处喵！', 4200);
      } catch {
        say('咳咳… 这口没送进去，再试一次喵！', 4200);
      } finally {
        fileFeedActive = false;
        manualLockUntil = 0;
        const latest = sourceStates[activeSource];
        const rawMood = latest ? arbiter.getEffectiveMood(latest, Date.now()) : previousMood;
        const mood = (STATE_KEYS.includes(rawMood) && rawMood !== 'transform') ? resolveIdleMood(rawMood) : getRestingMood();
        const form = latest?.form || previousForm;
        setForm(resolveVisualFormForMood(form, mood), { triggerMorph: false });
        setState(mood, { persist: false });
      }
    }
  });

  hajimiPerch.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    if (!wandMode) doPet();
  });
  // Distinguish a drag from the existing click and double-click interactions.
  let miniDrag = null;
  let suppressMiniClick = false;
  function resetMiniRub() {
    miniRubLastX = null;
    miniRubDist = 0;
    miniRubLastDir = 0;
    miniRubFlips = 0;
  }
  miniCanvasWrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || fileFeedChoosing) return;
    if (!isPointInMiniPet(e.clientX, e.clientY)) return;
    suppressMiniClick = false;
    const now = performance.now();
    miniDrag = {
      pointerId: e.pointerId,
      screenX: e.screenX,
      screenY: e.screenY,
      lastScreenX: e.screenX,
      lastMoveAt: now,
      shakeFlips: 0,
      lastShakeDir: 0,
      lastShakeAt: 0,
      offset: { x: e.clientX, y: e.clientY },
      moved: false,
    };
    syncMiniHitRegion();
    miniCanvasWrap.setPointerCapture(e.pointerId);
  });
  miniCanvasWrap.addEventListener('pointermove', (e) => {
    if (!miniDrag || e.pointerId !== miniDrag.pointerId) return;
    if (!miniDrag.moved) {
      if (Math.hypot(e.screenX - miniDrag.screenX, e.screenY - miniDrag.screenY) < 5) return;
      miniDrag.moved = true;
      suppressMiniClick = true;
      clearTimeout(miniHoverTimer);
      clearTimeout(miniHoverLeaveTimer);
      setMiniHoverActive(false);
      miniGazeTarget = { x: 0, y: 0, rot: 0 };
      resetMiniRub();
      api.dragMini('start', miniDrag.offset);
    } else {
      const now = performance.now();
      const dx = e.screenX - miniDrag.lastScreenX;
      miniDrag.lastScreenX = e.screenX;
      miniDrag.lastMoveAt = now;
      miniDragTiltTarget = Math.max(-0.32, Math.min(0.32, dx * 0.018));
      if (Math.abs(dx) >= 12) {
        const dir = dx > 0 ? 1 : -1;
        if (miniDrag.lastShakeDir !== 0 && dir !== miniDrag.lastShakeDir && now - miniDrag.lastShakeAt <= 450) {
          miniDrag.shakeFlips++;
        } else if (now - miniDrag.lastShakeAt > 450) {
          miniDrag.shakeFlips = 0;
        }
        miniDrag.lastShakeDir = dir;
        miniDrag.lastShakeAt = now;
        if (miniDrag.shakeFlips >= 4 && now - miniLastDizzyAt > 3500) {
          miniDrag.shakeFlips = 0;
          miniLastDizzyAt = now;
          SFX.cry();
          triggerJelly();
          spawnCanvasParticles('💫', '#FFC845', 4, 'up');
          spawnCanvasParticles('🌀', '#67E8F9', 3, 'up');
          say('呜哇别晃啦！猫脑 CPU 要摇成浆糊了喵~ 💫', 2800);
        }
      }
      api.dragMini('move');
    }
  });
  function finishMiniDrag(e) {
    if (!miniDrag || e.pointerId !== miniDrag.pointerId) return;
    if (miniDrag.moved) {
      api.dragMini('end');
      miniDragTiltTarget = 0;
      triggerJelly();
      spawnCanvasParticles('✦', '#FFC845', 2, 'up');
    }
    miniDrag = null;
    syncMiniHitRegion();
  }
  miniCanvasWrap.addEventListener('pointerup', finishMiniDrag);
  miniCanvasWrap.addEventListener('pointercancel', finishMiniDrag);
  miniCanvasWrap.addEventListener('lostpointercapture', finishMiniDrag);
  miniCanvasWrap.addEventListener('click', (e) => {
    if (!suppressMiniClick && isPointInMiniPet(e.clientX, e.clientY)) handleMiniClick(e);
  });
  miniCanvasWrap.addEventListener('dblclick', (e) => {
    if (!suppressMiniClick && !fileFeedChoosing && !fileFeedActive && isPointInMiniPet(e.clientX, e.clientY)) toggleMini(false);
  });
  miniCanvasWrap.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
  miniCanvasWrap.addEventListener('auxclick', (e) => {
    if (e.button !== 1 || !miniMode || zeroGMode || fileFeedChoosing || fileFeedActive) return;
    if (!isPointInMiniPet(e.clientX, e.clientY)) return;
    e.preventDefault();
    if (e.shiftKey) toggleZeroG(false);
    else triggerManualTransform();
  });
  miniCanvasWrap.addEventListener('contextmenu', (e) => {
    if (!miniMode || zeroGMode || fileFeedChoosing || fileFeedActive) return;
    if (!isPointInMiniPet(e.clientX, e.clientY)) return;
    e.preventDefault();
    if (api.showMiniMenu) api.showMiniMenu();
  });
  miniCanvasWrap.addEventListener('wheel', async (e) => {
    if (!miniMode || zeroGMode || miniDrag || fileFeedChoosing || fileFeedActive) return;
    if (!isPointInMiniPet(e.clientX, e.clientY)) return;
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.05 : -0.05;
    const target = Math.round(Math.max(0.75, Math.min(1.4, miniScale + step)) * 100) / 100;
    if (target === miniScale) return;
    const reqSeq = ++miniScaleReqSeq;
    applyMiniScale(target, { flash: true });
    if (api.setMiniScale) {
      const actual = await api.setMiniScale(target);
      if (reqSeq === miniScaleReqSeq) {
        applyMiniScale(actual, { flash: true });
      }
    }
  }, { passive: false });
  miniView.addEventListener('mousemove', (e) => {
    if (!miniMode || zeroGMode || miniDrag || fileFeedChoosing) return;
    const r = miniCanvasWrap.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const gx = Math.max(-9, Math.min(9, dx * 0.06));
    const gy = Math.max(-5, Math.min(4, dy * 0.035));
    miniGazeTarget = { x: gx, y: gy, rot: gx * 0.008 };

    const petRect = getMiniPetHitRect();
    const orbsRect = getMiniOrbsHitRect();
    const inPet = isPointInRect(e.clientX, e.clientY, petRect);
    const inOrbs = isPointInRect(e.clientX, e.clientY, orbsRect);
    const nextIgnore = !(inPet || inOrbs);
    if (nextIgnore !== lastClickThrough) {
      lastClickThrough = nextIgnore;
      api.setClickThrough(nextIgnore);
    }

    if (inPet) {
      clearTimeout(miniHoverLeaveTimer);
      if (!fileFeedActive && !miniView.classList.contains('hover-active') && !miniHoverTimer) {
        miniHoverTimer = setTimeout(() => {
          miniHoverTimer = null;
          if (!miniDrag && !fileFeedChoosing && !fileFeedActive && miniMode && !zeroGMode) {
            setMiniHoverActive(true);
          }
        }, 280);
      }
    } else if (inOrbs) {
      clearTimeout(miniHoverLeaveTimer);
    } else {
      clearTimeout(miniHoverTimer);
      miniHoverTimer = null;
      if (miniView.classList.contains('hover-active') && !miniHoverLeaveTimer) {
        miniHoverLeaveTimer = setTimeout(() => {
          miniHoverLeaveTimer = null;
          setMiniHoverActive(false);
        }, 140);
      }
    }
  });
  miniCanvasWrap.addEventListener('mousemove', (e) => {
    if (!miniMode || zeroGMode || miniDrag || fileFeedChoosing || fileFeedActive) return;
    if (!isPointInMiniPet(e.clientX, e.clientY)) {
      resetMiniRub();
      return;
    }
    const now = performance.now();
    if (now - miniRubLastMoveAt > 350) {
      miniRubDist = 0;
      miniRubFlips = 0;
      miniRubLastDir = 0;
    }
    miniRubLastMoveAt = now;
    if (miniRubLastX !== null) {
      const dx = e.clientX - miniRubLastX;
      if (Math.abs(dx) >= 2) {
        const dir = dx > 0 ? 1 : -1;
        if (miniRubLastDir !== 0 && dir !== miniRubLastDir) miniRubFlips++;
        miniRubLastDir = dir;
        miniRubDist += Math.abs(dx);
        if (((miniRubFlips >= 1 && miniRubDist >= 88) || miniRubDist >= 165) && now - miniRubLastTriggerAt >= 480) {
          miniRubLastTriggerAt = now;
          miniRubDist = 0;
          miniRubFlips = 0;
          doPet({ zone: 'cheek' });
        }
      }
    }
    miniRubLastX = e.clientX;
  });
  miniCanvasWrap.addEventListener('mouseleave', resetMiniRub);
  miniView.addEventListener('mouseleave', () => {
    miniGazeTarget = { x: 0, y: 0, rot: 0 };
    clearTimeout(miniHoverTimer);
    miniHoverTimer = null;
    if (miniView.classList.contains('hover-active')) {
      clearTimeout(miniHoverLeaveTimer);
      miniHoverLeaveTimer = setTimeout(() => {
        miniHoverLeaveTimer = null;
        setMiniHoverActive(false);
      }, 140);
    }
  });
  window.addEventListener('resize', () => {
    if (miniMode && !zeroGMode) syncMiniHitRegion();
  });
  const miniOrbFish = $('mini-orb-fish');
  const miniOrbCool = $('mini-orb-cool');
  const miniOrbTransform = $('mini-orb-transform');
  const miniOrbZeroG = $('mini-orb-zerog');
  if (miniOrbFish) miniOrbFish.addEventListener('click', (e) => { e.stopPropagation(); launchProjectile(miniOrbFish, '🐟', () => applyToy('fish'), miniCanvasWrap); });
  if (miniOrbCool) miniOrbCool.addEventListener('click', (e) => { e.stopPropagation(); launchProjectile(miniOrbCool, '❄️', () => applyToy('cool'), miniCanvasWrap); });
  if (miniOrbTransform) miniOrbTransform.addEventListener('click', (e) => { e.stopPropagation(); triggerManualTransform(); });
  if (miniOrbZeroG) miniOrbZeroG.addEventListener('click', (e) => { e.stopPropagation(); toggleZeroG(false); });

  let lastRubX = null, rubDist = 0;
  hajimiPerch.addEventListener('mousemove', (e) => {
    if (wandMode || fileFeedChoosing || fileFeedActive) return;
    if (lastRubX !== null) {
      rubDist += Math.abs(e.clientX - lastRubX);
      if (rubDist > 48) { rubDist = 0; doPet(); }
    }
    lastRubX = e.clientX;
  });
  hajimiPerch.addEventListener('mouseleave', () => { lastRubX = null; rubDist = 0; });
  $('toy-pet').addEventListener('click', doPet);

  function launchProjectile(fromEl, emoji, onHit, targetEl = hajimiPerch) {
    const r1 = fromEl.getBoundingClientRect();
    const r2 = targetEl.getBoundingClientRect();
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
    cancelTransform();
    if (activeForm !== 'antigravity') {
      setForm('antigravity', { triggerMorph: false });
    }
    touchActivity();
    if (toy === 'fish') {
      const wasQuotaAlert = quotaAlertActive || (currentState === 'tokenOut' && quotaInfo.available && quotaInfo.isLow);
      const wasTokenOut = currentState === 'tokenOut';
      SFX.fish();
      affinityXp += 15;
      if (wasQuotaAlert) {
        quotaAlertState = quotaHelper.dismissQuotaAlert(quotaAlertState, quotaInfo, Date.now());
        const rec = quotaHelper.reconcileQuotaAlert(quotaAlertState, quotaInfo);
        quotaAlertState = rec.alertState;
        quotaAlertActive = rec.active;
        quotaAlertDismissed = rec.dismissed;
        quotaAlertReasons = rec.reasons;
        renderBars();
        setState('eating', { lockMs: 3500, autoRevertMs: 3500, revertMood: 'idle', persist: true });
        triggerJelly();
        spawnCanvasParticles('🐟', '#FFC845', 6, 'up');
        spawnCanvasParticles('💖', '#FF4DA6', 4, 'up');
        say('嚼嚼嚼！金黄鲷鱼烧续命成功，钱包空空状态已解除，恢复欢迎动作喵~ 🐟✨', 4000);
      } else {
        if (!quotaInfo.available) tokenPct = Math.min(100, tokenPct + 35);
        renderBars();
        setState('eating', { lockMs: 3500, autoRevertMs: 3500, revertMood: getRestingMood(), persist: true });
        triggerJelly();
        spawnCanvasParticles('🐟', '#FFC845', 5, 'up');
        spawnCanvasParticles('💖', '#FF4DA6', 3, 'up');
        if (wasTokenOut) {
          say('嚼嚼嚼！吃到金黄鲷鱼烧，满血复活啦喵~ 🐟✨', 3400);
        } else if (quotaInfo.available) {
          say('嚼嚼嚼！金黄鲷鱼烧超香的喵~ 🐟✨');
        } else {
          say('嚼嚼嚼！金黄鲷鱼烧超香，Token +35% 🐟');
        }
      }
    } else if (toy === 'coin') {
      SFX.coin();
      if (!quotaInfo.available) tokenPct = Math.min(100, tokenPct + 50);
      affinityXp += 12;
      renderBars();
      setState('done', { lockMs: 3200, autoRevertMs: 3200, revertMood: getRestingMood(), persist: true });
      triggerJelly();
      spawnCanvasParticles('🪙', '#FFC845', 7, 'up');
      if (quotaAlertActive) {
        say('叮铃铃！谢谢星币打赏~（要解除钱包空空请喂🐟鲷鱼烧喵）✨', 3600);
      } else if (quotaInfo.available) {
        say('叮铃铃！闪亮星币打赏收到啦喵~ ✨');
      } else {
        say('叮铃铃！钱包鼓起来啦！Token +50% ✨');
      }
    } else if (toy === 'overclock') {
      SFX.overload(); tempPct = Math.min(100, Math.max(92, tempPct + 35)); renderBars();
      setState('overload', { lockMs: 7000, persist: true });
      spawnCanvasParticles('⚡', '#FFC845', 5, 'up'); spawnCanvasParticles('💨', '#FF4DA6', 4, 'up');
      say('过载啦！快点❄️散热扇救猫！🔥');
    } else if (toy === 'cool') {
      SFX.cool(); tempPct = Math.max(15, tempPct - 35); renderBars();
      spawnCanvasParticles('❄️', '#67E8F9', 7, 'up');
      if (tempPct < 85 && currentState === 'overload') {
        setState(getRestingMood(), { lockMs: 4000, persist: true });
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
      const over = fileFeedChoosing || zg.drag || (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom + 14);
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
    if (window.innerWidth < 120 || window.innerHeight < 120) return;
    const petW = zerogPet.offsetWidth || 204;
    const petH = zerogPet.offsetHeight || 204;
    const minX = -24;
    const maxX = Math.max(minX, window.innerWidth - petW + 24);
    const minY = -24;
    const maxY = Math.max(minY, window.innerHeight - petH - 6);
    if (!zg.drag) {
      zg.x += zg.vx; zg.y += zg.vy;
      zg.rot = ((zg.rot + zg.vrot) % 360 + 360) % 360;
      zg.vx *= 0.996; zg.vy *= 0.996; zg.vrot *= 0.985;
      if (Math.hypot(zg.vx, zg.vy) < 0.85) {
        zg.vx += (Math.random() - 0.5) * 0.18;
        zg.vy += (Math.random() - 0.5) * 0.18;
      }
      let hit = false;
      if (zg.x <= minX) { zg.x = minX; zg.vx = Math.abs(zg.vx) * 0.88 + 0.9; hit = true; }
      if (zg.x >= maxX) { zg.x = maxX; zg.vx = -Math.abs(zg.vx) * 0.88 - 0.9; hit = true; }
      if (zg.y <= minY) { zg.y = minY; zg.vy = Math.abs(zg.vy) * 0.88 + 0.9; hit = true; }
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
        const waW = res.workArea?.width || window.innerWidth || 1280;
        const waH = res.workArea?.height || window.innerHeight || 720;
        const startX = res.dockOriginRelative.x + Math.round((res.dockOriginRelative.width - 204) / 2);
        const startY = res.dockOriginRelative.y + Math.round((res.dockOriginRelative.height - 204) / 2);
        zg.x = Math.max(-24, Math.min(waW - 180, startX));
        zg.y = Math.max(-24, Math.min(waH - 210, startY));
      }
      zg.vx = 2.8; zg.vy = -2.4; zg.rot = 0; zg.vrot = 0.4;
      applyThemeAndChrome();
      zerogPet.style.display = 'block';
      SFX.zerog();
      say('失重漫游中！拖我可以抛掷，点我回到工位~ 🪐', 3200);
    } else {
      zeroGMode = false;
      zerogPet.style.display = 'none';
      await api.setZeroG(false);
      applyThemeAndChrome();
      if (miniMode) requestAnimationFrame(syncMiniHitRegion);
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
  // Top Bar Buttons & Manual Pills
  // =======================================================================
  async function toggleMini(force) {
    touchActivity();
    const next = typeof force === 'boolean' ? force : !miniMode;
    miniMode = await api.setMini(next);
    applyThemeAndChrome();
    if (miniMode && !zeroGMode) requestAnimationFrame(syncMiniHitRegion);
  }

  $('btn-mini').addEventListener('click', () => toggleMini(true));
  $('btn-theme').addEventListener('click', () => {
    touchActivity();
    if (themeMode === 'system') themeMode = 'night';
    else if (themeMode === 'night') themeMode = 'pastel';
    else themeMode = 'system';
    applyThemeAndChrome();
    SFX.pet(2);
    scheduleSave(true);
    const eff = getEffectiveTheme();
    const label = themeMode === 'system'
      ? `🌓 已切换为跟随系统（当前：${eff === 'night' ? '深色' : '浅色'}）`
      : themeMode === 'night'
        ? '🌙 已固定为深色星夜'
        : '🌸 已固定为浅色樱紫';
    showToast(label);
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
  $('btn-hide').addEventListener('click', () => api.hide());

  async function cycleSourceMode() {
    touchActivity();
    const order = ['auto', 'codex', 'antigravity'];
    const idx = order.indexOf(sourceMode);
    const next = order[(idx + 1) % order.length];
    sourceMode = await api.setSourceMode(next);
    applySourceModeImmediate(sourceMode);
    SFX.chime();
    const label = sourceMode === 'auto'
      ? '🔄 自动联动（同时工作时优先 AG）'
      : sourceMode === 'codex'
        ? '⚡ 已锁定 Codex 形态'
        : '✦ 已锁定 Antigravity 形态';
    showToast(label);
  }

  function applySourceModeImmediate(mode) {
    sourceMode = (mode === 'codex' || mode === 'antigravity' || mode === 'auto') ? mode : 'auto';
    const now = Date.now();
    if (sourceMode === 'codex') {
      isConflictActive = false;
      activeSource = 'codex';
      const cx = sourceStates.codex;
      const cxMood = cx ? arbiter.getEffectiveMood(cx, now) : 'thinking';
      const targetMood = (STATE_KEYS.includes(cxMood) && isMoodAllowedInForm('codex', cxMood)) ? cxMood : 'thinking';
      if (activeForm !== 'codex') {
        startFormTransform('codex', { targetMood, speech: cx?.speech || '' });
      } else {
        updateFormChrome();
        setState(targetMood, { persist: false });
      }
    } else if (sourceMode === 'antigravity') {
      isConflictActive = false;
      activeSource = 'antigravity';
      const ag = sourceStates.antigravity;
      const agMood = ag ? arbiter.getEffectiveMood(ag, now) : 'idle';
      const targetMood = resolveIdleMood(STATE_KEYS.includes(agMood) ? agMood : 'idle');
      if (activeForm !== 'antigravity') {
        startFormTransform('antigravity', { targetMood, speech: targetMood === 'tokenOut' && quotaAlertActive ? quotaHelper.buildLowQuotaSpeech(quotaInfo, quotaAlertReasons) : (ag?.speech || '') });
      } else {
        updateFormChrome();
        setState(targetMood, { persist: false });
      }
    } else {
      const decision = arbiter.resolveSourceArbitration({
        sources: sourceStates,
        sourceMode: 'auto',
        incomingSource: null,
        currentSource: activeSource,
        now,
      });
      isConflictActive = Boolean(decision.conflict);
      const winSrc = decision.winner;
      const winState = winSrc ? sourceStates[winSrc] : null;
      if (winState) {
        activeSource = winSrc;
        const winMood = arbiter.getEffectiveMood(winState, now);
        const rawMood = STATE_KEYS.includes(winMood) ? winMood : 'idle';
        const rawForm = (winState.form && FORMS_META[winState.form])
          ? winState.form
          : (FORMS_META[winSrc] ? winSrc : 'antigravity');
        const targetMood = rawForm === 'antigravity' ? resolveIdleMood(rawMood) : rawMood;
        const targetForm = resolveVisualFormForMood(rawForm, targetMood);
        if (!quotaInfo.available && typeof winState.tokenPct === 'number') tokenPct = winState.tokenPct;
        if (typeof winState.tempPct === 'number') tempPct = winState.tempPct;
        renderBars();
        const nextSpeech = (rawMood === 'idle' && targetMood === 'tokenOut' && quotaAlertActive)
          ? quotaHelper.buildLowQuotaSpeech(quotaInfo, quotaAlertReasons)
          : (winState.speech || '');
        if (activeForm !== targetForm) {
          startFormTransform(targetForm, { targetMood, speech: nextSpeech });
        } else {
          updateFormChrome();
          setState(targetMood, { persist: false });
        }
      } else {
        updateFormChrome();
      }
    }
    renderBars();
    scheduleSave();
  }

  function triggerManualTransform() {
    touchActivity();
    const nextForm = activeForm === 'codex' ? 'antigravity' : 'codex';
    const landingMood = nextForm === 'codex'
      ? (isMoodAllowedInForm('codex', currentState) && currentState !== 'transform' ? currentState : 'thinking')
      : getRestingMood();
    manualLockUntil = Date.now() + 5000;
    startFormTransform(nextForm, {
      targetMood: landingMood,
      speech: nextForm === 'codex'
        ? '换装完成！Codex 形态上线 ⚡'
        : (landingMood === 'tokenOut' && quotaAlertActive
          ? quotaHelper.buildLowQuotaSpeech(quotaInfo, quotaAlertReasons)
          : '换装完成！回归星穹哈基米形态 ✦'),
      forcePlay: true,
    });
  }

  const brandBadgeEl = $('brand-badge');
  if (brandBadgeEl) brandBadgeEl.addEventListener('click', cycleSourceMode);
  const btnTransformEl = $('btn-transform');
  if (btnTransformEl) btnTransformEl.addEventListener('click', triggerManualTransform);
  const quotaRowEl = $('quota-row');
  if (quotaRowEl && api.refreshQuota) {
    quotaRowEl.addEventListener('click', async () => {
      touchActivity();
      const fresh = await api.refreshQuota().catch(() => null);
      if (fresh) {
        applyQuotaUpdate(fresh, { silent: false });
        if (fresh.available) {
          showToast(`🔋 已刷新：5h ${quotaHelper.formatQuotaPercent(fresh.fiveHourPct)} · 周 ${quotaHelper.formatQuotaPercent(fresh.weeklyPct)}`);
        } else {
          showToast('⚠️ 未检测到 Antigravity Monitor (127.0.0.1:4599)');
        }
      }
    });
  }

  document.querySelectorAll('.state-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      cancelTransform();
      touchActivity();
      const s = btn.dataset.state;
      if (!isMoodAllowedInForm(activeForm, s)) {
        if (s === 'idle' && activeForm === 'codex') {
          manualLockUntil = Date.now() + 8000;
          startFormTransform('antigravity', { targetMood: 'idle', speech: getStateSpeech('idle') });
          scheduleSave(true);
          return;
        }
        setForm('antigravity', { triggerMorph: false });
      }
      setState(s, { lockMs: 8000, persist: true });
      if (s === 'overload') SFX.overload();
      else if (s === 'tokenOut') SFX.cry();
      else if (s === 'typing' || s === 'tool') SFX.key();
      else if (s === 'done') SFX.fanfare();
      else if (s === 'approval') SFX.chime();
      else if (s === 'eating' || s === 'fileEating') SFX.fish();
      else SFX.pet(1);
      say(getStateSpeech(s), 3200);
    });
  });

  // =======================================================================
  // Multi-Form Sprite Manager Modal
  // =======================================================================
  function renderFormTabs() {
    const bar = $('form-tabs-bar');
    if (!bar) return;
    bar.querySelectorAll('.form-tab-btn').forEach((el) => el.remove());
    const reloadBtn = $('btn-reload-forms');
    const formIds = Object.keys(FORMS_META);
    if (!formIds.includes('antigravity')) formIds.unshift('antigravity');
    if (!formIds.includes('codex')) formIds.push('codex');

    formIds.forEach((fid) => {
      const meta = FORMS_META[fid] || { id: fid, name: fid };
      const cnt = getFormNativeCount(fid);
      const totalSlots = getFormSlots(fid).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.form = fid;
      btn.className = `q-pill form-tab-btn${modalFormId === fid ? ' active' : ''}`;
      if (fid === 'codex') {
        btn.textContent = cnt > 0 ? `⚡ Codex 形态 (${cnt}/${totalSlots})` : `⚡ Codex 形态 (0/${totalSlots} 待导入)`;
      } else if (fid === 'antigravity') {
        btn.textContent = `✦ AG 形态 (${cnt}/${totalSlots})`;
      } else {
        btn.textContent = `${meta.badge || fid} (${cnt}/${totalSlots})`;
      }
      btn.addEventListener('click', () => {
        modalFormId = fid;
        swapSourceSlot = null;
        renderManagerSlots();
      });
      bar.insertBefore(btn, reloadBtn || null);
    });

    const noteEl = $('modal-note');
    if (noteEl) {
      if (modalFormId === 'codex') {
        const dirPath = FORMS_META.codex?.spritesDirPath || 'assets/forms/codex/sprites_512';
        noteEl.textContent = `Codex 形态仅保留 4 种工作状态（思考/敲码/工具/完工）+ AG→Codex 换装；其余状态仅在哈基米形态展示。素材目录：${dirPath}\\`;
      } else {
        noteEl.textContent = '已预装哈基米全套动作（含 Codex→AG 退回换装）。随时拖入图片替换（兼容透明 / 白底 / 黑底）。';
      }
    }
  }

  function renderManagerSlots() {
    renderFormTabs();
    modalSlotsContainer.innerHTML = '';
    const formBank = ensureFormBank(modalFormId);
    getFormSlots(modalFormId).forEach((st) => {
      const bank = formBank[st];
      const hasNative = bank.hasNative && bank.frames.length > 0;
      const isCodexLike = modalFormId !== 'antigravity';
      const subText = bank.isCustom
        ? (isCodexLike || st === 'transform' ? '自定义导入(已保存磁盘)' : '自定义导入')
        : hasNative
          ? (st === 'transform' ? '已装换装素材 · 自动检测换装' : (isCodexLike ? '已装 Codex 素材' : '预装高清去底帧'))
          : (st === 'transform' ? '预留换装栏位(待导入 · 检测到 Codex 工作自动播放)' : '占位预览(待导入)');
      const titleExtra = st === 'transform' ? ' · ✨ 形态切换时自动播放' : '';
      const frameCountText = hasNative ? `${bank.frames.length}帧` : '回退预览';
      const fallbackInfo = (!hasNative && (isCodexLike || st === 'transform'))
        ? resolveRenderFrame(modalFormId, st, 0, { forPreview: true })
        : null;

      const card = document.createElement('div');
      card.className = `slot-card q-card${swapSourceSlot === st ? ' slot-swap-selected' : ''}`;
      card.innerHTML = `
        <div class="slot-head">
          <div class="slot-meta">
            <div class="slot-thumb"><canvas id="mini-anim-${st}" width="96" height="96" class="pixel-canvas"></canvas></div>
            <div>
              <div class="slot-title">${STATE_LABELS[st]}${titleExtra}</div>
              <div class="slot-sub">${subText} · ${frameCountText} · ${BASE_FPS[st]} FPS</div>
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
        const fc = bank.frames[i] || (fallbackInfo && fallbackInfo.frame && i === 0 ? fallbackInfo.frame : null);
        if (fc) {
          const img = document.createElement('img');
          img.src = fc.toDataURL('image/png');
          img.className = 'strip-img pixel-canvas';
          if (!hasNative && fallbackInfo?.filter) img.style.filter = fallbackInfo.filter;
          if (!hasNative) img.style.opacity = '0.72';
          cell.appendChild(img);
        } else {
          cell.innerHTML = '<div class="strip-empty">—</div>';
        }
        const lbl = document.createElement('span');
        lbl.className = 'strip-lbl font-mono-code';
        lbl.textContent = hasNative ? `F${i + 1}` : (i === 0 ? '预览' : `F${i + 1}`);
        cell.appendChild(lbl);
        strip.appendChild(cell);
      }
    });

    modalSlotsContainer.querySelectorAll('.single-slot-input').forEach((inp) => {
      inp.addEventListener('change', async (e) => {
        const f = e.target.files[0]; if (!f) return;
        await applyUploadedFileToSlot(modalFormId, inp.dataset.slot, f);
      });
    });

    modalSlotsContainer.querySelectorAll('.btn-toggle-grid').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slot = btn.dataset.slot;
        const bank = ensureFormBank(modalFormId)[slot];
        if (!bank.rawDataUrl) return;
        const next2x2 = !bank.is2x2;
        const img = await loadImage(bank.rawDataUrl);
        const { frames } = sliceAndAlignSpriteSheet(img, next2x2);
        ensureFormBank(modalFormId)[slot] = { ...bank, frames, is2x2: next2x2 };
        renderManagerSlots(); SFX.pet(2);
      });
    });

    modalSlotsContainer.querySelectorAll('.btn-swap').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = btn.dataset.slot;
        const formBankCur = ensureFormBank(modalFormId);
        if (!swapSourceSlot) { swapSourceSlot = slot; renderManagerSlots(); showToast(`已选中【${STATE_LABELS[slot]}】`); }
        else if (swapSourceSlot === slot) { swapSourceSlot = null; renderManagerSlots(); }
        else {
          const a = swapSourceSlot, tmp = formBankCur[a];
          formBankCur[a] = formBankCur[slot]; formBankCur[slot] = tmp;
          swapSourceSlot = null; renderManagerSlots(); SFX.coin();
          showToast(`🔄 已互换【${STATE_LABELS[a]}】与【${STATE_LABELS[slot]}】`);
        }
      });
    });
  }

  async function applyUploadedFileToSlot(formId, slot, file) {
    const dataUrl = await fileToDataUrl(file);
    const img = await loadImage(dataUrl);
    const { frames, is2x2 } = sliceAndAlignSpriteSheet(img, null);
    ensureFormBank(formId)[slot] = { frames, rawDataUrl: dataUrl, is2x2, isCustom: true, hasNative: true };

    if ((formId !== 'antigravity' || slot === 'transform') && api.saveFormSprite) {
      let saveUrl = dataUrl;
      if (!saveUrl.startsWith('data:image/png;base64,')) {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        saveUrl = c.toDataURL('image/png');
      }
      const res = await api.saveFormSprite(formId, slot, saveUrl).catch(() => ({ ok: false }));
      if (res && res.ok) {
        ensureFormBank(formId)[slot].isCustom = false;
        showToast(`💾 已保存 ${formId}【${STATE_LABELS[slot]}】到磁盘`);
      } else {
        showToast(`✨ 已临时更新【${STATE_LABELS[slot]}】`);
      }
    } else {
      showToast(`✨ 已更新【${STATE_LABELS[slot]}】`);
    }

    updateStageBatchBadge();
    renderManagerSlots();
    SFX.coin();
  }

  function guessSlotFromFilename(name) {
    const stem = String(name || '').replace(/\.[^.]+$/, '').toLowerCase().replace(/(_raw|_sheet|-raw|-sheet)$/i, '');
    const compact = stem.replace(/[_-]/g, '');
    for (const k of STATE_KEYS) {
      if (compact === k.toLowerCase()) return k;
    }
    return null;
  }

  const batchInputEl = $('global-batch-input');
  async function handleBatchFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && f.type.startsWith('image/'));
    if (!files.length) return;
    let updated = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const slot = guessSlotFromFilename(f.name) || STATE_KEYS[i % STATE_KEYS.length];
      await applyUploadedFileToSlot(modalFormId, slot, f);
      updated++;
    }
    showToast(`🎞️ 已批量导入 ${updated} 张素材`);
  }
  if ($('btn-modal-batch') && batchInputEl) {
    $('btn-modal-batch').addEventListener('click', () => batchInputEl.click());
    batchInputEl.addEventListener('change', (e) => {
      handleBatchFiles(e.target.files);
      e.target.value = '';
    });
  }

  // Sprite-import drags are valid only in the opened sprite manager.
  const spriteDropOverlay = $('drop-overlay');
  function clearSpriteDropOverlay() { spriteDropOverlay.style.display = 'none'; }
  window.addEventListener('dragover', (e) => {
    if (spriteModal.classList.contains('hidden')) { clearSpriteDropOverlay(); return; }
    if (Array.from(e.dataTransfer?.types || []).includes('Files')) {
      e.preventDefault();
      const images = Array.from(e.dataTransfer.items || []).some(item => item.kind === 'file' && item.type.startsWith('image/'));
      spriteDropOverlay.style.display = images ? 'flex' : 'none';
      e.dataTransfer.dropEffect = images ? 'copy' : 'none';
    }
  });
  window.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget || e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight) clearSpriteDropOverlay();
  });
  window.addEventListener('blur', clearSpriteDropOverlay);
  window.addEventListener('drop', (e) => {
    clearSpriteDropOverlay();
    if (spriteModal.classList.contains('hidden') || !e.dataTransfer?.files?.length) return;
    e.preventDefault();
    handleBatchFiles(e.dataTransfer.files);
  });

  async function openModal() {
    touchActivity();
    swapSourceSlot = null;
    modalFormId = activeForm;
    await api.setModal(true);
    renderManagerSlots();
    spriteModal.classList.remove('hidden');
  }

  async function closeModal() {
    clearSpriteDropOverlay();
    spriteModal.classList.add('hidden');
    await api.setModal(false);
    if (miniMode && !zeroGMode) requestAnimationFrame(syncMiniHitRegion);
  }

  $('btn-open-manager').addEventListener('click', openModal);
  $('btn-stage-batch').addEventListener('click', (e) => { e.stopPropagation(); openModal(); });
  $('btn-close-modal').addEventListener('click', closeModal);
  $('btn-done-modal').addEventListener('click', closeModal);

  const reloadFormsBtn = $('btn-reload-forms');
  if (reloadFormsBtn) {
    reloadFormsBtn.addEventListener('click', async () => {
      if (!api.reloadForms) return;
      const fresh = await api.reloadForms();
      await loadFormSprites(fresh, { preserveCustom: false });
      renderManagerSlots();
      SFX.chime();
      showToast('↻ 已从磁盘重新加载形态素材');
    });
  }

  $('speed-slider').addEventListener('input', (e) => {
    speedMultiplier = parseFloat(e.target.value);
    $('speed-readout').textContent = `${speedMultiplier.toFixed(1)}x`;
    scheduleSave();
  });
  $('btn-reset-sprites').addEventListener('click', async () => {
    if (api.reloadForms) {
      const fresh = await api.reloadForms();
      await loadFormSprites(fresh, { preserveCustom: false, onlyFormId: modalFormId });
    } else if (modalFormId === 'antigravity') {
      await loadPreloadedSprites();
    }
    swapSourceSlot = null;
    renderManagerSlots();
    showToast(`↺ 已恢复【${FORMS_META[modalFormId]?.name || modalFormId}】磁盘素材`);
  });

  // =======================================================================
  // Real-time Dual-Source Hook Sync (Antigravity-First Conflict Arbiter)
  // =======================================================================
  function syncSourceSnapshot(data) {
    if (!data || typeof data !== 'object') return;
    if (data.sources && typeof data.sources === 'object') {
      for (const k of ['antigravity', 'codex']) {
        const incoming = data.sources[k];
        if (!incoming || typeof incoming !== 'object') continue;
        const incTs = typeof incoming.updatedAt === 'number' ? incoming.updatedAt : 0;
        const curTs = typeof sourceStates[k]?.updatedAt === 'number' ? sourceStates[k].updatedAt : 0;
        if (!sourceStates[k] || incTs >= curTs) {
          sourceStates[k] = incoming;
        }
      }
    }
    const src = data.source === 'codex' ? 'codex' : 'antigravity';
    const ts = typeof data.updatedAt === 'number' ? data.updatedAt : Date.now();
    const prevTs = lastUpdatedBySource[src] || 0;
    if (ts < prevTs) return { src, ts, stale: true };
    if (ts === prevTs && sourceStates[src]) return { src, ts, stale: true };
    lastUpdatedBySource[src] = ts;
    sourceStates[src] = data;
    return { src, ts, stale: false };
  }

  function reconcileAutoSource({ allowMorph = true } = {}) {
    if (sourceMode !== 'auto') {
      if (isConflictActive) {
        isConflictActive = false;
        updateFormChrome();
      }
      return false;
    }
    const now = Date.now();
    const decision = arbiter.resolveSourceArbitration({
      sources: sourceStates,
      sourceMode: 'auto',
      incomingSource: null,
      currentSource: activeSource,
      now,
    });
    const prevConflict = isConflictActive;
    isConflictActive = Boolean(decision.conflict);
    if (prevConflict !== isConflictActive) updateFormChrome();

    if (fileFeedActive || !decision.winner || now < manualLockUntil || transformState.active) return false;

    let winState = sourceStates[decision.winner];
    if (!winState) {
      if (decision.winner === 'antigravity') {
        winState = { mood: 'idle', form: 'antigravity', speech: '' };
      } else {
        return false;
      }
    }

    const effMood = arbiter.getEffectiveMood(winState, now);
    const remRevertMs = (winState.autoRevertMs > 0 && winState.revertMood && effMood === winState.mood)
      ? Math.max(0, winState.autoRevertMs - (now - (winState.updatedAt || 0)))
      : 0;
    const rawMood = STATE_KEYS.includes(effMood) ? effMood : 'idle';
    const rawRevertMood = STATE_KEYS.includes(winState.revertMood) ? winState.revertMood : 'idle';
    const rawTargetForm = (winState.form && FORMS_META[winState.form])
      ? winState.form
      : (FORMS_META[decision.winner] ? decision.winner : 'antigravity');
    const targetMood = rawTargetForm === 'antigravity' ? resolveIdleMood(rawMood) : rawMood;
    const revertMood = resolveIdleMood(rawRevertMood);
    const targetForm = resolveVisualFormForMood(rawTargetForm, targetMood);

    const needsQuotaEnforce = Boolean(
      targetMood === 'tokenOut'
      && quotaAlertActive
      && (currentState === 'idle' || currentState === 'slacking' || currentState === 'sleepy')
    );
    if (decision.winner === activeSource && targetForm === activeForm && !needsQuotaEnforce) return false;

    activeSource = decision.winner;
    liveEvent = winState.event || liveEvent;
    liveUpdatedAt = Math.max(liveUpdatedAt, winState.updatedAt || 0);
    if (!quotaInfo.available && typeof winState.tokenPct === 'number') tokenPct = winState.tokenPct;
    if (typeof winState.tempPct === 'number') tempPct = winState.tempPct;
    renderBars();

    const nextSpeech = (rawMood === 'idle' && targetMood === 'tokenOut' && quotaAlertActive)
      ? quotaHelper.buildLowQuotaSpeech(quotaInfo, quotaAlertReasons)
      : (winState.speech || '');

    if (allowMorph && targetForm !== activeForm) {
      startFormTransform(targetForm, {
        targetMood,
        autoRevertMs: remRevertMs,
        revertMood,
        speech: nextSpeech,
      });
      return true;
    }

    setForm(targetForm, { triggerMorph: false });
    setState(targetMood, { autoRevertMs: remRevertMs, revertMood, persist: false });
    if (nextSpeech) say(nextSpeech, 2800);
    return true;
  }

  function handleLiveState(data, { allowMorph = true } = {}) {
    const meta = syncSourceSnapshot(data);
    if (!meta || meta.stale || fileFeedActive) return;
    const { src, ts } = meta;

    const now = Date.now();
    const decision = arbiter.resolveSourceArbitration({
      sources: sourceStates,
      sourceMode,
      incomingSource: src,
      currentSource: activeSource,
      now,
    });
    isConflictActive = Boolean(decision.conflict);
    updateFormChrome();

    // Conflict protection: suppress background Codex updates while Antigravity is active
    if (decision.winner !== src) {
      if (sourceMode === 'auto' && decision.winner && decision.winner !== activeSource) {
        reconcileAutoSource({ allowMorph });
      }
      return;
    }

    liveUpdatedAt = Math.max(liveUpdatedAt, ts);
    liveEvent = data.event || null;
    activeSource = src;
    touchActivity();

    const effIncomingMood = arbiter.getEffectiveMood(data, now);
    const rawMood = STATE_KEYS.includes(effIncomingMood) ? effIncomingMood : 'idle';
    const rawTargetForm = (data.form && FORMS_META[data.form]) ? data.form : (FORMS_META[src] ? src : 'antigravity');
    const resolvedMood = rawTargetForm === 'antigravity' ? resolveIdleMood(rawMood) : rawMood;
    const targetForm = resolveVisualFormForMood(rawTargetForm, resolvedMood);

    if (now < manualLockUntil) {
      setForm(targetForm, { triggerMorph: false });
      return;
    }

    if (!quotaInfo.available && typeof data.tokenPct === 'number') tokenPct = data.tokenPct;
    if (typeof data.tempPct === 'number') tempPct = data.tempPct;
    renderBars();

    const remAutoRevertMs = (typeof data.autoRevertMs === 'number' && data.autoRevertMs > 0 && effIncomingMood === data.mood)
      ? Math.max(0, data.autoRevertMs - Math.max(0, now - ts))
      : 0;
    const autoRevertMs = remAutoRevertMs;
    const rawRevertMood = STATE_KEYS.includes(data.revertMood) ? data.revertMood : 'idle';
    const revertMood = resolveIdleMood(rawRevertMood);
    const effectiveSpeech = (rawMood === 'idle' && resolvedMood === 'tokenOut' && quotaAlertActive)
      ? quotaHelper.buildLowQuotaSpeech(quotaInfo, quotaAlertReasons)
      : (data.speech || '');

    if (transformState.active && targetForm === transformState.toForm) {
      if (STATE_KEYS.includes(resolvedMood) && resolvedMood !== 'transform') {
        transformState.pendingMood = resolvedMood;
        transformState.pendingAutoRevertMs = autoRevertMs;
        transformState.pendingRevertMood = revertMood;
        appFrame.classList.toggle('approval-alert', resolvedMood === 'approval');
      }
      if (effectiveSpeech) transformState.pendingSpeech = effectiveSpeech;
      return;
    }

    if (allowMorph && targetForm !== activeForm) {
      startFormTransform(targetForm, {
        targetMood: resolvedMood,
        autoRevertMs,
        revertMood,
        speech: effectiveSpeech,
      });
      return;
    }

    setForm(targetForm, { triggerMorph: false });
    if (STATE_KEYS.includes(resolvedMood)) {
      setState(resolvedMood, { autoRevertMs, revertMood, persist: false });
      if (resolvedMood === 'done') SFX.fanfare();
      else if (resolvedMood === 'approval') SFX.chime();
      else if (resolvedMood === 'overload') SFX.overload();
      else if (resolvedMood === 'tokenOut' && rawMood === 'idle' && quotaAlertActive) SFX.cry();
    }
    if (effectiveSpeech) say(effectiveSpeech, 3200);
  }

  api.onLiveState((d) => handleLiveState(d, { allowMorph: true }));
  if (api.onQuotaState) {
    api.onQuotaState((q) => applyQuotaUpdate(q, { silent: false }));
  }
  if (api.onFormsUpdated) {
    api.onFormsUpdated(async (formsBundle) => {
      await loadFormSprites(formsBundle, { preserveCustom: true });
      if (!spriteModal.classList.contains('hidden')) renderManagerSlots();
      showToast('✨ 检测到新形态素材，已热重载');
    });
  }
  api.onCommand((cmd) => {
    if (!cmd) return;
    if (cmd.type === 'topmost') { alwaysOnTop = Boolean(cmd.value); applyThemeAndChrome(); }
    if (cmd.type === 'mini') {
      miniMode = Boolean(cmd.value);
      applyThemeAndChrome();
      if (miniMode && !zeroGMode) requestAnimationFrame(syncMiniHitRegion);
    }
    if (cmd.type === 'mini-hit-leave') {
      lastClickThrough = true;
      miniGazeTarget = { x: 0, y: 0, rot: 0 };
      resetMiniRub();
      clearTimeout(miniHoverTimer);
      miniHoverTimer = null;
      if (miniView.classList.contains('hover-active') && !miniHoverLeaveTimer) {
        miniHoverLeaveTimer = setTimeout(() => {
          miniHoverLeaveTimer = null;
          setMiniHoverActive(false);
        }, 140);
      }
    }
    if (cmd.type === 'toy') { applyToy(cmd.value); }
    if (cmd.type === 'zerog') { toggleZeroG(!cmd.value); }
    if (cmd.type === 'toggle-sfx') { SFX.toggle(); applyThemeAndChrome(); scheduleSave(true); }
    if (cmd.type === 'mini-scale') { applyMiniScale(cmd.value, { flash: true }); }
    if (cmd.type === 'source-mode') {
      applySourceModeImmediate(cmd.value);
    }
    if (cmd.type === 'trigger-transform') {
      triggerManualTransform();
    }
    if (cmd.type === 'toast' && cmd.value) {
      showToast(String(cmd.value));
    }
    if (cmd.type === 'system-theme') {
      systemTheme = cmd.value === 'pastel' ? 'pastel' : 'night';
      applyThemeAndChrome();
    }
    if (cmd.type === 'theme-mode') {
      themeMode = (cmd.value === 'night' || cmd.value === 'pastel' || cmd.value === 'system') ? cmd.value : 'system';
      if (cmd.systemTheme) systemTheme = cmd.systemTheme === 'pastel' ? 'pastel' : 'night';
      applyThemeAndChrome();
    }
  });

  // Conflict/staleness reconciliation timer: hands back to Codex after AG finishes or goes stale
  setInterval(() => {
    if (sourceMode === 'auto') reconcileAutoSource({ allowMorph: true });
  }, 3000);

  // Natural cooldown
  setInterval(() => {
    if (currentState !== 'overload' && tempPct > 22) { tempPct -= 1; renderBars(); }
  }, 3200);

  // Idle easter-egg checker: 3m -> slacking, 8m (or 23:30-06:00 2m) -> sleepy
  setInterval(() => {
    if (Date.now() < manualLockUntil) return;
    if (quotaAlertActive && sourceMode !== 'codex') return;
    if (currentState !== 'idle' && currentState !== 'slacking') return;
    const idleMs = Date.now() - lastActiveAt;
    const d = new Date();
    const hour = d.getHours();
    const min = d.getMinutes();
    const lateNight = (hour === 23 && min >= 30) || hour < 6;
    if ((lateNight && idleMs >= 2 * 60 * 1000) || idleMs >= 8 * 60 * 1000) {
      if (currentState !== 'sleepy') {
        setState('sleepy', { persist: false });
        say(getStateSpeech('sleepy'), 4000);
      }
    } else if (currentState === 'idle' && idleMs >= 3 * 60 * 1000) {
      setState('slacking', { persist: false });
      say(getStateSpeech('slacking'), 3600);
    }
  }, 5000);

  // =======================================================================
  // Boot
  // =======================================================================
  async function boot() {
    const bootData = await api.getBootstrap();
    const ps = bootData.petState || {};
    preloadedAssets = bootData.assets || {};
    if (bootData.systemTheme === 'night' || bootData.systemTheme === 'pastel') {
      systemTheme = bootData.systemTheme;
    }
    themeMode = (ps.theme === 'night' || ps.theme === 'pastel' || ps.theme === 'system') ? ps.theme : 'system';
    SFX.setEnabled(Boolean(ps.sound));
    speedMultiplier = typeof ps.speedMul === 'number' ? Math.max(0.5, Math.min(2.0, ps.speedMul)) : 1.0;
    affinityXp = typeof ps.affinity === 'number' ? ps.affinity : 35;
    tokenPct = typeof ps.tokenPct === 'number' ? ps.tokenPct : 85;
    tempPct = typeof ps.tempPct === 'number' ? ps.tempPct : 22;
    sourceMode = (ps.sourceMode === 'codex' || ps.sourceMode === 'antigravity' || ps.sourceMode === 'auto') ? ps.sourceMode : 'auto';
    alwaysOnTop = bootData.alwaysOnTop !== false;
    miniMode = Boolean(bootData.miniMode);
    quotaAlertState = bootData.verifyQuota
      ? quotaHelper.createQuotaAlertState()
      : quotaHelper.createQuotaAlertState(ps.quotaDismissal);
    applyMiniScale(bootData.miniScale ?? ps.miniScale ?? 1.0);
    if (bootData.verifyHover) miniView.classList.add('hover-active');
    if (bootData.liveSources && typeof bootData.liveSources === 'object') {
      sourceStates.antigravity = bootData.liveSources.antigravity || null;
      sourceStates.codex = bootData.liveSources.codex || null;
    }
    $('speed-slider').value = String(speedMultiplier);
    $('speed-readout').textContent = `${speedMultiplier.toFixed(1)}x`;

    applyThemeAndChrome();
    if (miniMode && !zeroGMode) requestAnimationFrame(syncMiniHitRegion);
    applyQuotaUpdate(bootData.quotaState, { silent: true });
    if (bootData.forms) {
      await loadFormSprites(bootData.forms, { preserveCustom: false });
    } else {
      await loadPreloadedSprites();
    }
    const savedBootMood = STATE_KEYS.includes(ps.mood) ? ps.mood : 'idle';
    const initialMood = (quotaAlertActive && sourceMode !== 'codex' && !ACTIVE_BUSY_MOODS.has(savedBootMood))
      ? 'tokenOut'
      : resolveIdleMood(savedBootMood);
    setState(initialMood, { persist: false });
    if (bootData.verifyForm && FORMS_META[bootData.verifyForm]) {
      setForm(bootData.verifyForm, { triggerMorph: false });
      if (bootData.verifyState === 'transform') {
        transformState = {
          active: true,
          fromForm: bootData.verifyForm === 'codex' ? 'antigravity' : 'codex',
          toForm: bootData.verifyForm,
          startedAt: performance.now() - 450,
          durationMs: 900,
          pendingMood: 'idle',
          pendingAutoRevertMs: 0,
          pendingRevertMood: 'idle',
          pendingSpeech: '',
          timer: null,
        };
        currentState = 'transform';
        morphTime = 0.75;
        appFrame.classList.add('transform-active');
        updateFormChrome();
        say('星光跃迁换装中！切换 Codex 形态 ⚡✨', 5000);
      } else {
        const vState = bootData.verifyState && STATE_KEYS.includes(bootData.verifyState)
          ? bootData.verifyState
          : (bootData.verifyForm === 'codex' ? 'thinking' : getRestingMood());
        setState(vState, { persist: false });
        say(bootData.verifyForm === 'codex'
          ? 'Codex 形态就绪！4 种工作状态已导入 ⚡'
          : (vState === 'tokenOut' && quotaAlertActive
            ? quotaHelper.buildLowQuotaSpeech(quotaInfo, quotaAlertReasons)
            : `${STATE_KEYS.length} 态满血哈基米上线啦！✦`), 5000);
      }
    } else if (bootData.verifyQuota) {
      setForm('antigravity', { triggerMorph: false });
      const vState = bootData.verifyState && STATE_KEYS.includes(bootData.verifyState)
        ? bootData.verifyState
        : getRestingMood();
      setState(vState, { persist: false });
      say(vState === 'tokenOut' && quotaAlertActive
        ? quotaHelper.buildLowQuotaSpeech(quotaInfo, quotaAlertReasons)
        : `AG 额度已同步：5h ${quotaHelper.formatQuotaPercent(quotaInfo.fiveHourPct)} · 周 ${quotaHelper.formatQuotaPercent(quotaInfo.weeklyPct)} ✦`, 5000);
    } else {
      if (sourceMode === 'codex' || sourceMode === 'antigravity') {
        setForm(sourceMode, { triggerMorph: false });
      }
      if (bootData.liveState) handleLiveState(bootData.liveState, { allowMorph: false });
      if (quotaAlertActive && sourceMode !== 'codex' && !ACTIVE_BUSY_MOODS.has(currentState) && currentState !== 'done') {
        setForm('antigravity', { triggerMorph: false });
        setState('tokenOut', { persist: false });
        say(quotaHelper.buildLowQuotaSpeech(quotaInfo, quotaAlertReasons), 4600);
      } else if (!ACTIVE_BUSY_MOODS.has(currentState) && currentState !== 'done') {
        const quotaGreeting = quotaInfo.available
          ? `（5h ${quotaHelper.formatQuotaPercent(quotaInfo.fiveHourPct)} · 周 ${quotaHelper.formatQuotaPercent(quotaInfo.weeklyPct)}）`
          : '';
        say(activeForm === 'codex'
          ? 'Codex 形态已接入！随时联动状态 ⚡'
          : `${STATE_KEYS.length} 态满血哈基米上线啦${quotaGreeting} ✦`, 3600);
      }
    }
    requestAnimationFrame(mainAnimLoop);
  }

  boot();
})();
