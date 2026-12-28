# ✦ 哈基米 · Antigravity 星穹三合一套装 (`ag-hajimi-pet` v4.0)

为 **Antigravity Desktop**（兼顾 **Codex** 联动）打造的**零侵入三合一哈基米主题生态项目**：一套仓库、一条命令，同时装好 **60 FPS 动态星穹日夜主题插件** + **Electron 14 态双形态悬浮桌宠** + **48 张聊天自动挑图表情包系统**。

> 全程零侵入：不修改任何 Antigravity 客户端二进制或 `app.asar` 文件；所有路径均为动态解析，**克隆到任意目录即可一键安装与卸载**。

![星穹幻梦 · 晨曦 / 星夜双态动态主题预览](docs/theme_day_night_preview.png)

---

## 📦 三大核心模块一览

| 模块 | 目录 | 安装位置 / 运行方式 | 核心能力 |
| :--- | :--- | :--- | :--- |
| **① 星穹动态主题插件** | `plugin/` | `~/.gemini/config/plugins/hajimi-starry-theme/` | 浅/深双态 60 FPS 原生 SMIL 动态 SVG 壁纸（氛围版 & 护眼版 4 预设，支持随系统自动日夜切换）+ Antigravity Hooks 实时状态推送 |
| **② 像素悬浮桌宠** | `pet-app/` + `assets/` | 独立 Electron 悬浮窗口（Windows 10/11） | 14 态像素动作 × Antigravity/Codex 双形态自动换装、迷你透明穿透缩放、拖拽文件直接投喂给 AI、全桌面反重力漫游、8-bit 音效、Monitor 额度联动与生命周期守护 |
| **③ 哈基米聊天表情系统** | `meme/` | `~/.gemini/hajimi-meme/` + `~/.gemini/config/AGENTS.md` | 内置 48 张无字透明哈基米贴纸（MIT，来源 [Oberitx/hajimi-meme](https://github.com/Oberitx/hajimi-meme)），轻松聊天时自动在回复末尾配一张贴合语境的小表情，正式/纯代码场景自动跳过 |

---

## 🚀 三步极速开始

### 环境要求
- **操作系统**：Windows 10 / 11（主题插件与表情包系统亦兼容 macOS / Linux）
- **运行时**：Node.js >= 18（含 `npm`）

### 1. 克隆仓库到任意目录

```bash
git clone https://github.com/notwoguge-dev/ag-hajimi-pet.git
cd ag-hajimi-pet
```

### 2. 一键安装三件套（自动备份原配置，零覆盖风险）

```bash
# （可选）先预览将要写入的位置，不改动磁盘
node install.mjs --dry-run

# 一键安装主题插件 + 48 张表情包规则 + 桌宠依赖
node install.mjs

# 校验所有模块完整性
node install.mjs --check
```

Windows 用户也可以直接双击根目录的 **`install.bat`**。

> **按需单独安装某个模块**：
> ```bash
> node install.mjs --only theme       # 仅装星穹动态主题插件
> node install.mjs --only meme        # 仅装 48 张聊天表情包与规则
> node install.mjs --only theme,meme  # 只装主题 + 表情包（不装 Electron 桌宠）
> ```

### 3. 启用主题 & 启动桌宠
1. **应用主题**：打开 Antigravity → **Settings > Appearance > Preset**，选择 **`哈基米 · 像素星穹`**（氛围版）或 **`哈基米 · 星穹护眼`**（极简阅读版）；推荐将模式设为 **System**，即可随系统自动在「晨曦浅色 / 星夜深色」间切换。
2. **体验表情包**：**新开一个对话**，发一句轻松问候（如「你好呀」「终于把 bug 修好了！」），AI 就会按语境在末尾自动附上一张哈基米贴纸。
3. **启动悬浮桌宠**：双击仓库根目录的 **`启动哈基米桌宠.bat`**（或 **`启动哈基米桌宠.vbs`** 无黑框启动），也可以在 `pet-app/` 目录执行 `npm start`。

---

## ✨ 模块特性详情

### 1. 星穹动态主题插件（`plugin/` · `hajimi-starry-theme` v4.0）
- **双模式 60 FPS 原生 SMIL 动态壁纸**：全部动画使用原生 SVG SMIL（`<animate>` / `<animateTransform>` / `<animateMotion>`），无 `<script>`、无外链、严控 `<= 512 KiB`，在 Antigravity 安全的 `<img src="data:image/svg+xml,...">` 模式下也能丝滑 60 FPS 运转。
- **两套配对日夜预设**：
  - **`哈基米 · 像素星穹`**（`hajimi-dark.json` + `hajimi-light.json`）：粉紫青金晨曦银河 / 二次元精绘星海 × 旋转金环星盘 × 流星雨 × 挥手哈基米。
  - **`哈基米 · 星穹护眼`**（`hajimi-eyecare-dark.json` + `hajimi-eyecare-light.json`）：保留外缘柔光星云与星盘，中央阅读走廊纯净高对比（深色正文对比度 `> 14.9:1`）。
- **Hooks 实时联动**：内置 `hooks.json` + `hooks/update_state.mjs`，在 `SessionStart`、`PreInvocation`、`PostToolUse`、`Stop` 事件发生时自动通过 `state_target.json` 将状态原子写入桌宠的 `state/live_state.json`。

---

### 2. 哈基米 · 星穹像素悬浮桌宠（`pet-app/` · v3.4+）

![Antigravity 形态核心序列帧预览](assets/qa_sprites_check.png)

<details>
<summary>🖼️ 查看更多动作预览（8 态扩展动作 & Codex 形态）</summary>

![Antigravity 8 态扩展动作](assets/qa_new8_sprites.png)

![Codex 形态动作与换装序列帧](assets/forms/codex/qa_sprites.png)

</details>

- **14 态像素动作 × 双形态自动换装**：
  - Antigravity 形态含 `idle` / `typing` / `overload` / `tokenOut` / `thinking` / `tool` / `approval` / `done` / `petting` / `eating` / `fileEating` / `slacking` / `sleepy` / `transform` 共 14 套 2×2 序列帧；Codex 形态含专属工作帧与跃迁换装动画。
  - 支持 `🔄 自动联动` / `✦ 锁定 Antigravity` / `⚡ 锁定 Codex` 三种源仲裁模式（`pet-app/source-arbiter.js`）。
- **迷你悬浮模式（透明穿透 × 缩放同步热区）**：
  - 滚轮在 `0.75x – 1.40x` 无级缩放，外围透明区域自动开启系统级鼠标穿透；支持分部位摸头、来回蹭头贴贴、拖拽倾斜与快速摇晃头晕彩蛋、悬停快捷球。
- **拖拽文件直接投喂给 AI**：
  - 把代码、PDF、图片等拖到哈基米身上，触发「吃文件」动画并弹出目标智能体选择器（**Antigravity / Codex**），一键送入新会话输入框草稿区。
- **全桌面反重力漫游（Zero-G）**：
  - 失重漂浮、物理弹跳、手速抛掷，点「↩ 回到工位」丝滑归位。
- **实时额度联动（可选）**：
  - 自动探测本机 Antigravity Monitor（默认 `127.0.0.1:4599`，可通过环境变量 `ANTIGRAVITY_MONITOR_PORT` 指定），实时显示 5h / 周额度并在低额度时触发「钱包空空」提醒。
- **内置 2×2 序列帧管理器 & 系统日夜皮肤**：
  - 支持拖入自定义图片自动去底对齐、热重载多形态（`assets/forms/<form_id>/`）；皮肤默认跟随 Windows 浅/深色自动切换。

#### 桌宠交互速查

| 模式 | 操作 | 效果 |
| :--- | :--- | :--- |
| **迷你悬浮模式** | 左键轻点小宠 | 分部位摸头互动（过载降温 / 断粮投喂 / 摸鱼戳醒） |
| **迷你悬浮模式** | 鼠标在小宠身上左右轻蹭 | 连续贴贴摸头 |
| **迷你悬浮模式** | 左键拖拽 | 自由移动（机身倾斜，快速晃动触发头晕彩蛋） |
| **迷你悬浮模式** | 鼠标滚轮上下滚动 | `0.75x – 1.40x` 无级缩放，热区同步变化 |
| **迷你悬浮模式** | 鼠标悬停 0.3 秒 | 两侧滑出 4 枚快捷球（喂食 / 降温 / 换装 / 反重力） |
| **迷你悬浮模式** | 中键 / `Shift + 中键` | 一键换装变身 / 进入全屏反重力漫游 |
| **迷你悬浮模式** | 左键双击 / 右键点击 | 展开完整控制面板 / 打开快捷功能菜单 |
| **任意模式** | 拖入外部文件到小宠身上 | 播放吃文件动画并选择投喂给 Antigravity 或 Codex |

#### 启用 / 关闭 Antigravity 生命周期守护（随主程序自动启停）

```powershell
# 查看当前绑定与运行状态
powershell -ExecutionPolicy Bypass -File .\scripts\manage-antigravity-binding.ps1 -Action status

# 启用开机自启静默守护（随 Antigravity 自动拉起与退出）
powershell -ExecutionPolicy Bypass -File .\scripts\manage-antigravity-binding.ps1 -Action enable

# 关闭并移除自启守护
powershell -ExecutionPolicy Bypass -File .\scripts\manage-antigravity-binding.ps1 -Action disable
```

---

### 3. 哈基米聊天表情包系统（`meme/` · 48 张贴纸）

| 收到啦 | 敲代码中 | 老问题复现 | 这次真修好了 | 庆祝！ |
| :---: | :---: | :---: | :---: | :---: |
| ![roger](meme/stickers/roger.png) | ![working](meme/stickers/working.png) | ![bug](meme/stickers/bug.png) | ![fix](meme/stickers/fix.png) | ![party](meme/stickers/party.png) |

- 内置 **48 张 `148 × 148` 无字透明 PNG**（日常 / 进展 / 思考 / 吐槽 / 低落 / 互动 6 大类），由 `install.mjs` 复制至 `~/.gemini/hajimi-meme/` 并在 `~/.gemini/config/AGENTS.md` 写入带 `<!-- hajimi-meme:start --> ... <!-- hajimi-meme:end -->` 标记的规则区。
- **自动备份、不覆盖原规则**：写入前自动生成 `AGENTS.md.bak.<时间戳>` 备份，完整保留用户其他规则。
- 如需 `320 × 320` 高清图、离线选图页或 `agy-meme` 插件专用 WebP 包，可前往上游仓库 [Oberitx/hajimi-meme](https://github.com/Oberitx/hajimi-meme) 获取。

---

## 📁 项目目录结构

```text
ag-hajimi-pet/
├── install.mjs                      # 统一零依赖安装 / 校验 / 卸载器（Node.js 18+）
├── install.bat                      # Windows 双击一键安装入口
├── uninstall.bat / uninstall.ps1    # 一键卸载（清理插件、表情标记区与桌宠守护）
├── 启动哈基米桌宠.bat / .vbs         # 相对路径启动器（任意目录双击可用）
├── plugin/                          # ① Antigravity 官方星穹主题插件源码
│   ├── plugin.json                  # 插件清单（v4.0.0）
│   ├── hooks.json                   # 会话生命周期 Hooks 声明
│   ├── hooks/update_state.mjs       # 状态镜像脚本（通过 state_target.json 桥接桌宠）
│   ├── themes/                      # 4 套浅/深色（氛围 & 护眼）JSON 主题配置
│   └── assets/                      # 60 FPS SMIL 动态 SVG 壁纸与插件图标
├── meme/                            # ② 内置 48 张哈基米聊天贴纸（MIT，来源 Oberitx/hajimi-meme）
│   ├── LICENSE                      # 原上游 MIT 许可证
│   ├── README.md                    # 上游来源与署名说明
│   └── stickers/                    # 48 张 148×148 透明 PNG
├── pet-app/                         # ③ Electron 悬浮像素桌宠主应用
│   ├── main.cjs                     # 主进程：窗口、透明穿透、缩放、托盘、额度监控与 IPC
│   ├── preload.cjs                  # ContextBridge 桥接
│   ├── index.html / renderer.js     # 完整卡片 / 迷你悬浮 / Zero-G / 序列帧管理器 / 8-bit 音效
│   ├── source-arbiter.js            # Antigravity / Codex 双源冲突仲裁器
│   ├── quota-state.js               # Antigravity Monitor 额度状态与提醒逻辑
│   └── file-feed.cjs / file-feed-ui.js / feed-codex.ps1
├── assets/                          # 桌宠 14 态序列帧（sprites_512/）与多形态包（forms/codex/）
├── scripts/                         # 生命周期守护、Codex Hook 与素材构建脚本
├── docs/                            # 主题日夜对比预览图
├── LICENSE                          # 本项目 MIT 许可
└── THIRD_PARTY_LICENSES.md          # 第三方开源许可与完整致谢
```

---

## 🧹 一键卸载

如需完整移除主题插件、表情包规则标记区与桌宠守护（**不破坏你原有的其他规则**）：

```bash
# 卸载主题插件与表情包规则标记区
node install.mjs --uninstall

# Windows 同步停止桌宠进程并清理开机自启守护（可双击 uninstall.bat）
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```

> 卸载主题后，请在 Antigravity 的 **Settings > Appearance > Preset** 中切回 `Default`。

---

## 🙏 鸣谢与开源许可

- 本项目主体代码与星穹主题插件采用 **[MIT License](LICENSE)** 开源。
- 聊天表情包贴纸素材与规则设计源自 **[Oberitx/hajimi-meme](https://github.com/Oberitx/hajimi-meme)**（MIT License），完整许可文本与致谢链见 **[THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)**：
  - 感谢 [Oberitx/hajimi-meme](https://github.com/Oberitx/hajimi-meme) 的 48 态哈基米无字透明贴纸与 AI 规则设计
  - 感谢 [nops1ed/codex-meme](https://github.com/nops1ed/codex-meme) 的小白龙贴纸灵感与场景命名
  - 感谢 [jiangnanquan/agy-meme](https://github.com/jiangnanquan/agy-meme) 的 Antigravity 猫娘表情包格式与社区先驱
  - 向画师 **ZipZipPipe** 的 Gemini 猫娘设定致敬
