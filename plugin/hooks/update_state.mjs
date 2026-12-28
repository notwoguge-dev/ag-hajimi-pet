import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function resolveSharedLivePath() {
  if (process.env.HAJIMI_LIVE_STATE_PATH && process.env.HAJIMI_LIVE_STATE_PATH.trim()) {
    return process.env.HAJIMI_LIVE_STATE_PATH.trim();
  }
  if (process.env.HAJIMI_STATE_DIR && process.env.HAJIMI_STATE_DIR.trim()) {
    return path.join(process.env.HAJIMI_STATE_DIR.trim(), 'live_state.json');
  }
  const targetCfg = readJsonSafe(path.join(PLUGIN_ROOT, 'state_target.json'), null);
  if (targetCfg && typeof targetCfg.stateDir === 'string' && targetCfg.stateDir.trim()) {
    return path.join(targetCfg.stateDir.trim(), 'live_state.json');
  }
  return path.join(os.homedir(), '.gemini', 'hajimi-suite', 'state', 'live_state.json');
}

function resolveDataDir() {
  if (process.env.PLUGIN_DATA && process.env.PLUGIN_DATA.trim()) {
    return process.env.PLUGIN_DATA.trim();
  }
  return path.join(os.tmpdir(), 'hajimi-starry-theme-data');
}

function readJsonSafe(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

async function main() {
  let raw = '';
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch {
    process.stdout.write('{}');
    return;
  }

  let payload = {};
  try {
    payload = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    process.stdout.write('{}');
    return;
  }

  try {
    const dataDir = resolveDataDir();
    const livePath = path.join(dataDir, 'live_state.json');
    const prev = readJsonSafe(livePath, {
      mood: 'idle',
      fpsHint: 4.2,
      tokenPct: 85,
      tempPct: 26,
      speech: '哈基米 12 态满血就绪喵~ ✦',
      event: 'init',
      updatedAt: 0,
    });

    const ev = String(payload.hookEventName || '');
    const now = Date.now();
    const next = {
      ...prev,
      event: ev,
      updatedAt: now,
      autoRevertMs: 0,
      revertMood: null,
    };

    if (ev === 'SessionStart') {
      next.mood = 'idle';
      next.fpsHint = 4.2;
      next.tokenPct = 85;
      next.tempPct = 26;
      next.speech = '新会话开启！12 态满血哈基米来陪你啦喵~ ✦';
    } else if (ev === 'PreInvocation') {
      const inv = Number(payload.invocationNum || 0);
      next.tokenPct = clamp(Math.round((prev.tokenPct ?? 85) - 2), 20, 100);
      next.tempPct = clamp(Math.round((prev.tempPct ?? 30) + 3), 22, 82);
      if (inv === 0) {
        next.mood = 'thinking';
        next.fpsHint = 4.8;
        next.speech = '收到指令！转转小齿轮深度思考中喵~ 💡';
      } else {
        next.mood = 'typing';
        next.fpsHint = Number(Math.min(14, 7 + inv * 1.2).toFixed(1));
        next.speech = `第 ${inv + 1} 轮冲刺输出代码中！哒哒哒~ 💻`;
      }
    } else if (ev === 'PostToolUse') {
      const toolName = (payload.toolCall && payload.toolCall.name) || 'tool';
      const err = payload.error ? String(payload.error).trim() : '';
      if (err) {
        next.mood = 'overload';
        next.fpsHint = 11.5;
        next.tempPct = clamp(Math.round((prev.tempPct ?? 45) + 18), 20, 100);
        const shortErr = err.slice(0, 40);
        next.speech = `呜哇！工具 ${toolName} 报错了：${shortErr} 🔥`;
      } else {
        next.mood = 'tool';
        next.fpsHint = 7.5;
        next.tempPct = clamp(Math.round((prev.tempPct ?? 38) + 1), 20, 82);
        next.speech = `护目镜戴好！刚跑完 ${toolName} 喵~ 🔧`;
      }
    } else if (ev === 'Stop') {
      const reason = String(payload.terminationReason || '');
      const stopErr = payload.error ? String(payload.error).trim() : '';
      if (reason === 'MAX_TOKEN_BUDGET_EXCEEDED') {
        next.mood = 'tokenOut';
        next.fpsHint = 5.5;
        next.tokenPct = 0;
        next.speech = '呜呜 Token 预算用尽啦！快投喂鲷鱼烧 😭';
      } else if (
        reason === 'ERROR' ||
        reason === 'MAX_INVOCATIONS' ||
        reason === 'MAX_FORCED_INVOCATIONS' ||
        stopErr
      ) {
        next.mood = 'overload';
        next.fpsHint = 11.5;
        next.tempPct = clamp(Math.max(88, Math.round((prev.tempPct ?? 50) + 15)), 20, 100);
        next.speech = stopErr
          ? `任务异常中断：${stopErr.slice(0, 38)} 🔥`
          : `触发限制（${reason}），脑子要冒烟啦！🔥`;
      } else if (reason === 'USER_CANCELED') {
        next.mood = 'idle';
        next.fpsHint = 4.2;
        next.tempPct = clamp(Math.round((prev.tempPct ?? 40) - 10), 22, 55);
        next.speech = '已停下休息喵，随时叫我~ ✦';
      } else {
        next.mood = 'done';
        next.fpsHint = 6.8;
        next.autoRevertMs = 4200;
        next.revertMood = 'idle';
        next.tokenPct = clamp(Math.round((prev.tokenPct ?? 75) + 12), 35, 95);
        next.tempPct = clamp(Math.round((prev.tempPct ?? 48) - 22), 24, 55);
        next.speech = '大功告成！抱紧大爱心撒花庆祝喵~ 💖✨';
      }
    } else {
      process.stdout.write('{}');
      return;
    }

    writeJsonAtomic(livePath, next);
    try {
      writeJsonAtomic(resolveSharedLivePath(), next);
    } catch {
      // Optional mirror for standalone floating desktop pet
    }
  } catch {
    // Fail-open so hooks never block the agent loop
  }

  process.stdout.write('{}');
}

main();
