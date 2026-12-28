import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATE_DIR = process.env.HAJIMI_STATE_DIR?.trim() || path.join(REPO_ROOT, 'state');
const CODEX_STATE_PATH = path.join(STATE_DIR, 'codex_live_state.json');
const HOOK_LOG_PATH = path.join(STATE_DIR, 'codex_hook.log');
const MAX_LOG_BYTES = 65536;
const STDIN_TIMEOUT_MS = 1500;

function parseArgs(argv) {
  const opts = { event: '', dryRun: false, mood: '', speech: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--event' && i + 1 < argv.length) opts.event = argv[++i];
    else if (a.startsWith('--event=')) opts.event = a.slice('--event='.length);
    else if (a === '--mood' && i + 1 < argv.length) opts.mood = argv[++i];
    else if (a.startsWith('--mood=')) opts.mood = a.slice('--mood='.length);
    else if (a === '--speech' && i + 1 < argv.length) opts.speech = argv[++i];
    else if (a.startsWith('--speech=')) opts.speech = a.slice('--speech='.length);
  }
  return opts;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function readJsonSafe(filePath, fallback) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function sleepSync(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // brief synchronous wait for Windows file lock retries
  }
}

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const text = JSON.stringify(data, null, 2);
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, text, 'utf8');
    let renamed = false;
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        fs.renameSync(tmp, filePath);
        renamed = true;
        break;
      } catch (err) {
        lastErr = err;
        if (err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES')) {
          sleepSync(25);
          continue;
        }
        break;
      }
    }
    if (!renamed) {
      fs.writeFileSync(filePath, text, 'utf8');
      if (lastErr) {
        try { fs.unlinkSync(tmp); } catch {}
      }
    }
  } finally {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {}
  }
}

function appendLog(line) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.appendFileSync(HOOK_LOG_PATH, `[${new Date().toISOString()}] ${line}\n`, 'utf8');
    const st = fs.statSync(HOOK_LOG_PATH);
    if (st.size > MAX_LOG_BYTES) {
      const content = fs.readFileSync(HOOK_LOG_PATH, 'utf8');
      const lines = content.split(/\r?\n/).filter(Boolean).slice(-200);
      fs.writeFileSync(HOOK_LOG_PATH, `${lines.join('\n')}\n`, 'utf8');
    }
  } catch {}
}

function readStdinSafe(timeoutMs = STDIN_TIMEOUT_MS) {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve('');
      return;
    }
    const chunks = [];
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { process.stdin.removeAllListeners('data'); } catch {}
      try { process.stdin.removeAllListeners('end'); } catch {}
      try { process.stdin.removeAllListeners('error'); } catch {}
      try { process.stdin.pause(); } catch {}
      resolve(Buffer.concat(chunks).toString('utf8'));
    };
    const timer = setTimeout(done, timeoutMs);
    process.stdin.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c))));
    process.stdin.on('end', done);
    process.stdin.on('error', done);
    try { process.stdin.resume(); } catch {}
  });
}

function readTranscriptTail(transcriptPath, maxBytes = 4096) {
  if (!transcriptPath || typeof transcriptPath !== 'string') return '';
  let fd = null;
  try {
    if (!fs.existsSync(transcriptPath)) return '';
    const stat = fs.statSync(transcriptPath);
    if (!stat.size) return '';
    const start = Math.max(0, stat.size - maxBytes);
    const len = stat.size - start;
    const buf = Buffer.alloc(len);
    fd = fs.openSync(transcriptPath, 'r');
    fs.readSync(fd, buf, 0, len, start);
    return buf.toString('utf8');
  } catch {
    return '';
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

function shortenToolName(name) {
  if (!name || typeof name !== 'string') return '';
  let s = name.trim();
  if (s.startsWith('mcp__')) {
    const parts = s.slice(5).split('__');
    s = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  }
  if (s.length > 24) s = `${s.slice(0, 21)}...`;
  return s;
}

function isEditToolName(name) {
  return /apply_patch|edit|write|create_file|notebook/i.test(String(name || ''));
}

function buildState(opts, payload, prev) {
  const prevToken = typeof prev?.tokenPct === 'number' ? prev.tokenPct : 88;
  const prevTemp = typeof prev?.tempPct === 'number' ? prev.tempPct : 24;
  const event = String(payload.hook_event_name || payload.hookEventName || opts.event || 'Unknown').trim();
  const toolName = String(payload.tool_name || payload.toolName || payload.tool?.name || '').trim();
  const shortTool = shortenToolName(toolName);
  const editTool = isEditToolName(toolName);
  const tail = (event === 'Stop' || event === 'Interrupt')
    ? readTranscriptTail(payload.transcript_path)
    : '';

  const quotaRe = /rate_limit|insufficient_quota|context_length_exceeded/i;
  const errorAbortMatch = tail.match(/"type"\s*:\s*"turn_aborted"[^}]*"reason"\s*:\s*"([^"]+)"/);
  const errorAbortReason = errorAbortMatch ? errorAbortMatch[1] : '';

  let mood = 'idle';
  let fpsHint = 4.2;
  let tokenPct = prevToken;
  let tempPct = prevTemp;
  let speech = 'Codex 形态待机就绪，随时待命 ⚡';
  let autoRevertMs = 0;
  let revertMood = null;

  switch (event) {
    case 'SessionStart':
      mood = 'idle';
      fpsHint = 4.2;
      tempPct = 24;
      tokenPct = clamp(prevToken, 60, 100);
      speech = 'Codex 会话接入！切换 Codex 形态就绪 ⚡';
      break;

    case 'SessionEnd':
      mood = 'idle';
      fpsHint = 4.2;
      tempPct = 22;
      speech = 'Codex 会话已收工，待机中~ ⚡';
      break;

    case 'UserPromptSubmit':
      mood = 'thinking';
      fpsHint = 4.8;
      tempPct = clamp(prevTemp + 16, 38, 72);
      tokenPct = clamp(prevToken - 2, 12, 100);
      speech = '收到 Codex 指令，深度思考推演中… 🧠⚡';
      break;

    case 'PreToolUse':
      if (editTool) {
        mood = 'typing';
        fpsHint = 8.0;
        tempPct = clamp(prevTemp + 14, 48, 86);
        speech = shortTool ? `Codex 正在改写代码 (${shortTool})… 💻⚡` : 'Codex 正在改写代码… 💻⚡';
      } else {
        mood = 'tool';
        fpsHint = 7.5;
        tempPct = clamp(prevTemp + 16, 52, 88);
        speech = shortTool ? `Codex 正在执行 ${shortTool}… 🔧⚡` : 'Codex 正在调用工具链… 🔧⚡';
      }
      break;

    case 'PostToolUse': {
      const resp = payload.tool_response || payload.toolResponse || null;
      const isError = Boolean(payload.error)
        || (resp && resp.is_error === true)
        || (resp && typeof resp.exit_code === 'number' && resp.exit_code !== 0);
      if (isError) {
        mood = 'overload';
        fpsHint = 11.5;
        tempPct = 88;
        autoRevertMs = 4000;
        revertMood = 'thinking';
        speech = `Codex 执行 ${shortTool || '工具'} 报错，正在排查！⚠️`;
      } else if (editTool) {
        mood = 'typing';
        fpsHint = 8.0;
        tempPct = clamp(prevTemp - 4, 34, 80);
        autoRevertMs = 2600;
        revertMood = 'thinking';
        speech = shortTool ? `Codex 完成 ${shortTool}，继续推演 ⚡` : 'Codex 工具执行完成，继续思考 ⚡';
      } else {
        mood = 'tool';
        fpsHint = 7.5;
        tempPct = clamp(prevTemp - 4, 34, 80);
        autoRevertMs = 2600;
        revertMood = 'thinking';
        speech = shortTool ? `Codex 完成 ${shortTool}，继续推演 ⚡` : 'Codex 工具执行完成，继续思考 ⚡';
      }
      break;
    }

    case 'PermissionRequest':
      mood = 'approval';
      fpsHint = 6.5;
      tempPct = 50;
      autoRevertMs = 0;
      revertMood = null;
      speech = shortTool
        ? `Codex 请求批准 ${shortTool}！快点 Allow 🚩`
        : 'Codex 需要你的批准才能继续！🚩';
      break;

    case 'Interrupt':
      if (errorAbortReason && errorAbortReason !== 'interrupted') {
        mood = 'overload';
        fpsHint = 11.5;
        tempPct = 88;
        autoRevertMs = 5000;
        revertMood = 'idle';
        speech = `Codex 任务异常中止 (${errorAbortReason})！⚠️`;
      } else {
        mood = 'idle';
        fpsHint = 4.2;
        tempPct = 26;
        speech = 'Codex 已中断停手，待命中~ ✋';
      }
      break;

    case 'Stop': {
      const payloadErrText = [
        payload.error,
        payload.reason,
        payload.stop_reason,
        payload.terminationReason,
      ].filter(Boolean).join(' ');
      const quotaHit = quotaRe.test(payloadErrText) || (errorAbortReason && quotaRe.test(errorAbortReason));
      const explicitErr = Boolean(payload.error)
        || (errorAbortReason && errorAbortReason !== 'interrupted')
        || /error|fail|abort/i.test(String(payload.stop_reason || payload.terminationReason || ''));

      if (quotaHit) {
        mood = 'tokenOut';
        fpsHint = 5.5;
        tokenPct = 5;
        tempPct = clamp(prevTemp, 24, 65);
        autoRevertMs = 8000;
        revertMood = 'idle';
        speech = 'Codex 额度见底啦…快补充能量！🔋';
      } else if (explicitErr) {
        mood = 'overload';
        fpsHint = 11.5;
        tempPct = 90;
        autoRevertMs = 6000;
        revertMood = 'idle';
        speech = 'Codex 本轮执行报错，请检查！🔥';
      } else {
        mood = 'done';
        fpsHint = 6.8;
        tempPct = 30;
        autoRevertMs = 5500;
        revertMood = 'idle';
        speech = 'Codex 本轮任务完工！撒花收工 ✨⚡';
      }
      break;
    }

    default:
      mood = 'thinking';
      fpsHint = 4.8;
      speech = `Codex 事件联动：${event} ⚡`;
      break;
  }

  if (opts.mood) mood = opts.mood;
  if (opts.speech) speech = opts.speech;

  return {
    source: 'codex',
    form: 'codex',
    mood,
    fpsHint,
    tokenPct: clamp(tokenPct, 0, 100),
    tempPct: clamp(tempPct, 15, 100),
    speech,
    event,
    toolName,
    sessionId: payload.session_id || payload.sessionId || '',
    model: payload.model || '',
    updatedAt: Date.now(),
    autoRevertMs,
    revertMood,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  try {
    const raw = await readStdinSafe();
    let payload = {};
    if (raw && raw.trim()) {
      try {
        const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
        if (parsed && typeof parsed === 'object') payload = parsed;
      } catch {
        payload = {};
      }
    }
    const prev = readJsonSafe(CODEX_STATE_PATH, null);
    const state = buildState(opts, payload, prev);

    if (opts.dryRun) {
      process.stdout.write(`${JSON.stringify(state, null, 2)}\n`);
      return;
    }

    writeJsonAtomic(CODEX_STATE_PATH, state);
    appendLog(`event=${state.event} mood=${state.mood} tool=${state.toolName || '-'} temp=${state.tempPct} token=${state.tokenPct}`);
  } catch (err) {
    if (opts.dryRun) {
      process.stderr.write(`${err?.message || err}\n`);
    } else {
      appendLog(`error=${err?.message || err}`);
    }
  }
}

main().then(() => process.exit(0));
