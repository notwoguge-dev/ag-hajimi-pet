const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function validateFiles(paths) {
  if (!Array.isArray(paths) || !paths.length) throw new Error('没有收到文件');
  const files = [...new Set(paths)];
  for (const file of files) {
    if (typeof file !== 'string' || !path.isAbsolute(file)) throw new Error('文件路径无效');
    if (!(await fs.stat(file)).isFile()) throw new Error('请投喂文件，文件夹还啃不动');
  }
  return files;
}

function fileReferences(files) {
  return files.map(file => `"${file}"`).join('\n');
}

const FIND_INPUT_FN = `function findInput() {
  const direct = document.querySelector(
    '[aria-label="Message input"][contenteditable="true"], [aria-label="消息输入框"][contenteditable="true"]'
  );
  if (direct && (direct.offsetWidth || direct.offsetHeight)) return direct;
  const candidates = [...document.querySelectorAll('[contenteditable="true"]')].filter(el => {
    if (!(el.offsetWidth || el.offsetHeight)) return false;
    const role = (el.getAttribute('role') || '').toLowerCase();
    const aria = (el.getAttribute('aria-label') || '').toLowerCase();
    return role === 'combobox' || role === 'textbox' || /message|input|prompt|chat|消息|输入|对话/.test(aria);
  });
  return candidates[0] || direct || null;
}`;

const FIND_NEW_CHAT_FN = `function findNewChatControl() {
  const direct = document.querySelector(
    'button[aria-label="New Conversation"], a[aria-label="New Conversation"], button[aria-label="新建对话"], a[aria-label="新建对话"]'
  );
  if (direct && !direct.disabled && (direct.offsetWidth || direct.offsetHeight)) return direct;
  const labelRe = /^(new (conversation|chat|thread)|新建(对话|聊天|会话)|新对话|新聊天)$/i;
  const all = [...document.querySelectorAll('a, button, [role="button"]')];
  const exact = all.find(el => {
    if (el.disabled || !(el.offsetWidth || el.offsetHeight)) return false;
    const aria = (el.getAttribute('aria-label') || '').trim();
    const title = (el.getAttribute('title') || '').trim();
    const text = (el.innerText || '').trim();
    return labelRe.test(aria) || labelRe.test(title) || labelRe.test(text);
  });
  if (exact) return exact;
  const homeLink = document.querySelector('a[href="/"]');
  if (homeLink && (homeLink.offsetWidth || homeLink.offsetHeight)) return homeLink;
  return null;
}`;

async function connectAntigravity() {
  const response = await fetch('http://127.0.0.1:9222/json/list', { signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw new Error('无法连接 Antigravity');
  const allPages = (await response.json()).filter(t => t.type === 'page' && t.webSocketDebuggerUrl);
  let targets = allPages.filter(t => /Antigravity/i.test(t.title || ''));
  if (targets.length > 1) {
    const localTargets = targets.filter(t => /^https?:\/\/(127\.0\.0\.1|localhost):\d+\//i.test(t.url || ''));
    if (localTargets.length === 1) targets = localTargets;
  }
  if (targets.length !== 1) throw new Error('没有找到唯一的 Antigravity 聊天窗口');
  const endpoint = new URL(targets[0].webSocketDebuggerUrl);
  if (endpoint.hostname !== '127.0.0.1' || endpoint.port !== '9222') throw new Error('调试地址无效');
  const socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.close(); reject(new Error('连接超时')); }, 3000);
    socket.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
    socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('调试连接失败')); }, { once: true });
  });
  let id = 0;
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      const requestId = ++id;
      const cleanup = () => { clearTimeout(timer); socket.removeEventListener('message', onMessage); };
      const timer = setTimeout(() => { cleanup(); reject(new Error(`${method} 超时`)); }, 5000);
      function onMessage(event) {
        const msg = JSON.parse(event.data);
        if (msg.id !== requestId) return;
        cleanup();
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
      socket.addEventListener('message', onMessage);
      socket.send(JSON.stringify({ id: requestId, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error('聊天界面不兼容');
    return result.result.value;
  }
  return { call, evaluate, close: () => socket.close() };
}

async function fillAntigravity(files, connect = connectAntigravity) {
  const client = await connect();
  const { call, evaluate } = client;
  try {
    // Create a fresh draft via the app's own New Conversation action.
    const initialUrl = await evaluate('location.href');
    let clicked = await evaluate(`(() => {
      ${FIND_NEW_CHAT_FN}
      const ctrl = findNewChatControl();
      if (!ctrl) return false;
      ctrl.click(); return true;
    })()`);
    if (!clicked) {
      // If sidebar is collapsed, reveal it and retry finding the New Conversation link/button.
      const toggled = await evaluate(`(() => {
        const btn = document.querySelector(
          'button[aria-label="显示/隐藏边栏"], button[aria-label="Toggle sidebar"], button[aria-label="Show sidebar"], button[aria-label="Open sidebar"]'
        );
        if (!btn || btn.disabled) return false;
        btn.click(); return true;
      })()`);
      if (toggled) {
        await delay(250);
        clicked = await evaluate(`(() => {
          ${FIND_NEW_CHAT_FN}
          const ctrl = findNewChatControl();
          if (!ctrl) return false;
          ctrl.click(); return true;
        })()`);
      }
    }
    if (!clicked) {
      // If already sitting on a fresh empty draft outside /c/, reuse it directly.
      const alreadyFresh = await evaluate(`(() => {
        ${FIND_INPUT_FN}
        const input = findInput();
        return !!input && !input.innerText.trim() && !location.pathname.startsWith('/c/');
      })()`);
      if (!alreadyFresh) throw new Error('找不到新建对话按钮');
    }
    let ready = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      await delay(150);
      ready = await evaluate(`(() => {
        ${FIND_INPUT_FN}
        const input = findInput();
        return !!input && !input.innerText.trim() && (location.href !== ${JSON.stringify(initialUrl)} || !location.pathname.startsWith('/c/'));
      })()`);
      if (ready) break;
    }
    if (!ready) throw new Error('未确认进入新聊天');
    // The agent can read the original file by absolute path even if its picker rejects that type.
    const focused = await evaluate(`(() => {
      ${FIND_INPUT_FN}
      const input = findInput();
      if (!input || input.innerText.trim()) return false;
      input.focus(); return document.activeElement === input || input.contains(document.activeElement);
    })()`);
    if (!focused) throw new Error('新聊天输入框不可用');
    await call('Input.insertText', { text: fileReferences(files) });
    const confirmed = await evaluate(`(() => {
      ${FIND_INPUT_FN}
      const input = findInput();
      return !!input && ${JSON.stringify(files)}.every(file => input.innerText.includes(file));
    })()`);
    if (!confirmed) throw new Error('无法确认文件路径已进入输入框');
    // Add genuine attachments when the app exposes its native file picker.
    let attached = 0;
    for (const file of files) {
      try {
        const { root } = await call('DOM.getDocument');
        const { nodeId } = await call('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type="file"]' });
        if (!nodeId) break;
        await call('DOM.setFileInputFiles', { nodeId, files: [file] });
        const name = path.basename(file);
        for (let attempt = 0; attempt < 10; attempt++) {
          await delay(150);
          const visible = await evaluate(`(() => {
            ${FIND_INPUT_FN}
            const input = findInput();
            const container = input?.parentElement?.parentElement?.parentElement?.parentElement || input?.parentElement?.parentElement?.parentElement;
            if (!container) return false;
            return [...container.querySelectorAll('[title],[aria-label],img,span,div')].some(el =>
              !input.contains(el) && (
                [el.title, el.getAttribute('aria-label'), el.alt].some(v => v === ${JSON.stringify(name)})
                || (el.children.length === 0 && (el.textContent || '').trim() === ${JSON.stringify(name)})
              ));
          })()`);
          if (visible) { attached++; break; }
        }
      } catch { /* Keep the already verified local file reference. */ }
    }
    await call('Page.bringToFront').catch(() => {});
    return { ok: true, source: 'antigravity', attached, count: files.length };
  } finally { client.close(); }
}

async function fillCodex(files) {
  // Windows accessibility integration leaves the result as a draft. The helper never presses Enter.
  const result = await run('powershell.exe', ['-NoProfile', '-STA', '-File', path.join(__dirname, 'feed-codex.ps1')], {
    windowsHide: true, timeout: 30000, env: { ...process.env, HAJIMI_FEED_TEXT: fileReferences(files), HAJIMI_FEED_FILES: JSON.stringify(files) },
  });
  const status = JSON.parse(result.stdout.trim());
  if (!status.confirmed) throw new Error('Codex 输入框不可用');
  return { ok: true, source: 'codex', attached: status.attached, count: files.length };
}

async function feedFiles(paths, source, { preview = false } = {}) {
  const files = await validateFiles(paths);
  if (preview) {
    await delay(900);
    return { ok: true, preview: true, count: files.length, attached: 0, source, draft: fileReferences(files) };
  }
  return source === 'codex' ? fillCodex(files) : fillAntigravity(files);
}

module.exports = { feedFiles, validateFiles, fileReferences, fillAntigravity };
