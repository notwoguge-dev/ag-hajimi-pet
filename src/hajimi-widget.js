/**
 * Antigravity — 哈基米 · Q版像素星穹 v3.0 序列帧互动引擎
 * 特性：
 * - Shadow DOM 样式完全隔离，不污染宿主页面
 * - 自动加载 4 张 2×2 像素序列帧，支持透明 PNG / 白底 / 黑底自动泛洪抠图 + 4 格切片 + 底部居中防抖对齐
 * - 默认停靠左下角输入框上方，支持自由拖拽、折叠收起、ZERO-G 反重力全屏弹跳
 * - 实时监听打字速度动态变速（6~14 FPS），并暴露 window.__HAJIMI_THEME__ 供宿主状态联动
 */
(() => {
  if (window.__HAJIMI_THEME__ && typeof window.__HAJIMI_THEME__.destroy === 'function') {
    window.__HAJIMI_THEME__.destroy();
  }

  // 构建步骤（scripts/build_bundle.mjs）会自动将 ASSETS 替换为 Base64 Data URL，确保零裂图、兼容 CSP
  const CONFIG = {
    storageKey: 'ag_hajimi_theme_v3_state',
    anchorSelector: null, // 可选：填入真实输入框容器选择器，例如 '.ag-composer'
    assets: {
      idle: './assets/idle_sheet.png',
      typing: './assets/typing_sheet.png',
      overload: './assets/overload_sheet.png',
      tokenOut: './assets/token_out_sheet.png'
    }
  };

  const DEFAULT_SAVE = {
    theme: 'light', // 'light' | 'dark'
    sound: false,
    collapsed: false,
    speedMul: 1.0,
    affinity: 28,
    tokenPct: 78,
    tempPct: 36,
    pos: { left: 18, bottom: 96 }
  };

  function loadSave() {
    try {
      const raw = localStorage.getItem(CONFIG.storageKey);
      return raw ? { ...DEFAULT_SAVE, ...JSON.parse(raw) } : { ...DEFAULT_SAVE };
    } catch {
      return { ...DEFAULT_SAVE };
    }
  }

  const state = {
    ...loadSave(),
    mood: 'idle', // 'idle' | 'typing' | 'overload' | 'tokenOut'
    manualLockUntil: 0,
    typingCpm: 0,
    keyTimestamps: [],
    typingIdleTimer: null,
    zeroG: false,
    fps: 4.5,
    frameIdx: 0,
    lastFrameTime: 0,
    sprites: { idle: null, typing: null, overload: null, tokenOut: null },
    particles: [],
    speechTimer: null,
    rafId: 0
  };

  function persist() {
    try {
      localStorage.setItem(CONFIG.storageKey, JSON.stringify({
        theme: state.theme,
        sound: state.sound,
        collapsed: state.collapsed,
        speedMul: state.speedMul,
        affinity: state.affinity,
        tokenPct: state.tokenPct,
        tempPct: state.tempPct,
        pos: state.pos
      }));
    } catch {}
  }

  // 轻量 8-bit WebAudio 音效引擎
  const audio = {
    ctx: null,
    beep(freq = 520, dur = 0.045, type = 'square', gainVal = 0.04) {
      if (!state.sound) return;
      try {
        if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (this.ctx.state === 'suspended') this.ctx.resume();
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        gain.gain.setValueAtTime(gainVal, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + dur);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start();
        osc.stop(this.ctx.currentTime + dur);
      } catch {}
    }
  };

  // ========================================================================
  // 2×2 序列帧处理器：自动透明保留 / 白底或黑底泛洪抠图 + 4 格切片 + 底部居中锚点防抖对齐
  // ========================================================================
  function removeOuterBg(ctx, w, h) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    // 1. 如果四角已经是透明背景，直接保留原图 Alpha，不破坏边缘
    const corners = [0, (w - 1) * 4, ((h - 1) * w) * 4, ((h * w) - 1) * 4];
    const alreadyTransparent = corners.every((i) => d[i + 3] < 20);
    if (alreadyTransparent) return;

    // 2. 自动探测四角背景类型（白底 vs 黑底）
    const isCornerWhite = (i) => {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      return r > 232 && g > 232 && b > 232 && (Math.max(r, g, b) - Math.min(r, g, b)) < 28;
    };
    const isCornerBlack = (i) => {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      return r < 45 && g < 45 && b < 45;
    };

    let bgMode = null;
    if (corners.every(isCornerWhite)) bgMode = 'white';
    else if (corners.every(isCornerBlack)) bgMode = 'black';
    else return;

    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0, tail = 0;

    const matchesBg = (idx) => {
      const p = idx * 4;
      const a = d[p + 3];
      if (a < 20) return true;
      const r = d[p], g = d[p + 1], b = d[p + 2];
      if (bgMode === 'white') {
        return r > 232 && g > 232 && b > 232 && (Math.max(r, g, b) - Math.min(r, g, b)) < 28;
      }
      return r < 45 && g < 45 && b < 45;
    };

    const enqueue = (x, y) => {
      const idx = y * w + x;
      if (visited[idx] || !matchesBg(idx)) return;
      visited[idx] = 1;
      queue[tail++] = idx;
    };

    for (let x = 0; x < w; x++) { enqueue(x, 0); enqueue(x, h - 1); }
    for (let y = 0; y < h; y++) { enqueue(0, y); enqueue(w - 1, y); }

    while (head < tail) {
      const idx = queue[head++];
      d[idx * 4 + 3] = 0;
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0) enqueue(x - 1, y);
      if (x < w - 1) enqueue(x + 1, y);
      if (y > 0) enqueue(x, y - 1);
      if (y < h - 1) enqueue(x, y + 1);
    }

    // 3. 黑底模式下清理贴纸白边内部被封闭的纯黑小空洞（角色描边为深紫，不含纯黑 < 18）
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
            const ns = [];
            if (cx > 0) ns.push(cur - 1);
            if (cx < w - 1) ns.push(cur + 1);
            if (cy > 0) ns.push(cur - w);
            if (cy < h - 1) ns.push(cur + w);
            for (let i = 0; i < ns.length; i++) {
              const ni = ns[i];
              if (!visited[ni] && !seen[ni] && matchesBg(ni)) {
                seen[ni] = 1;
                comp.push(ni);
              }
            }
          }
          if (hasPureBlack) {
            for (let i = 0; i < comp.length; i++) d[comp[i] * 4 + 3] = 0;
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
  }

  function sliceSpriteSheet2x2(img, outSize = 256) {
    const hw = Math.floor(img.naturalWidth / 2);
    const hh = Math.floor(img.naturalHeight / 2);
    const coords = [[0, 0], [hw, 0], [0, hh], [hw, hh]];

    const rawCells = coords.map(([sx, sy]) => {
      const c = document.createElement('canvas');
      c.width = hw;
      c.height = hh;
      const cx = c.getContext('2d', { willReadFrequently: true });
      cx.drawImage(img, sx, sy, hw, hh, 0, 0, hw, hh);
      removeOuterBg(cx, hw, hh);

      // 计算非透明像素包围盒，用于防抖对齐
      const data = cx.getImageData(0, 0, hw, hh).data;
      let minX = hw, minY = hh, maxX = 0, maxY = 0, hasPixel = false;
      for (let y = 0; y < hh; y++) {
        for (let x = 0; x < hw; x++) {
          if (data[(y * hw + x) * 4 + 3] > 24) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            hasPixel = true;
          }
        }
      }
      if (!hasPixel) return { canvas: c, x: 0, y: 0, w: hw, h: hh };
      return { canvas: c, x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
    });

    const maxW = Math.max(...rawCells.map((f) => f.w));
    const maxH = Math.max(...rawCells.map((f) => f.h));
    const pad = 12;
    const scale = Math.min((outSize - pad * 2) / maxW, (outSize - pad * 2) / maxH);

    return rawCells.map((f) => {
      const out = document.createElement('canvas');
      out.width = outSize;
      out.height = outSize;
      const octx = out.getContext('2d');
      octx.imageSmoothingEnabled = false;
      const dw = Math.round(f.w * scale);
      const dh = Math.round(f.h * scale);
      const dx = Math.round((outSize - dw) / 2);
      const dy = Math.round(outSize - pad - dh); // 底部居中锚定，彻底消除帧抖动
      octx.drawImage(f.canvas, f.x, f.y, f.w, f.h, dx, dy, dw, dh);
      return out;
    });
  }

  function loadSprite(moodKey, src) {
    return new Promise((resolve) => {
      const img = new Image();
      if (!/^data:/i.test(src)) img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          state.sprites[moodKey] = sliceSpriteSheet2x2(img, 256);
          resolve(true);
        } catch (err) {
          console.warn('[Hajimi] slice failed:', moodKey, err);
          resolve(false);
        }
      };
      img.onerror = () => {
        console.warn('[Hajimi] load failed:', moodKey, src);
        resolve(false);
      };
      img.src = src;
    });
  }

  // ========================================================================
  // 创建 Shadow DOM 悬浮舞台（默认左下角输入框上方）
  // ========================================================================
  const host = document.createElement('div');
  host.id = 'hajimi-ag-root';
  host.style.cssText = 'position:fixed;z-index:2147483000;pointer-events:none;inset:0;';
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host {
        --ink: #2D1B54;
        --bg: rgba(255, 255, 255, 0.94);
        --sub: #F3E8FF;
        --text: #2D1B54;
        --pink: #FF4DA6;
        --gold: #FFC845;
        --cyan: #67E8F9;
        --lav: #A78BFA;
        --shadow: 4px 4px 0 #2D1B54;
        font-family: system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
      }
      :host([data-theme="dark"]) {
        --ink: #120C24;
        --bg: rgba(21, 18, 43, 0.80);
        --sub: rgba(45, 27, 84, 0.82);
        --text: #F5F3FF;
        --shadow: 4px 4px 0 #090614;
      }
      * { box-sizing: border-box; user-select: none; }

      .dock {
        position: fixed;
        pointer-events: auto;
        display: flex;
        align-items: flex-end;
        gap: 10px;
        transition: opacity 0.2s ease;
      }
      .dock.zero-g-active .stage-box {
        opacity: 0.25;
        pointer-events: none;
      }

      /* 哈基米主舞台 */
      .stage-box {
        position: relative;
        width: 126px;
        height: 126px;
        background: var(--bg);
        border: 3px solid var(--ink);
        border-radius: 20px;
        box-shadow: var(--shadow);
        backdrop-filter: blur(18px) saturate(1.25);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: grab;
        touch-action: none;
        transition: transform 0.14s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      .stage-box.jelly { transform: scale(1.09, 0.92); }
      .stage-box.shaking { animation: hjShake 0.16s infinite; }

      @keyframes hjShake {
        0%, 100% { transform: translate(0, 0); }
        25% { transform: translate(-2px, 1px); }
        75% { transform: translate(2px, -1px); }
      }

      canvas.sprite {
        width: 114px;
        height: 114px;
        image-rendering: pixelated;
        filter: drop-shadow(0 3px 0 rgba(45, 27, 84, 0.22));
        pointer-events: none;
      }

      /* 气泡台词 */
      .speech {
        position: absolute;
        left: 0;
        bottom: calc(100% + 10px);
        max-width: 220px;
        padding: 6px 10px;
        font-size: 12px;
        font-weight: 700;
        line-height: 1.35;
        color: var(--text);
        background: var(--bg);
        border: 2.5px solid var(--ink);
        border-radius: 14px 14px 14px 4px;
        box-shadow: 3px 3px 0 var(--ink);
        opacity: 0;
        transform: translateY(6px) scale(0.95);
        transition: all 0.18s cubic-bezier(0.34, 1.56, 0.64, 1);
        pointer-events: none;
        white-space: normal;
      }
      .speech.show {
        opacity: 1;
        transform: translateY(0) scale(1);
      }

      /* FPS 与状态徽章 */
      .fps-badge {
        position: absolute;
        top: -9px;
        right: -6px;
        font-size: 10px;
        font-weight: 800;
        padding: 2px 6px;
        border-radius: 999px;
        background: linear-gradient(135deg, var(--pink), var(--gold));
        color: #2D1B54;
        border: 2px solid var(--ink);
        box-shadow: 2px 2px 0 var(--ink);
      }

      /* 右侧紧凑控制面板 */
      .panel {
        width: 214px;
        background: var(--bg);
        border: 3px solid var(--ink);
        border-radius: 18px;
        box-shadow: var(--shadow);
        backdrop-filter: blur(18px) saturate(1.25);
        padding: 8px 10px;
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .panel.collapsed { display: none; }

      .row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
      .title {
        font-size: 11px;
        font-weight: 900;
        color: var(--text);
        display: flex;
        align-items: center;
        gap: 4px;
        cursor: move;
      }

      /* 迷你进度条 */
      .meter-wrap { display: flex; flex-direction: column; gap: 4px; }
      .meter-line { display: flex; align-items: center; gap: 6px; font-size: 10px; font-weight: 800; color: var(--text); }
      .meter-track {
        flex: 1;
        height: 8px;
        border-radius: 999px;
        background: var(--sub);
        border: 2px solid var(--ink);
        overflow: hidden;
      }
      .meter-fill { height: 100%; transition: width 0.25s ease; }
      .fill-token { background: linear-gradient(90deg, var(--cyan), var(--lav), var(--pink)); }
      .fill-temp { background: linear-gradient(90deg, var(--cyan), var(--gold), var(--pink)); }

      /* 胶囊按钮 */
      .pills, .toys {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 4px;
      }
      .btn {
        appearance: none;
        border: 2px solid var(--ink);
        border-radius: 10px;
        background: var(--sub);
        color: var(--text);
        font-size: 10px;
        font-weight: 800;
        padding: 4px 2px;
        cursor: pointer;
        box-shadow: 2px 2px 0 var(--ink);
        transition: transform 0.08s ease, box-shadow 0.08s ease;
        text-align: center;
      }
      .btn:active { transform: translate(1.5px, 1.5px); box-shadow: 0 0 0 var(--ink); }
      .btn.active {
        background: linear-gradient(135deg, var(--pink), var(--gold));
        color: #2D1B54;
      }
      .icon-btn {
        padding: 2px 6px;
        font-size: 11px;
        border-radius: 8px;
      }

      /* 展开收起小耳标 */
      .toggle-tab {
        position: absolute;
        bottom: -9px;
        left: 50%;
        transform: translateX(-50%);
        font-size: 10px;
        font-weight: 900;
        padding: 1px 8px;
        border-radius: 999px;
        background: var(--sub);
        color: var(--text);
        border: 2px solid var(--ink);
        box-shadow: 2px 2px 0 var(--ink);
        cursor: pointer;
      }

      /* 漂浮粒子 */
      .fx-layer {
        position: fixed;
        inset: 0;
        pointer-events: none;
        overflow: hidden;
      }
      .particle {
        position: fixed;
        font-size: 15px;
        font-weight: 900;
        pointer-events: none;
        animation: hjFloatUp 0.9s ease-out forwards;
      }
      @keyframes hjFloatUp {
        0% { opacity: 1; transform: translate(-50%, 0) scale(0.7); }
        100% { opacity: 0; transform: translate(-50%, -48px) scale(1.25); }
      }

      /* ZERO-G 全屏自由桌宠 */
      .zerog-pet {
        position: fixed;
        width: 120px;
        height: 120px;
        pointer-events: auto;
        cursor: grab;
        display: none;
        z-index: 2147483001;
        touch-action: none;
      }
      .zerog-pet.active { display: block; }
      .zerog-pet canvas {
        width: 120px;
        height: 120px;
        image-rendering: pixelated;
        filter: drop-shadow(0 6px 10px rgba(45, 27, 84, 0.35));
      }
    </style>

    <div class="fx-layer" id="fxLayer"></div>

    <div class="zerog-pet" id="zeroGPet" title="按住可抛掷，双击收回左下角">
      <canvas id="zeroGCanvas" width="256" height="256"></canvas>
    </div>

    <div class="dock" id="dock">
      <div class="stage-box" id="stageBox" title="左右搓动摸摸头 · 按住可拖动位置">
        <div class="speech" id="speech"></div>
        <div class="fps-badge" id="fpsBadge">4.5 FPS</div>
        <canvas class="sprite" id="spriteCanvas" width="256" height="256"></canvas>
        <button class="toggle-tab" id="togglePanelBtn">⚙️</button>
      </div>

      <div class="panel" id="panel">
        <div class="row">
          <div class="title" id="dragHandle">✦ 哈基米 <span id="lvTag">Lv.1</span></div>
          <div style="display:flex;gap:4px;">
            <button class="btn icon-btn" id="themeBtn" title="切换星梦甜紫 / 暗夜星穹">🌙</button>
            <button class="btn icon-btn" id="soundBtn" title="开关 8-bit 音效">🔇</button>
            <button class="btn icon-btn" id="zeroGBtn" title="反重力 ZERO-G 自由弹跳">🪐</button>
          </div>
        </div>

        <div class="meter-wrap">
          <div class="meter-line">
            <span>⚡Token</span>
            <div class="meter-track"><div class="meter-fill fill-token" id="tokenFill"></div></div>
            <span id="tokenVal">78%</span>
          </div>
          <div class="meter-line">
            <span>🌡️算力</span>
            <div class="meter-track"><div class="meter-fill fill-temp" id="tempFill"></div></div>
            <span id="tempVal">36%</span>
          </div>
        </div>

        <div class="pills" id="moodPills">
          <button class="btn" data-mood="idle">待机</button>
          <button class="btn" data-mood="typing">敲码</button>
          <button class="btn" data-mood="overload">过载</button>
          <button class="btn" data-mood="tokenOut">断粮</button>
        </div>

        <div class="toys">
          <button class="btn" data-toy="fish" title="投喂鲷鱼烧 +30 Token">🐟喂鱼</button>
          <button class="btn" data-toy="coin" title="塞满星币 +50 Token">🪙星币</button>
          <button class="btn" data-toy="coffee" title="超频咖啡（触发红温）">⚡超频</button>
          <button class="btn" data-toy="fan" title="像素散热扇降温">❄️散热</button>
        </div>
      </div>
    </div>
  `;

  const $ = (id) => shadow.getElementById(id);
  const dock = $('dock');
  const stageBox = $('stageBox');
  const spriteCanvas = $('spriteCanvas');
  const sCtx = spriteCanvas.getContext('2d');
  const zeroGPet = $('zeroGPet');
  const zeroGCanvas = $('zeroGCanvas');
  const zCtx = zeroGCanvas.getContext('2d');
  const speechEl = $('speech');
  const fpsBadge = $('fpsBadge');
  const panel = $('panel');
  const fxLayer = $('fxLayer');

  // ========================================================================
  // 主题同步与 UI 刷新
  // ========================================================================
  function applyTheme() {
    document.documentElement.setAttribute('data-hajimi-theme', state.theme);
    document.body.classList.add('hajimi-theme-active');
    host.setAttribute('data-theme', state.theme);
    $('themeBtn').textContent = state.theme === 'dark' ? '🌸' : '🌙';
    $('soundBtn').textContent = state.sound ? '🔊' : '🔇';
    panel.classList.toggle('collapsed', !!state.collapsed);
    $('togglePanelBtn').textContent = state.collapsed ? '展开' : '收起';
  }

  function applyDockPosition() {
    if (CONFIG.anchorSelector) {
      const target = document.querySelector(CONFIG.anchorSelector);
      if (target) {
        const r = target.getBoundingClientRect();
        dock.style.left = Math.max(12, r.left) + 'px';
        dock.style.bottom = Math.max(12, window.innerHeight - r.top + 10) + 'px';
        return;
      }
    }
    dock.style.left = state.pos.left + 'px';
    dock.style.bottom = state.pos.bottom + 'px';
  }

  function say(text, ms = 2600) {
    speechEl.textContent = text;
    speechEl.classList.add('show');
    clearTimeout(state.speechTimer);
    state.speechTimer = setTimeout(() => speechEl.classList.remove('show'), ms);
  }

  function spawnParticle(emoji, x, y) {
    const el = document.createElement('div');
    el.className = 'particle';
    el.textContent = emoji;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 920);
  }

  function bounceStage() {
    stageBox.classList.remove('jelly');
    void stageBox.offsetWidth;
    stageBox.classList.add('jelly');
    setTimeout(() => stageBox.classList.remove('jelly'), 180);
  }

  function refreshHud() {
    state.tokenPct = Math.max(0, Math.min(100, Math.round(state.tokenPct)));
    state.tempPct = Math.max(18, Math.min(100, Math.round(state.tempPct)));
    $('tokenFill').style.width = state.tokenPct + '%';
    $('tokenVal').textContent = state.tokenPct + '%';
    $('tempFill').style.width = state.tempPct + '%';
    $('tempVal').textContent = state.tempPct + '%';
    $('lvTag').textContent = `Lv.${Math.floor(state.affinity / 30) + 1}`;
    stageBox.classList.toggle('shaking', state.mood === 'overload');

    shadow.querySelectorAll('#moodPills .btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mood === state.mood);
    });
  }

  function setMood(mood, lockMs = 0, line = null) {
    if (!['idle', 'typing', 'overload', 'tokenOut'].includes(mood)) return;
    state.mood = mood;
    if (lockMs > 0) state.manualLockUntil = Date.now() + lockMs;
    if (line) say(line);
    refreshHud();
  }

  // ========================================================================
  // 互动行为：摸头搓动 / 玩具投喂 / 打字实时变速
  // ========================================================================
  let lastRubX = 0, rubAcc = 0, lastRubFx = 0;
  stageBox.addEventListener('pointermove', (e) => {
    if (e.buttons !== 0 || state.zeroG) return;
    const dx = Math.abs(e.clientX - lastRubX);
    lastRubX = e.clientX;
    rubAcc += dx;
    if (rubAcc > 42 && Date.now() - lastRubFx > 220) {
      rubAcc = 0;
      lastRubFx = Date.now();
      state.affinity += 2;
      bounceStage();
      spawnParticle(Math.random() > 0.4 ? '💖' : '✦', e.clientX, e.clientY - 8);
      audio.beep(780 + Math.random() * 180, 0.04, 'triangle', 0.035);
      if (state.affinity % 12 === 0) say('呼噜呼噜~ 羊总摸头好舒服喵！✨');
      refreshHud();
      persist();
    }
  });

  // 拖拽定位（按住标题栏或舞台拖动）
  let draggingDock = false, dragStartX = 0, dragStartY = 0, startLeft = 0, startBottom = 0;
  function startDockDrag(e) {
    if (e.target.closest('button')) return;
    draggingDock = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    const rect = dock.getBoundingClientRect();
    startLeft = rect.left;
    startBottom = window.innerHeight - rect.bottom;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function moveDockDrag(e) {
    if (!draggingDock) return;
    const nx = Math.max(8, Math.min(window.innerWidth - 140, startLeft + (e.clientX - dragStartX)));
    const ny = Math.max(8, Math.min(window.innerHeight - 140, startBottom - (e.clientY - dragStartY)));
    state.pos = { left: Math.round(nx), bottom: Math.round(ny) };
    dock.style.left = state.pos.left + 'px';
    dock.style.bottom = state.pos.bottom + 'px';
  }
  function endDockDrag() {
    if (!draggingDock) return;
    draggingDock = false;
    persist();
  }
  $('dragHandle').addEventListener('pointerdown', startDockDrag);
  stageBox.addEventListener('pointerdown', startDockDrag);
  window.addEventListener('pointermove', moveDockDrag);
  window.addEventListener('pointerup', endDockDrag);

  // 状态手动切换
  $('moodPills').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mood]');
    if (!btn) return;
    const m = btn.dataset.mood;
    audio.beep(600, 0.04, 'square', 0.03);
    const lines = {
      idle: '哈基米待机就绪，随时听候差遣喵~ ✦',
      typing: '哒哒哒！全速帮你敲代码中！💻',
      overload: '呜哇！上下文太长脑子要冒烟啦！🔥',
      tokenOut: '呜呜钱包空空，一滴 Token 都没啦… 😭'
    };
    setMood(m, 6000, lines[m]);
    bounceStage();
  });

  // 玩具互动
  shadow.querySelector('.toys').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-toy]');
    if (!btn) return;
    const rect = stageBox.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const toy = btn.dataset.toy;
    bounceStage();

    if (toy === 'fish') {
      state.tokenPct += 30;
      state.affinity += 5;
      spawnParticle('🐟', cx - 12, cy);
      spawnParticle('💖', cx + 14, cy - 10);
      audio.beep(660, 0.06, 'triangle', 0.04);
      setMood('idle', 2500, '嚼嚼嚼！鲷鱼烧真香，Token +30% 喵！');
    } else if (toy === 'coin') {
      state.tokenPct = Math.min(100, state.tokenPct + 50);
      spawnParticle('🪙', cx, cy);
      spawnParticle('✨', cx + 16, cy - 12);
      audio.beep(880, 0.07, 'square', 0.035);
      setMood('idle', 2500, '满血星币到账！今天再战十万行代码！');
    } else if (toy === 'coffee') {
      state.tempPct = 98;
      spawnParticle('⚡', cx - 14, cy - 8);
      spawnParticle('🔥', cx + 14, cy - 8);
      audio.beep(260, 0.1, 'sawtooth', 0.04);
      setMood('overload', 5500, '浓缩超频咖啡下肚！算力红温过载啦！');
    } else if (toy === 'fan') {
      state.tempPct = 28;
      spawnParticle('❄️', cx - 10, cy - 12);
      spawnParticle('💨', cx + 14, cy - 6);
      audio.beep(520, 0.08, 'sine', 0.04);
      setMood('idle', 2500, '呼~ 像素散热扇真凉快，退烧啦！');
    }
    refreshHud();
    persist();
  });

  $('themeBtn').addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    say(state.theme === 'dark' ? '已切到「暗夜星穹」毛玻璃模式 🌙' : '已切到「星梦甜紫」贴纸模式 🌸');
    persist();
  });

  $('soundBtn').addEventListener('click', () => {
    state.sound = !state.sound;
    applyTheme();
    if (state.sound) audio.beep(720, 0.06, 'triangle', 0.04);
    persist();
  });

  $('togglePanelBtn').addEventListener('click', () => {
    state.collapsed = !state.collapsed;
    applyTheme();
    persist();
  });

  // 监听真实输入框打字，驱动高速敲电脑动画
  function onHostInput(e) {
    const t = e.target;
    if (!t || (t.tagName !== 'TEXTAREA' && t.tagName !== 'INPUT' && !t.isContentEditable)) return;
    const now = Date.now();
    state.keyTimestamps.push(now);
    state.keyTimestamps = state.keyTimestamps.filter((ts) => now - ts < 1600);
    state.typingCpm = state.keyTimestamps.length;
    state.tempPct = Math.min(95, state.tempPct + 0.6);
    state.tokenPct = Math.max(0, state.tokenPct - 0.35);

    if (state.tokenPct <= 0) {
      setMood('tokenOut', 4000, 'Token 告急啦！快投喂鲷鱼烧或星币喵~');
    } else if (state.tempPct >= 92) {
      setMood('overload', 3500, '手速太快 CPU 冒烟啦！');
    } else if (now > state.manualLockUntil) {
      setMood('typing');
    }
    audio.beep(480 + Math.min(260, state.typingCpm * 18), 0.02, 'square', 0.02);
    refreshHud();

    clearTimeout(state.typingIdleTimer);
    state.typingIdleTimer = setTimeout(() => {
      state.typingCpm = 0;
      if (state.mood === 'typing' && Date.now() > state.manualLockUntil) {
        setMood('idle');
      }
    }, 1100);
  }
  document.addEventListener('input', onHostInput, true);

  // ========================================================================
  // 反重力 ZERO-G 自由弹跳桌宠
  // ========================================================================
  const zg = { x: 120, y: 120, vx: 2.8, vy: -2.2, dragging: false, lastX: 0, lastY: 0 };

  function toggleZeroG() {
    state.zeroG = !state.zeroG;
    dock.classList.toggle('zero-g-active', state.zeroG);
    zeroGPet.classList.toggle('active', state.zeroG);
    $('zeroGBtn').classList.toggle('active', state.zeroG);
    if (state.zeroG) {
      const r = stageBox.getBoundingClientRect();
      zg.x = r.left;
      zg.y = r.top;
      zg.vx = 3.2;
      zg.vy = -3.8;
      say('进入反重力 ZERO-G！拖我可以全屏抛掷，双击归位~ 🪐');
    }
  }
  $('zeroGBtn').addEventListener('click', toggleZeroG);
  zeroGPet.addEventListener('dblclick', () => { if (state.zeroG) toggleZeroG(); });
  zeroGPet.addEventListener('pointerdown', (e) => {
    zg.dragging = true;
    zg.lastX = e.clientX;
    zg.lastY = e.clientY;
    zeroGPet.setPointerCapture(e.pointerId);
  });
  zeroGPet.addEventListener('pointermove', (e) => {
    if (!zg.dragging) return;
    const dx = e.clientX - zg.lastX;
    const dy = e.clientY - zg.lastY;
    zg.x += dx;
    zg.y += dy;
    zg.vx = dx * 0.65;
    zg.vy = dy * 0.65;
    zg.lastX = e.clientX;
    zg.lastY = e.clientY;
  });
  zeroGPet.addEventListener('pointerup', () => { zg.dragging = false; });

  // ========================================================================
  // 2×2 逐帧动画主循环
  // ========================================================================
  function getTargetFps() {
    let base = 4.2;
    if (state.mood === 'typing') {
      base = Math.min(14, 6 + state.typingCpm * 0.9);
    } else if (state.mood === 'overload') {
      base = 11.5;
    } else if (state.mood === 'tokenOut') {
      base = 5.5;
    }
    return +(base * state.speedMul).toFixed(1);
  }

  function renderFallback(ctx, mood) {
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = '#A78BFA';
    ctx.beginPath();
    ctx.arc(128, 128, 72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2D1B54';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(mood.toUpperCase(), 128, 136);
  }

  function tick(ts) {
    state.fps = getTargetFps();
    const interval = 1000 / Math.max(1, state.fps);
    if (ts - state.lastFrameTime >= interval) {
      state.lastFrameTime = ts;
      state.frameIdx = (state.frameIdx + 1) % 4;
      fpsBadge.textContent = `${state.fps} FPS`;

      const frames = state.sprites[state.mood] || state.sprites.idle;
      const targetCtx = state.zeroG ? zCtx : sCtx;
      if (frames && frames[state.frameIdx]) {
        targetCtx.clearRect(0, 0, 256, 256);
        targetCtx.imageSmoothingEnabled = false;
        targetCtx.drawImage(frames[state.frameIdx], 0, 0);
      } else {
        renderFallback(targetCtx, state.mood);
      }
    }

    if (state.zeroG) {
      if (!zg.dragging) {
        zg.x += zg.vx;
        zg.y += zg.vy;
        const maxX = window.innerWidth - 120;
        const maxY = window.innerHeight - 120;
        if (zg.x <= 0 || zg.x >= maxX) {
          zg.vx *= -0.92;
          zg.x = Math.max(0, Math.min(maxX, zg.x));
        }
        if (zg.y <= 0 || zg.y >= maxY) {
          zg.vy *= -0.92;
          zg.y = Math.max(0, Math.min(maxY, zg.y));
        }
        // 保持微弱反重力飘浮
        zg.vx = Math.max(-14, Math.min(14, zg.vx * 0.996));
        zg.vy = Math.max(-14, Math.min(14, zg.vy * 0.996));
        if (Math.abs(zg.vx) < 0.8) zg.vx = (zg.vx >= 0 ? 1 : -1) * 1.1;
        if (Math.abs(zg.vy) < 0.8) zg.vy = (zg.vy >= 0 ? 1 : -1) * 0.9;
      }
      zeroGPet.style.transform = `translate3d(${Math.round(zg.x)}px, ${Math.round(zg.y)}px, 0)`;
    }

    state.rafId = requestAnimationFrame(tick);
  }

  // 自然降温定时
  const coolTimer = setInterval(() => {
    if (state.mood !== 'overload' && state.tempPct > 32) {
      state.tempPct -= 1;
      refreshHud();
    }
  }, 2200);

  // ========================================================================
  // 暴露给 Antigravity 宿主适配层的控制接口
  // ========================================================================
  window.__HAJIMI_THEME__ = {
    setState(mood, durationMs = 0, speechText = null) {
      setMood(mood, durationMs, speechText);
    },
    setMetrics({ tokenPct, tempPct } = {}) {
      if (typeof tokenPct === 'number') state.tokenPct = tokenPct;
      if (typeof tempPct === 'number') state.tempPct = tempPct;
      refreshHud();
    },
    setAnchor(selector) {
      CONFIG.anchorSelector = selector;
      applyDockPosition();
    },
    async reloadSprites(assetMap) {
      Object.assign(CONFIG.assets, assetMap);
      await Promise.all(Object.entries(CONFIG.assets).map(([k, v]) => loadSprite(k, v)));
    },
    destroy() {
      cancelAnimationFrame(state.rafId);
      clearInterval(coolTimer);
      clearTimeout(state.typingIdleTimer);
      clearTimeout(state.speechTimer);
      document.removeEventListener('input', onHostInput, true);
      window.removeEventListener('pointermove', moveDockDrag);
      window.removeEventListener('pointerup', endDockDrag);
      host.remove();
      delete window.__HAJIMI_THEME__;
    }
  };

  // 启动初始化
  applyTheme();
  applyDockPosition();
  refreshHud();
  window.addEventListener('resize', applyDockPosition);

  Promise.all(Object.entries(CONFIG.assets).map(([k, v]) => loadSprite(k, v))).then(() => {
    say('哈基米 Q版像素星穹主题已上线喵~ ✦', 3200);
    state.rafId = requestAnimationFrame(tick);
  });
})();
