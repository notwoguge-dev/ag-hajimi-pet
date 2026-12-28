import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const WORK_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPRITES_512 = path.join(WORK_DIR, 'assets', 'sprites_512');
const SRC_DIR = path.join(WORK_DIR, 'src');
const DIST_DIR = path.join(WORK_DIR, 'dist');
const PLUGIN_SERVER_DIR = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'hajimi-starry-theme', 'server');

fs.mkdirSync(DIST_DIR, { recursive: true });
fs.mkdirSync(PLUGIN_SERVER_DIR, { recursive: true });

function pngToDataUrl(fileName) {
  const buf = fs.readFileSync(path.join(SPRITES_512, fileName));
  return `data:image/png;base64,${buf.toString('base64')}`;
}

const PURE_CSS = `
:root {
  --pink: #FF4DA6;
  --gold: #FFC845;
  --cyan: #67E8F9;
  --lavender: #A78BFA;
  --purple-deep: #2D1B54;
}

html[data-theme="pastel"] {
  --page-bg: #F3EAFF;
  --grid-dot: rgba(167, 139, 250, 0.36);
  --frame-bg: #FFFFFF;
  --card-bg: #FFFFFF;
  --chat-bg: #F7F1FF;
  --bubble-ai: #FFFFFF;
  --ink: #2D1B54;
  --ink-muted: #6E599C;
  --border: #2D1B54;
  --shadow: #2D1B54;
  --input-bg: #FFFFFF;
  --pill-bg: #FFFFFF;
  --stage-bg: radial-gradient(circle at 50% 60%, rgba(167, 139, 250, 0.28) 0%, rgba(255, 77, 166, 0.10) 58%, rgba(243, 234, 255, 0.78) 100%);
  --frame-glow: 4px 4px 0 #2D1B54;
  --glass-blur: 0px;
}

html[data-theme="night"] {
  --page-bg: #15122B;
  --grid-dot: rgba(167, 139, 250, 0.22);
  --frame-bg: rgba(26, 22, 54, 0.90);
  --card-bg: rgba(26, 22, 54, 0.85);
  --chat-bg: rgba(16, 13, 36, 0.80);
  --bubble-ai: rgba(34, 28, 70, 0.92);
  --ink: #F5F0FF;
  --ink-muted: #C4B5FD;
  --border: #A78BFA;
  --shadow: #090617;
  --input-bg: rgba(31, 26, 61, 0.94);
  --pill-bg: rgba(38, 32, 74, 0.94);
  --stage-bg: radial-gradient(circle at 50% 60%, rgba(103, 232, 249, 0.20) 0%, rgba(167, 139, 250, 0.14) 58%, rgba(21, 18, 43, 0.82) 100%);
  --frame-glow: 4px 4px 0 #090617, 0 0 26px rgba(167, 139, 250, 0.30);
  --glass-blur: 18px;
}

* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }

html, body {
  margin: 0;
  padding: 0;
  height: 100dvh;
  width: 100%;
  overflow: hidden;
  font-family: var(--font-sans, system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif);
  color: var(--ink);
  background-color: var(--page-bg);
  background-image:
    radial-gradient(var(--grid-dot) 2px, transparent 2px),
    linear-gradient(to right, rgba(167, 139, 250, 0.08) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(167, 139, 250, 0.08) 1px, transparent 1px);
  background-size: 24px 24px;
  touch-action: manipulation;
}

.font-mono-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.pixel-canvas { image-rendering: pixelated; image-rendering: crisp-edges; }
.hidden { display: none !important; }

.viewport-shell {
  height: 100dvh;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
}

.app-frame {
  width: 100%;
  max-width: 540px;
  height: 100%;
  max-height: 920px;
  background: var(--frame-bg);
  backdrop-filter: blur(var(--glass-blur));
  -webkit-backdrop-filter: blur(var(--glass-blur));
  border: 3px solid var(--border);
  border-radius: 22px;
  box-shadow: var(--frame-glow);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
  transition: background 0.25s ease, border-color 0.25s ease;
}

.app-frame.overload-alert {
  border-color: #FF4DA6;
  box-shadow: 4px 4px 0 #FF4DA6, 0 0 26px rgba(255, 77, 166, 0.45);
}

.q-card {
  background: var(--card-bg);
  border: 3px solid var(--border);
  border-radius: 16px;
  box-shadow: 4px 4px 0 var(--shadow);
}

.q-btn {
  appearance: none;
  border: 2.5px solid var(--border);
  border-radius: 12px;
  box-shadow: 3px 3px 0 var(--shadow);
  transition: transform 0.09s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.09s ease;
  cursor: pointer;
  user-select: none;
  color: inherit;
  font-family: inherit;
}
.q-btn:active {
  transform: translate(2.5px, 2.5px) scale(0.97);
  box-shadow: 0.5px 0.5px 0 var(--shadow);
}

.q-pill {
  appearance: none;
  border: 2px solid var(--border);
  border-radius: 999px;
  box-shadow: 2.5px 2.5px 0 var(--shadow);
  transition: transform 0.09s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.09s ease;
  cursor: pointer;
  user-select: none;
  font-family: inherit;
  color: var(--ink);
  background: var(--pill-bg);
}
.q-pill:active {
  transform: translate(2px, 2px) scale(0.96);
  box-shadow: 0.5px 0.5px 0 var(--shadow);
}

.no-scrollbar::-webkit-scrollbar { display: none; }
.no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
.cute-scroll::-webkit-scrollbar { width: 5px; }
.cute-scroll::-webkit-scrollbar-track { background: transparent; }
.cute-scroll::-webkit-scrollbar-thumb { background: rgba(167, 139, 250, 0.48); border-radius: 999px; }

/* Header */
.top-header { padding: 10px 10px 6px; flex-shrink: 0; display: flex; flex-direction: column; gap: 7px; }
.top-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.brand-group { display: flex; align-items: center; gap: 6px; min-width: 0; }
.brand-badge {
  padding: 4px 10px;
  background: linear-gradient(90deg, #A78BFA, #FF4DA6, #FFC845);
  color: #2D1B54;
  font-size: 11px;
  font-weight: 900;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: default;
}
.affinity-pill { padding: 2px 8px; display: flex; align-items: center; gap: 6px; min-width: 0; cursor: default; }
.affinity-label { font-size: 10px; font-weight: 900; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.affinity-track { width: 38px; height: 8px; border-radius: 999px; background: rgba(45, 27, 84, 0.16); border: 1.5px solid var(--border); overflow: hidden; flex-shrink: 0; }
.affinity-bar { height: 100%; background: linear-gradient(90deg, #FF4DA6, #FFC845); transition: width 0.3s ease; }

.top-btns { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
.icon-sq { width: 31px; height: 31px; display: flex; align-items: center; justify-content: center; font-size: 14px; background: var(--pill-bg); padding: 0; }
.icon-zerog { background: linear-gradient(135deg, #67E8F9, #A78BFA); color: #2D1B54; }
.icon-mgr { background: #FFF3C4; color: #2D1B54; }

/* Bars card */
.bars-card { padding: 7px 11px; display: flex; flex-direction: column; gap: 6px; }
.bar-head { display: flex; align-items: center; justify-content: space-between; font-size: 11px; font-weight: 800; margin-bottom: 3px; }
.token-val { font-weight: 800; color: #FF4DA6; }
.temp-val { font-weight: 800; color: #38BDF8; }
.token-track { height: 14px; border-radius: 999px; background: var(--frame-bg); border: 2px solid var(--border); padding: 2px; display: flex; gap: 2px; }
.token-seg { flex: 1; height: 100%; border-radius: 999px; transition: all 0.3s ease; }
.seg-cyan { background: #67E8F9; }
.seg-lav { background: #A78BFA; }
.seg-pink { background: #FF4DA6; }
.seg-low { background: #FF4DA6; animation: tempPulse 0.55s ease-in-out infinite; }
.seg-empty { background: rgba(45, 27, 84, 0.12); }

.temp-track { height: 14px; border-radius: 999px; background: var(--frame-bg); border: 2px solid var(--border); padding: 2px; overflow: hidden; }
.temp-fill { height: 100%; border-radius: 999px; transition: width 0.3s ease; background: linear-gradient(90deg, #67E8F9, #FFC845, #FF4DA6); }
.temp-hot { animation: tempPulse 0.45s ease-in-out infinite; }

/* Chat feed */
.chat-sec { flex: 1; min-height: 0; padding: 3px 10px; display: flex; flex-direction: column; }
.chat-feed {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  border-radius: 18px;
  background: var(--chat-bg);
  border: 3px solid var(--border);
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.msg-row { display: flex; }
.msg-row-user { justify-content: flex-end; }
.msg-row-ai { justify-content: flex-start; }
.bubble-user {
  max-width: 84%;
  padding: 6px 14px;
  border-radius: 999px;
  color: #FFFFFF;
  border: 2.5px solid var(--border);
  box-shadow: 2.5px 2.5px 0 var(--shadow);
  font-size: 12.5px;
  font-weight: 800;
  background: linear-gradient(135deg, #FF4DA6, #D946EF);
  word-break: break-word;
}
.bubble-ai {
  max-width: 90%;
  padding: 8px 12px;
  border-radius: 16px 16px 16px 4px;
  background: var(--bubble-ai);
  border: 2.5px solid var(--border);
  box-shadow: 3px 3px 0 var(--shadow);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
  word-break: break-word;
}
.bubble-sender { font-size: 10px; font-weight: 900; color: #FF4DA6; margin-bottom: 2px; }
.q-code-block {
  background: #2D1B54;
  color: #F5F3FF;
  padding: 7px 10px;
  border-radius: 10px;
  display: block;
  margin: 6px 0;
  font-size: 11px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  border: 1.5px solid rgba(167, 139, 250, 0.5);
}

/* Perch dock seated DIRECTLY ABOVE typing box */
.perch-dock { padding: 4px 10px; flex-shrink: 0; user-select: none; }
.perch-card { padding: 8px; display: flex; align-items: stretch; gap: 8px; }
.hajimi-perch {
  position: relative;
  width: 126px;
  min-height: 126px;
  flex-shrink: 0;
  border-radius: 14px;
  border: 2px solid var(--border);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  overflow: visible;
  background: var(--stage-bg);
}
.corner-star-tl { position: absolute; top: 4px; left: 6px; font-size: 10px; color: #FFC845; pointer-events: none; }
.corner-star-br { position: absolute; bottom: 8px; right: 6px; font-size: 9px; color: #FF4DA6; pointer-events: none; }
.combo-badge {
  position: absolute;
  top: -10px;
  right: 4px;
  padding: 1px 6px;
  border-radius: 999px;
  background: #FF4DA6;
  color: #FFFFFF;
  border: 1.5px solid #2D1B54;
  font-size: 9px;
  font-weight: 900;
  z-index: 40;
  pointer-events: none;
  animation: hjBounce 0.6s ease-in-out infinite alternate;
}
@keyframes hjBounce { from { transform: translateY(0); } to { transform: translateY(-3px); } }

.mini-speech {
  background: var(--frame-bg);
  color: var(--ink);
  border: 2.5px solid var(--border);
  border-radius: 14px;
  box-shadow: 2.5px 2.5px 0 var(--shadow);
  animation: speechPop 0.18s cubic-bezier(0.34, 1.56, 0.64, 1);
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 800;
  white-space: nowrap;
  max-width: 248px;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
  z-index: 50;
}
.perch-speech { position: absolute; top: -36px; left: 0; }
.zerog-speech { position: absolute; top: -34px; left: 50%; transform: translateX(-50%); }

.sprite-main { width: 114px; height: 114px; pointer-events: none; }
.zerog-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; font-size: 10px; font-weight: 900; color: var(--ink-muted); gap: 2px; }
.stage-cta {
  position: absolute;
  bottom: -10px;
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  padding: 2px 8px;
  font-size: 9.5px;
  font-weight: 900;
  z-index: 30;
  background: var(--pill-bg);
  color: var(--ink);
}
.stage-cta:active { transform: translateX(-50%) translate(1.5px, 1.5px); }

.perch-right { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; gap: 6px; }
.state-row { display: flex; align-items: center; gap: 4px; overflow-x: auto; padding: 2px 0; }
.state-pill { padding: 2px 7px; font-size: 10px; font-weight: 900; flex-shrink: 0; background: var(--pill-bg); color: var(--ink); }
.state-pill.active { background: #67E8F9; color: #2D1B54; }
.fps-badge {
  font-size: 9.5px;
  font-weight: 900;
  padding: 2px 6px;
  border-radius: 6px;
  background: #2D1B54;
  color: #67E8F9;
  margin-left: auto;
  flex-shrink: 0;
}

.toy-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; flex: 1; }
.toy-btn {
  padding: 5px 2px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  line-height: 1.15;
  color: #2D1B54;
}
.toy-emoji { font-size: 14px; }
.toy-lbl { font-size: 9.5px; font-weight: 900; margin-top: 2px; }
.bg-pet { background: #FFE4F0; }
.bg-fish { background: #FFF6D6; }
.bg-coin { background: #FEF3C7; }
.bg-over { background: #FCE7F3; }
.bg-cool { background: #E0F7FA; }
.bg-wand { background: #F3E8FF; }
.bg-wand.wand-on { background: #FF4DA6; color: #FFFFFF; }

/* Quick chips row */
.chips-row { padding: 4px 11px; flex-shrink: 0; display: flex; align-items: center; gap: 6px; overflow-x: auto; }
.quick-chip { padding: 4px 10px; font-size: 10.5px; font-weight: 800; flex-shrink: 0; white-space: nowrap; }
.chip-pink { background: #FFE4F0; color: #2D1B54; }
.chip-gold { background: #FFF6D6; color: #2D1B54; }
.chip-cyan { background: #E0F7FA; color: #2D1B54; }
.chip-mode { padding: 4px 9px; font-size: 10.5px; font-weight: 900; flex-shrink: 0; white-space: nowrap; display: none; align-items: center; gap: 3px; background: var(--pill-bg); color: var(--ink); }
.chip-mode.mode-host-on { background: linear-gradient(135deg, #67E8F9, #A78BFA); color: #2D1B54; }

/* Bottom typing box */
.composer-bar { padding: 2px 10px 10px; flex-shrink: 0; display: flex; align-items: center; gap: 8px; }
.chat-input {
  flex: 1;
  min-width: 0;
  padding: 10px 13px;
  border-radius: 16px;
  background: var(--input-bg);
  color: var(--ink);
  border: 3px solid var(--border);
  box-shadow: 3px 3px 0 var(--shadow);
  font-size: 12.5px;
  font-weight: 700;
  outline: none;
  font-family: inherit;
}
.chat-input:focus { border-color: #FF4DA6; box-shadow: 3px 3px 0 #FF4DA6; }
.send-btn {
  padding: 10px 15px;
  border-radius: 16px;
  background: linear-gradient(135deg, #FF4DA6, #FFC845);
  color: #2D1B54;
  font-weight: 900;
  font-size: 12.5px;
  flex-shrink: 0;
  white-space: nowrap;
}

/* Overlays */
.flying-projectile { position: fixed; z-index: 95; pointer-events: none; font-size: 26px; transform: translate(-50%, -50%); filter: drop-shadow(0 4px 6px rgba(45, 27, 84, 0.35)); }
#drag-ghost { position: fixed; z-index: 98; pointer-events: none; font-size: 34px; transform: translate(-50%, -50%) scale(1.15); filter: drop-shadow(0 6px 10px rgba(45, 27, 84, 0.35)); display: none; }
#wand-star { position: fixed; z-index: 90; width: 28px; height: 28px; pointer-events: none; transform: translate(-50%, -50%); display: none; filter: drop-shadow(0 0 8px #FF4DA6) drop-shadow(0 0 14px #FFC845); }

#zerog-pet { position: fixed; z-index: 88; width: 140px; height: 140px; cursor: grab; display: none; touch-action: none; }
#zerog-pet:active { cursor: grabbing; }
#zerog-canvas { width: 100%; height: 100%; pointer-events: none; }
#btn-zerog-dock { position: absolute; bottom: -28px; left: 50%; transform: translateX(-50%); white-space: nowrap; padding: 4px 12px; font-size: 11px; font-weight: 900; background: #FFC845; color: #2D1B54; }

#drop-overlay { position: fixed; inset: 0; z-index: 150; background: rgba(21, 18, 43, 0.78); backdrop-filter: blur(6px); display: none; align-items: center; justify-content: center; pointer-events: none; }
.drop-card { padding: 20px 24px; text-align: center; background: #FFFFFF; color: #2D1B54; }

/* Sprite manager modal */
.sprite-modal { position: fixed; inset: 0; z-index: 100; background: rgba(21, 18, 43, 0.74); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 12px; }
.modal-card { width: 100%; max-width: 460px; max-height: 90dvh; overflow-y: auto; background: var(--frame-bg); border: 3px solid var(--border); border-radius: 22px; box-shadow: 5px 5px 0 var(--shadow); padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.modal-head { display: flex; align-items: center; justify-content: space-between; }
.modal-title { margin: 0; font-size: 14px; font-weight: 900; }
.modal-close { width: 28px; height: 28px; background: var(--pill-bg); font-size: 12px; font-weight: 900; display: flex; align-items: center; justify-content: center; padding: 0; }
.modal-batch { padding: 9px 12px; background: linear-gradient(90deg, #FF4DA6, #FFC845); color: #2D1B54; font-size: 12px; font-weight: 900; text-align: center; }
.speed-card { padding: 8px 12px; display: flex; align-items: center; gap: 10px; }
.speed-lbl { font-size: 11px; font-weight: 900; flex-shrink: 0; }
.speed-slider { flex: 1; accent-color: #FF4DA6; }
.speed-val { font-size: 11px; font-weight: 900; width: 34px; text-align: right; color: #FF4DA6; }
.modal-note { margin: 0; font-size: 11px; color: var(--ink-muted); line-height: 1.45; }
.slots-list { display: flex; flex-direction: column; gap: 9px; }
.slot-card { padding: 9px; display: flex; flex-direction: column; gap: 7px; }
.slot-swap-selected { border-color: #FF4DA6 !important; box-shadow: 0 0 0 3px rgba(255, 77, 166, 0.35), 3px 3px 0 #FF4DA6 !important; }
.slot-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
.slot-meta { display: flex; align-items: center; gap: 8px; }
.slot-thumb { width: 46px; height: 46px; border-radius: 12px; border: 2px solid var(--border); background: var(--chat-bg); display: flex; align-items: center; justify-content: center; overflow: hidden; flex-shrink: 0; }
.slot-thumb canvas { width: 42px; height: 42px; }
.slot-title { font-size: 11.5px; font-weight: 900; }
.slot-sub { font-size: 10px; font-weight: 700; color: var(--ink-muted); }
.slot-actions { display: flex; align-items: center; gap: 4px; }
.mini-btn { padding: 2px 7px; font-size: 10px; font-weight: 900; color: #2D1B54; display: inline-flex; align-items: center; cursor: pointer; }
.bg-lav-soft { background: #F3E8FF; }
.bg-cyan-soft { background: #E0F7FA; }
.bg-gold-soft { background: #FFF3C4; }
.slot-strip { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.strip-cell { border-radius: 8px; border: 1px solid rgba(45, 27, 84, 0.25); background: var(--chat-bg); padding: 4px; display: flex; flex-direction: column; align-items: center; }
.strip-img { width: 38px; height: 38px; object-fit: contain; }
.strip-empty { width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; font-size: 10px; opacity: 0.35; }
.strip-lbl { font-size: 9px; font-weight: 800; color: var(--ink-muted); margin-top: 2px; }
.modal-foot { display: flex; gap: 8px; padding-top: 2px; }
.foot-btn { flex: 1; padding: 8px; font-size: 11.5px; font-weight: 900; background: var(--pill-bg); }
.foot-done { background: #67E8F9; color: #2D1B54; }

/* Toast */
#toast-box { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 120; display: flex; flex-direction: column; gap: 5px; pointer-events: none; }
.toast-item { padding: 5px 12px; font-size: 11px; font-weight: 900; background: var(--frame-bg); color: var(--ink); white-space: nowrap; }

/* Animations */
@keyframes speechPop { from { opacity: 0; transform: translateY(5px) scale(0.85); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes ctaGlow { 0%, 100% { box-shadow: 2px 2px 0 var(--shadow), 0 0 0 0 rgba(255, 77, 166, 0.55); } 50% { box-shadow: 2px 2px 0 var(--shadow), 0 0 12px 2px rgba(255, 77, 166, 0.68); } }
.cta-pulse { animation: ctaGlow 1.8s ease-in-out infinite; }
@keyframes tempPulse { 0%, 100% { filter: brightness(1); } 50% { filter: brightness(1.35); } }
.frame-shake { animation: frameShake 0.32s ease-in-out; }
@keyframes frameShake { 0%,100% { transform: translate(0,0); } 25% { transform: translate(-3.5px,1.5px); } 50% { transform: translate(3.5px,-1.5px); } 75% { transform: translate(-2.5px,1px); } }
.stage-tap-shake { animation: stageShake 0.14s ease-out; }
@keyframes stageShake { 0%,100% { transform: translate(0,0); } 50% { transform: translate(0,2px); } }
`;

function renderHtml(assetsJson, appJs, isStandalone) {
  const safeAppJs = appJs.replace(/<\/script>/gi, '<\\/script>');
  const safeAssets = assetsJson.replace(/<\/script>/gi, '<\\/script>');
  return `<!doctype html>
<html lang="zh-CN" data-theme="pastel">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
  <title>Antigravity — 哈基米 · 像素星穹 v3.0</title>
  <style>${PURE_CSS}</style>
</head>
<body>
  <input id="global-batch-input" type="file" accept="image/*" multiple class="hidden" />

  <div id="drop-overlay">
    <div class="q-card drop-card">
      <div style="font-size:28px;margin-bottom:4px;">🎞️✨</div>
      <div style="font-size:14px;font-weight:900;">松手导入 2×2 序列帧贴图！</div>
      <div style="font-size:11px;font-weight:700;color:#6E599C;margin-top:4px;">自动切片 · 去底色 · 居中对齐 · 智能归类</div>
    </div>
  </div>

  <div id="drag-ghost"></div>

  <div id="wand-star">
    <svg width="28" height="28" viewBox="0 0 24 24">
      <path d="M12 1L14.8 9.2L23 12L14.8 14.8L12 23L9.2 14.8L1 12L9.2 9.2L12 1Z" fill="#FF4DA6" stroke="#FFC845" stroke-width="1.8"/>
    </svg>
  </div>

  <div id="zerog-pet">
    <div id="zerog-speech" class="mini-speech zerog-speech hidden"></div>
    <canvas id="zerog-canvas" width="288" height="288" class="pixel-canvas"></canvas>
    <button id="btn-zerog-dock" class="q-btn">↩ 回到工位</button>
  </div>

  <div class="viewport-shell">
    <main id="app-frame" class="app-frame">
      <header class="top-header">
        <div class="top-row">
          <div class="brand-group">
            <span class="q-pill brand-badge">✦ 哈基米 OS v3.0</span>
            <div class="q-pill affinity-pill">
              <span id="affinity-label" class="affinity-label">Lv.1 星穹铲屎官</span>
              <div class="affinity-track"><div id="affinity-bar" class="affinity-bar" style="width:35%;"></div></div>
            </div>
          </div>
          <div class="top-btns">
            <button id="btn-theme" class="q-btn icon-sq" title="切换星梦甜紫 / 暗夜星穹">🌸</button>
            <button id="btn-sfx" class="q-btn icon-sq" title="开关 8-bit 音效">🔇</button>
            <button id="btn-zerog" class="q-btn icon-sq icon-zerog" title="开启反重力悬浮桌宠">🪐</button>
            <button id="btn-open-manager" class="q-btn icon-sq icon-mgr" title="2×2 序列帧管理器">🖼️</button>
          </div>
        </div>

        <div class="q-card bars-card">
          <div>
            <div class="bar-head">
              <span>🔋 Token 能量</span>
              <span id="token-text" class="font-mono-code token-val">85%</span>
            </div>
            <div id="token-segments" class="token-track"></div>
          </div>
          <div>
            <div class="bar-head">
              <span>🌡️ 算力温度</span>
              <span id="temp-text" class="font-mono-code temp-val">22%</span>
            </div>
            <div class="temp-track"><div id="temp-fill" class="temp-fill" style="width:22%;"></div></div>
          </div>
        </div>
      </header>

      <section class="chat-sec">
        <div id="chat-feed" class="chat-feed cute-scroll"></div>
      </section>

      <section id="perch-dock" class="perch-dock">
        <div class="q-card perch-card">
          <div id="hajimi-perch" class="hajimi-perch" title="点击或左右滑动摸头贴贴！">
            <span class="corner-star-tl">✦</span>
            <span class="corner-star-br">✦</span>
            <div id="combo-badge" class="combo-badge hidden">×2 贴贴!</div>
            <div id="hajimi-speech" class="mini-speech perch-speech hidden"></div>
            <canvas id="hajimi-canvas" width="256" height="256" class="sprite-main pixel-canvas"></canvas>
            <div id="zerog-empty" class="zerog-empty hidden">
              <span style="font-size:24px;">🪐</span>
              <span>太空漫游中</span>
            </div>
            <button id="btn-stage-batch" class="q-pill stage-cta">🎞️ 4套序列帧</button>
          </div>

          <div class="perch-right">
            <div class="state-row no-scrollbar">
              <button data-state="idle" class="state-pill q-pill active">待机</button>
              <button data-state="typing" class="state-pill q-pill">敲代码</button>
              <button data-state="overload" class="state-pill q-pill">过载</button>
              <button data-state="tokenOut" class="state-pill q-pill">断粮</button>
              <span id="fps-badge" class="font-mono-code fps-badge">4 FPS</span>
            </div>

            <div class="toy-grid">
              <button id="toy-pet" class="q-btn toy-btn bg-pet">
                <span class="toy-emoji">✋</span>
                <span class="toy-lbl">摸头</span>
              </button>
              <button data-toy="fish" data-emoji="🐟" class="toy-draggable q-btn toy-btn bg-fish">
                <span class="toy-emoji">🐟</span>
                <span class="toy-lbl">鲷鱼烧</span>
              </button>
              <button data-toy="coin" data-emoji="🪙" class="toy-draggable q-btn toy-btn bg-coin">
                <span class="toy-emoji">🪙</span>
                <span class="toy-lbl">星币</span>
              </button>
              <button data-toy="overclock" data-emoji="⚡" class="toy-draggable q-btn toy-btn bg-over">
                <span class="toy-emoji">⚡</span>
                <span class="toy-lbl">超频咖啡</span>
              </button>
              <button data-toy="cool" data-emoji="❄️" class="toy-draggable q-btn toy-btn bg-cool">
                <span class="toy-emoji">❄️</span>
                <span class="toy-lbl">散热扇</span>
              </button>
              <button id="toy-wand" class="q-btn toy-btn bg-wand">
                <span class="toy-emoji">✨</span>
                <span class="toy-lbl">逗猫棒</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <div class="chips-row no-scrollbar">
        <button id="btn-send-mode" class="q-pill chip-mode" type="button">🔗 发往主对话</button>
        <button class="quick-chip q-pill" data-prompt="帮我写个炫酷按钮 ✨">帮我写个炫酷按钮 ✨</button>
        <button class="quick-chip q-pill chip-pink" data-prompt="连发三倍并发需求 🔥">连发三倍并发需求 🔥</button>
        <button class="quick-chip q-pill chip-gold" data-prompt="今天也要夸夸哈基米 💖">今天也要夸夸哈基米 💖</button>
        <button class="quick-chip q-pill chip-cyan" data-prompt="一键掏空 Token 💸">一键掏空 Token 💸</button>
      </div>

      <footer class="composer-bar">
        <input id="chat-input" type="text" class="chat-input" placeholder="打字越快，上面哈基米敲电脑越快~" />
        <button id="btn-send" class="q-btn send-btn" type="button">发送 ✦</button>
      </footer>
    </main>
  </div>

  <div id="sprite-modal" class="sprite-modal hidden">
    <div class="modal-card cute-scroll">
      <div class="modal-head">
        <h2 class="modal-title">🎞️ 2×2 像素序列帧管理器</h2>
        <button id="btn-close-modal" class="q-btn modal-close">✕</button>
      </div>
      <button id="btn-modal-batch" class="q-btn modal-batch">📥 一键选4张序列帧（自动切片 + 去底色 + 居中对齐）</button>
      <div class="q-card speed-card">
        <span class="speed-lbl">⚡ 动画速度</span>
        <input id="speed-slider" type="range" min="0.5" max="2.0" step="0.1" value="1.0" class="speed-slider" />
        <span id="speed-readout" class="font-mono-code speed-val">1.0x</span>
      </div>
      <p class="modal-note">已预装 4 套高清去底序列帧。也可随时拖入新图片或 Ctrl+V 粘贴替换（自动兼容透明/白底/黑底并居中对齐）。</p>
      <div id="modal-slots-container" class="slots-list"></div>
      <div class="modal-foot">
        <button id="btn-reset-sprites" class="q-btn foot-btn">↺ 恢复预装4套序列帧</button>
        <button id="btn-done-modal" class="q-btn foot-btn foot-done">完成并返回 ✦</button>
      </div>
    </div>
  </div>

  <div id="toast-box"></div>

  <script>window.__HAJIMI_STANDALONE__ = ${isStandalone ? 'true' : 'false'};window.__HAJIMI_ASSETS__ = ${safeAssets};</script>
  <script>${safeAppJs}</script>
</body>
</html>
`;
}

async function main() {
  const assets = {
    idle: pngToDataUrl('idle_sheet.png'),
    typing: pngToDataUrl('typing_sheet.png'),
    overload: pngToDataUrl('overload_sheet.png'),
    tokenOut: pngToDataUrl('token_out_sheet.png'),
  };
  const assetsJson = JSON.stringify(assets);

  console.log('Encoded Base64 assets:');
  for (const [k, v] of Object.entries(assets)) {
    console.log(`  ${k}: ${v.length.toLocaleString()} chars`);
  }

  const result = await esbuild.build({
    entryPoints: [path.join(SRC_DIR, 'pet-app.mjs')],
    bundle: true,
    format: 'iife',
    minify: true,
    write: false,
    target: ['es2020'],
    logLevel: 'warning',
    nodePaths: [path.join(WORK_DIR, 'scripts', 'node_modules')],
  });
  const appJs = result.outputFiles[0].text;

  // 1. MCP App self-contained HTML
  const petHtmlPath = path.join(PLUGIN_SERVER_DIR, 'pet.html');
  fs.writeFileSync(petHtmlPath, renderHtml(assetsJson, appJs, false), 'utf8');
  console.log(`Wrote ${petHtmlPath} (${fs.statSync(petHtmlPath).size.toLocaleString()} bytes)`);

  // 2. Standalone zero-CDN offline preview HTML (exact same v3.0 UI)
  const previewPath = path.join(DIST_DIR, 'preview.html');
  fs.writeFileSync(previewPath, renderHtml(assetsJson, appJs, true), 'utf8');
  console.log(`Wrote ${previewPath} (${fs.statSync(previewPath).size.toLocaleString()} bytes)`);

  // 3. Keep bundled floating widget artifact up to date
  const rawWidget = fs.readFileSync(path.join(SRC_DIR, 'hajimi-widget.js'), 'utf8');
  const assetBlockRegex = /assets:\s*\{[\s\S]*?\}/;
  if (assetBlockRegex.test(rawWidget)) {
    const bundledWidget = rawWidget
      .replace(assetBlockRegex, `assets: ${JSON.stringify(assets, null, 6)}`)
      .replace('anchorSelector: null,', "anchorSelector: '.ag-composer',");
    const bundledWidgetPath = path.join(DIST_DIR, 'hajimi-widget.bundled.js');
    fs.writeFileSync(bundledWidgetPath, bundledWidget, 'utf8');
    console.log(`Wrote ${bundledWidgetPath} (${fs.statSync(bundledWidgetPath).size.toLocaleString()} bytes)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
