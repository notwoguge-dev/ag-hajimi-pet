#!/usr/bin/env node
// Unified zero-dependency installer for the Antigravity Hajimi Suite (Node.js 18+).
// Installs/checks/uninstalls:
//   1. theme — Antigravity official UI theme plugin (hajimi-starry-theme + live Hooks)
//   2. meme  — 48 Hajimi chat stickers (MIT, upstream Oberitx/hajimi-meme) + AGENTS.md rule block
//   3. pet   — Electron floating desktop pet (state dir & optional npm install)
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_DIR_NAME = 'hajimi-starry-theme';
export const MARKER_START = '<!-- hajimi-meme:start -->';
export const MARKER_END = '<!-- hajimi-meme:end -->';

const REPO_ROOT = path.dirname(fileURLToPath(import.meta.url));

const STICKER_INDEX_LINES = [
  '- 日常｜接单 roger、敲代码 working、等卡 queue、喝咖啡 coffee、做笔记 note、早安 morning、晚安 night、下班 bye',
  '- 进展｜测试全过 passed、点赞 nice、指标上涨 gain、任务启动 launch、灵感 lightbulb、交付 ship、庆祝 party、已修复 fix',
  '- 思考｜查日志 inspect、迷惑 dizzy、核对口径 compare、思考 think、惊讶 shock、线索乱了 lost、抽样 sample、半信半疑 doubt',
  '- 吐槽｜老问题复现 bug、暂停 stop、又要重训 rerun、抓虫 squish、显存不足 oom、打叉 nope、猫猫喷火 fire、再冲一次 push',
  '- 低落｜我的锅 oops、累瘫 spent、实验跑飞 diverged、等到超时 timeout、掉分 down、断线 disconnect、零结果 empty、小失落 rain',
  '- 互动｜比心 love、探头 hide、许愿 wish、送花致谢 flowers、被夸害羞 blush、抱抱 hug、递饼干 snack、小尴尬 awkward',
];

function toForwardSlashes(p) {
  return path.resolve(p).replace(/\\/g, '/');
}

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function makeTimestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function backupFile(filePath, dryRun) {
  if (!existsSync(filePath)) return null;
  let backupPath = `${filePath}.bak.${makeTimestamp()}`;
  let idx = 1;
  while (existsSync(backupPath)) {
    backupPath = `${filePath}.bak.${makeTimestamp()}-${idx++}`;
  }
  if (!dryRun) {
    copyFileSync(filePath, backupPath);
  }
  return backupPath;
}

function listFilesRecursive(dir, baseDir = dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, baseDir));
    } else if (entry.isFile()) {
      results.push(path.relative(baseDir, full));
    }
  }
  return results.sort();
}

function listMemeStickers(repoRoot) {
  const dir = path.join(repoRoot, 'meme', 'stickers');
  const files = readdirSync(dir).filter((f) => /^[a-z]+\.png$/.test(f)).sort();
  if (files.length !== 48) {
    throw new Error(`Expected 48 PNG stickers in ${dir}, found ${files.length}`);
  }
  return files;
}

function buildMemeRuleBlock(stickersDir) {
  const normalizedDir = toForwardSlashes(stickersDir).replace(/\/+$/, '');
  return [
    MARKER_START,
    '## 哈基米聊天表情',
    '',
    '仅在与我直接聊天且支持本地 Markdown 图片时使用。轻松问候、玩笑、感谢、庆祝或遇到小挫折时，可以主动选一张贴合语境的表情。考虑否定、反问、假设和引用，别只看关键词。只有结果确实成立时才用成功或失败表情。',
    '',
    '每轮最多一张，优先在最终回复正文后另起一行，不连续重复同图。我明确指定表情或数量时按要求发，说停就停。没有合适的图、文件不可用或客户端无法显示时省略。',
    '',
    '严肃或敏感话题、真实事故、我明显不满时不发。正式报告、严格格式、只要代码或纯文字、终端、自动化、共享及对外内容中不发。不要把表情写进交付文件、代码、提交记录或给他人的消息。',
    '',
    '直接输出 Markdown 图片，不加代码围栏，不显示裸路径。方括号留空（不填 alt 说明文字，避免客户端在表情下方渲染小字图注），沿用下面的绝对目录和 .png 后缀，按语境替换文件名。若我移动了表情包，以确认后的新目录为准。',
    '',
    `![](<${normalizedDir}/working.png>)`,
    '',
    '文件名索引（省略 .png）',
    '',
    ...STICKER_INDEX_LINES,
    MARKER_END,
  ].join('\n');
}

function upsertMarkerBlock(existing, block) {
  if (!existing || !existing.trim()) {
    return `${block}\n`;
  }
  const startIdx = existing.indexOf(MARKER_START);
  const endIdx = existing.indexOf(MARKER_END);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    return `${existing.slice(0, startIdx)}${block}${existing.slice(endIdx + MARKER_END.length)}`;
  }
  const trimmedEnd = existing.replace(/\s+$/, '');
  return `${trimmedEnd}\n\n${block}\n`;
}

function stripMarkerBlock(content) {
  const startIdx = content.indexOf(MARKER_START);
  const endIdx = content.indexOf(MARKER_END);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return content;
  const before = content.slice(0, startIdx).replace(/[ \t]*\r?\n?$/, '');
  const after = content.slice(endIdx + MARKER_END.length).replace(/^\r?\n?[ \t]*/, '');
  if (!before && !after) return '';
  if (!before) return `${after}\n`;
  if (!after) return `${before}\n`;
  return `${before}\n\n${after.replace(/\r?\n$/, '')}\n`;
}

function parseArgs(argv) {
  const opts = {
    only: new Set(['theme', 'meme', 'pet']),
    dryRun: false,
    check: false,
    uninstall: false,
    skipNpm: false,
    help: false,
    home: os.homedir(),
    stateDir: '',
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      return argv[++i];
    };
    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '--only': {
        const items = next()
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
        const valid = new Set(['theme', 'meme', 'pet']);
        for (const item of items) {
          if (!valid.has(item)) {
            throw new Error(`Invalid module "${item}" in --only (expected theme, meme, pet)`);
          }
        }
        opts.only = new Set(items);
        break;
      }
      case '--dry-run':
        opts.dryRun = true;
        break;
      case '--check':
        opts.check = true;
        break;
      case '--uninstall':
        opts.uninstall = true;
        break;
      case '--skip-npm':
        opts.skipNpm = true;
        break;
      case '--home':
        opts.home = path.resolve(next());
        break;
      case '--state-dir':
        opts.stateDir = path.resolve(next());
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (opts.check && (opts.dryRun || opts.uninstall)) {
    throw new Error('Cannot combine --check with --dry-run or --uninstall');
  }
  return opts;
}

function resolvePaths(opts, repoRoot) {
  const geminiDir = path.join(opts.home, '.gemini');
  return {
    pluginSrc: path.join(repoRoot, 'plugin'),
    pluginDest: path.join(geminiDir, 'config', 'plugins', PLUGIN_DIR_NAME),
    memeSrcDir: path.join(repoRoot, 'meme', 'stickers'),
    memeDestDir: path.join(geminiDir, 'hajimi-meme'),
    rulesFile: path.join(geminiDir, 'config', 'AGENTS.md'),
    petAppDir: path.join(repoRoot, 'pet-app'),
    stateDir: opts.stateDir || path.join(repoRoot, 'state'),
  };
}

function installTheme(paths, opts, log) {
  const files = listFilesRecursive(paths.pluginSrc).filter((f) => f !== 'state_target.json');
  const targetPointer = path.join(paths.pluginDest, 'state_target.json');
  const prefix = opts.dryRun ? '[dry-run] ' : '';

  log(`${prefix}[theme] 安装 Antigravity 主题插件 -> ${paths.pluginDest} (${files.length} 个文件)`);
  log(`${prefix}[theme] 写入桌宠状态桥接配置 -> ${targetPointer} (stateDir=${paths.stateDir})`);

  if (opts.dryRun) return { ok: true };

  mkdirSync(paths.pluginDest, { recursive: true });
  for (const rel of files) {
    const dest = path.join(paths.pluginDest, rel);
    mkdirSync(path.dirname(dest), { recursive: true });
    copyFileSync(path.join(paths.pluginSrc, rel), dest);
  }
  writeFileSync(
    targetPointer,
    JSON.stringify({ stateDir: paths.stateDir, updatedAt: new Date().toISOString() }, null, 2) + '\n',
    'utf8'
  );
  log('[theme] 插件安装完成。');
  return { ok: true };
}

function checkTheme(paths, log) {
  const errors = [];
  const files = listFilesRecursive(paths.pluginSrc).filter((f) => f !== 'state_target.json');
  if (!existsSync(paths.pluginDest)) {
    errors.push(`缺少主题插件目录: ${paths.pluginDest}`);
  } else {
    for (const rel of files) {
      const dest = path.join(paths.pluginDest, rel);
      if (!existsSync(dest)) {
        errors.push(`缺少主题插件文件: ${dest}`);
      } else if (sha256File(dest) !== sha256File(path.join(paths.pluginSrc, rel))) {
        errors.push(`主题插件文件与仓库不一致: ${dest}`);
      }
    }
    const pointerPath = path.join(paths.pluginDest, 'state_target.json');
    if (!existsSync(pointerPath)) {
      errors.push(`缺少桌宠状态桥接文件: ${pointerPath}`);
    }
  }
  if (errors.length) {
    errors.forEach((e) => log(`[theme] CHECK FAIL: ${e}`));
    return { ok: false, errors };
  }
  log(`[theme] CHECK PASS: ${files.length} 个插件文件与状态桥接配置全部通过。`);
  return { ok: true, errors: [] };
}

function uninstallTheme(paths, opts, log) {
  const prefix = opts.dryRun ? '[dry-run] ' : '';
  if (!existsSync(paths.pluginDest)) {
    log(`${prefix}[theme] 未检测到已安装的插件目录: ${paths.pluginDest}`);
    return { ok: true };
  }
  log(`${prefix}[theme] 移除插件目录: ${paths.pluginDest}`);
  if (!opts.dryRun) {
    rmSync(paths.pluginDest, { recursive: true, force: true });
  }
  return { ok: true };
}

function installMeme(paths, opts, repoRoot, log) {
  const stickers = listMemeStickers(repoRoot);
  const block = buildMemeRuleBlock(paths.memeDestDir);
  const existing = existsSync(paths.rulesFile) ? readFileSync(paths.rulesFile, 'utf8') : '';
  const nextContent = upsertMarkerBlock(existing, block);
  const prefix = opts.dryRun ? '[dry-run] ' : '';

  log(`${prefix}[meme] 复制 ${stickers.length} 张哈基米贴纸 -> ${paths.memeDestDir}`);
  log(`${prefix}[meme] 更新全局规则标记区 -> ${paths.rulesFile}`);

  if (opts.dryRun) return { ok: true };

  mkdirSync(paths.memeDestDir, { recursive: true });
  for (const file of stickers) {
    copyFileSync(path.join(paths.memeSrcDir, file), path.join(paths.memeDestDir, file));
  }
  mkdirSync(path.dirname(paths.rulesFile), { recursive: true });
  const backupPath = backupFile(paths.rulesFile, false);
  writeFileSync(paths.rulesFile, nextContent, 'utf8');
  if (backupPath) log(`[meme] 已备份原规则文件: ${backupPath}`);
  log('[meme] 表情包系统安装完成（完整保留其他规则）。');
  return { ok: true };
}

function checkMeme(paths, repoRoot, log) {
  const errors = [];
  const stickers = listMemeStickers(repoRoot);
  if (!existsSync(paths.memeDestDir)) {
    errors.push(`缺少贴纸目录: ${paths.memeDestDir}`);
  } else {
    for (const file of stickers) {
      const dest = path.join(paths.memeDestDir, file);
      if (!existsSync(dest)) {
        errors.push(`缺少贴纸: ${dest}`);
      } else if (sha256File(dest) !== sha256File(path.join(paths.memeSrcDir, file))) {
        errors.push(`贴纸内容不一致: ${dest}`);
      }
    }
  }
  if (!existsSync(paths.rulesFile)) {
    errors.push(`缺少全局规则文件: ${paths.rulesFile}`);
  } else {
    const content = readFileSync(paths.rulesFile, 'utf8');
    const s = content.indexOf(MARKER_START);
    const e = content.indexOf(MARKER_END);
    if (s === -1 || e === -1 || e <= s) {
      errors.push(`规则文件缺少完整标记区: ${paths.rulesFile}`);
    } else {
      const expected = `${toForwardSlashes(paths.memeDestDir).replace(/\/+$/, '')}/working.png`;
      if (!content.slice(s, e).includes(expected)) {
        errors.push(`规则标记区中的贴纸路径不匹配，期望包含: ${expected}`);
      }
    }
  }
  if (errors.length) {
    errors.forEach((e) => log(`[meme] CHECK FAIL: ${e}`));
    return { ok: false, errors };
  }
  log('[meme] CHECK PASS: 48 张哈基米贴纸与 AGENTS.md 规则标记区校验全部通过。');
  return { ok: true, errors: [] };
}

function uninstallMeme(paths, opts, repoRoot, log) {
  const stickers = listMemeStickers(repoRoot);
  const prefix = opts.dryRun ? '[dry-run] ' : '';
  let removed = 0;
  let kept = 0;

  if (existsSync(paths.memeDestDir)) {
    for (const file of stickers) {
      const dest = path.join(paths.memeDestDir, file);
      if (!existsSync(dest)) continue;
      if (sha256File(dest) === sha256File(path.join(paths.memeSrcDir, file))) {
        if (!opts.dryRun) rmSync(dest);
        removed++;
      } else {
        kept++;
      }
    }
    if (!opts.dryRun && existsSync(paths.memeDestDir) && readdirSync(paths.memeDestDir).length === 0) {
      rmSync(paths.memeDestDir, { recursive: true });
    }
  }

  let updated = false;
  if (existsSync(paths.rulesFile)) {
    const existing = readFileSync(paths.rulesFile, 'utf8');
    if (existing.includes(MARKER_START) && existing.includes(MARKER_END)) {
      updated = true;
      const cleaned = stripMarkerBlock(existing);
      if (!opts.dryRun) {
        const backupPath = backupFile(paths.rulesFile, false);
        writeFileSync(paths.rulesFile, cleaned, 'utf8');
        if (backupPath) log(`[meme] 已备份原规则文件: ${backupPath}`);
      }
    }
  }

  log(`${prefix}[meme] 移除未修改贴纸 ${removed} 张（保留自定义 ${kept} 张），${updated ? '已移除规则标记区' : '规则文件中未发现标记区'}`);
  return { ok: true };
}

function installPet(paths, opts, log) {
  const prefix = opts.dryRun ? '[dry-run] ' : '';
  const electronBin = path.join(
    paths.petAppDir,
    'node_modules',
    'electron',
    'dist',
    process.platform === 'win32' ? 'electron.exe' : 'electron'
  );

  log(`${prefix}[pet] 初始化共享状态目录 -> ${paths.stateDir}`);
  if (!opts.dryRun) {
    mkdirSync(paths.stateDir, { recursive: true });
  }

  if (existsSync(electronBin)) {
    log(`${prefix}[pet] Electron 依赖已就绪 (${electronBin})`);
    return { ok: true };
  }

  if (opts.skipNpm) {
    log(`${prefix}[pet] 已跳过 npm install（请稍后在 pet-app/ 目录手动执行 npm install）。`);
    return { ok: true };
  }

  log(`${prefix}[pet] 将在 ${paths.petAppDir} 执行 npm install 安装 Electron 运行时...`);
  if (opts.dryRun) return { ok: true };

  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const res = spawnSync(npmCmd, ['install'], { cwd: paths.petAppDir, stdio: 'inherit' });
  if (res.status !== 0) {
    throw new Error(`pet-app npm install exited with code ${res.status}`);
  }
  log('[pet] 桌宠依赖安装完成。');
  return { ok: true };
}

function checkPet(paths, repoRoot, log) {
  const errors = [];
  const required = [
    path.join(paths.petAppDir, 'main.cjs'),
    path.join(paths.petAppDir, 'renderer.js'),
    path.join(paths.petAppDir, 'index.html'),
    path.join(repoRoot, 'assets', 'sprites_512', 'idle_sheet.png'),
  ];
  for (const f of required) {
    if (!existsSync(f)) errors.push(`缺少桌宠核心文件: ${f}`);
  }
  const electronBin = path.join(
    paths.petAppDir,
    'node_modules',
    'electron',
    'dist',
    process.platform === 'win32' ? 'electron.exe' : 'electron'
  );
  if (!existsSync(electronBin)) {
    log(`[pet] WARN: 尚未安装 Electron 依赖，请运行 "cd pet-app && npm install"`);
  }
  if (errors.length) {
    errors.forEach((e) => log(`[pet] CHECK FAIL: ${e}`));
    return { ok: false, errors };
  }
  log('[pet] CHECK PASS: 悬浮桌宠核心文件与序列帧就绪。');
  return { ok: true, errors: [] };
}

export function runCli(argv = process.argv.slice(2), { repoRoot = REPO_ROOT, log = console.log } = {}) {
  const opts = parseArgs(argv);
  if (opts.help) {
    log(
      [
        'Antigravity Hajimi Suite Installer (Node.js 18+, zero dependencies)',
        '',
        'Usage:',
        '  node install.mjs [--only theme,meme,pet] [--dry-run | --check | --uninstall] [--skip-npm]',
        '',
        'Modules:',
        '  theme     安装 Antigravity 星穹主题插件 + Hooks 状态联动 (~/.gemini/config/plugins/hajimi-starry-theme)',
        '  meme      安装 48 张哈基米聊天贴纸 + AGENTS.md 自动挑图规则（MIT，来源 Oberitx/hajimi-meme）',
        '  pet       准备 Electron 悬浮桌宠状态目录并按需执行 pet-app npm install',
        '',
        'Options:',
        '  --dry-run           仅预览操作，不写入任何文件',
        '  --check             校验已安装的主题插件、贴纸与桌宠完整性',
        '  --uninstall         卸载主题插件与表情包标记区（保留用户其余规则与备份）',
        '  --skip-npm          跳过 pet-app 的 npm install',
        '  --home <path>       指定用户主目录（用于测试或隔离安装）',
        '  --state-dir <path>  自定义桌宠共享状态目录（默认 <repo>/state）',
      ].join('\n')
    );
    return { ok: true };
  }

  const paths = resolvePaths(opts, repoRoot);
  let allOk = true;

  if (opts.check) {
    if (opts.only.has('theme')) allOk = checkTheme(paths, log).ok && allOk;
    if (opts.only.has('meme')) allOk = checkMeme(paths, repoRoot, log).ok && allOk;
    if (opts.only.has('pet')) allOk = checkPet(paths, repoRoot, log).ok && allOk;
    return { ok: allOk };
  }

  if (opts.uninstall) {
    if (opts.only.has('theme')) uninstallTheme(paths, opts, log);
    if (opts.only.has('meme')) uninstallMeme(paths, opts, repoRoot, log);
    if (opts.only.has('pet')) log('[pet] 如需停止并移除开机守护，请运行 uninstall.bat 或 uninstall.ps1。');
    return { ok: true };
  }

  if (opts.only.has('theme')) installTheme(paths, opts, log);
  if (opts.only.has('meme')) installMeme(paths, opts, repoRoot, log);
  if (opts.only.has('pet')) installPet(paths, opts, log);

  if (!opts.dryRun) {
    log('');
    log('=== 下一步 ===');
    if (opts.only.has('theme')) {
      log('1. 主题生效：在 Antigravity 中进入 Settings > Appearance > Preset，选择「哈基米 · 像素星穹」或「哈基米 · 星穹护眼」（推荐模式设为 System 随系统日夜切换）。');
    }
    if (opts.only.has('meme')) {
      log('2. 表情生效：新开一个 Antigravity 对话，发一句轻松问候即可自动配贴纸。');
    }
    if (opts.only.has('pet')) {
      log('3. 启动桌宠：双击根目录「启动哈基米桌宠.bat」（或 .vbs 无黑框启动）。');
    }
  }
  return { ok: true };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const res = runCli(process.argv.slice(2));
    if (!res.ok) process.exit(1);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
