# ✦ 哈基米 · 星穹像素悬浮桌宠 (`ag-hajimi-pet` v3.4)

一款基于 **Electron** 打造的 Windows 桌面像素悬浮宠物，专为 **Antigravity** 与 **Codex** 双 AI 编程智能体联动设计。支持 14 套 2×2 像素序列帧动作、双形态自动换装变身、迷你悬浮透明穿透、拖拽文件直接投喂给 AI 智能体、全桌面反重力漫游以及 8-bit 合成音效。

![Antigravity 形态核心序列帧预览](assets/qa_sprites_check.png)

---

## ✨ 核心特性

### 1. 14 态像素动作 × 双形态自动换装
- **Antigravity 形态（14 套完整 2×2 序列帧）**：`idle`（待机）、`typing`（敲码）、`overload`（过载）、`tokenOut`（断粮）、`thinking`（思考）、`tool`（工具）、`approval`（求批）、`done`（完工）、`petting`（摸头）、`eating`（干饭）、`fileEating`（吃文件）、`slacking`（摸鱼）、`sleepy`（打盹）、`transform`（换装）。
- **Codex 形态（专属工作序列帧）**：`thinking` / `typing` / `tool` / `done` + `transform` 跃迁变身动画。
- **双源状态仲裁（`pet-app/source-arbiter.js`）**：支持三种模式一键切换——
  - `🔄 自动联动`：根据 Antigravity / Codex Hooks 实时状态自动切换动作与形态；双 Agent 同时工作时优先展示 Antigravity，避免冲突闪烁。
  - `✦ 锁定 Antigravity 形态` / `⚡ 锁定 Codex 形态`：手动固定显示指定形态。

<details>
<summary>🖼️ 查看更多动作预览（8 态扩展动作 & Codex 形态）</summary>

![Antigravity 8 态扩展动作](assets/qa_new8_sprites.png)

![Codex 形态动作与换装序列帧](assets/forms/codex/qa_sprites.png)

</details>

### 2. 迷你悬浮模式（透明穿透 × 缩放同步点击体积）
- **滚轮缩放 & 热区同步**：在迷你模式下滚动滚轮即可在 `0.75x – 1.40x` 间无级缩放（右键菜单提供四档快捷预设）。点击、悬停、滚轮、右键热区严格随小宠视觉大小等比同步，外围透明区域自动启用操作系统级鼠标穿透，不遮挡底层窗口操作。
- **丰富的桌面微交互**：
  - **分部位摸头**：轻点耳朵/呆毛、脸颊、肚皮、尾巴触发不同台词与粒子特效；左右来回蹭头也可连续贴贴。
  - **拖拽物理反馈**：拖动小宠时机身随移动速度倾斜，快速左右摇晃还会触发「头晕吐星星」彩蛋。
  - **悬停快捷球**：鼠标停留在小宠上稍等片刻，左右两侧滑出 4 枚快捷按钮（🐟 喂鲷鱼烧 / ❄️ 散热扇 / 🪄 一键换装 / 🪐 全屏反重力漫游）。
  - **快捷手势**：双击展开完整控制面板、中键一键换装（`Shift + 中键` 进入反重力漫游）、右键弹出功能菜单。

### 3. 拖拽文件直接投喂给 AI 智能体
- 直接从桌面或资源管理器把任意文件（代码、PDF、图片、文档、压缩包等）拖到哈基米身上：
  1. 触发「吃文件」像素动画与分类吐槽台词；
  2. 弹出目标智能体选择器（**✦ Antigravity** / **⚡ Codex**）；
  3. 自动新建会话并将文件引用填入输入框草稿区，等你确认发送。
- 即使在迷你透明穿透模式下，外部拖入文件移至小宠热区时也会自动恢复捕获，保证流畅接收。

### 4. 全桌面反重力漫游（Zero-G 模式）
- 窗口扩展至全工作区并开启透明穿透，哈基米在桌面上自由失重漂浮、旋转与边界碰撞弹跳；可用鼠标抓起并按手速抛掷，点击底部「↩ 回到工位」即可平滑归位。

### 5. 完整控制面板 & 2×2 像素序列帧管理器
- **状态仪与互动道具**：实时展示 Token 能量条、算力温度条、好感度等级、实时 FPS 与 8-bit WebAudio 合成音效；内置摸头、鲷鱼烧、星币、超频咖啡、散热扇、星光逗猫棒 6 种互动（支持点击抛物线投喂或直接拖拽投喂）。
- **内置序列帧管理器**：支持单槽替换或批量拖入图片（兼容透明 / 白底 / 黑底），自动执行 2×2 网格检测、外围去底色、等比底部居中对齐、槽位互换、动画速度调节（`0.5x – 2.0x`），并将自定义形态素材热写回磁盘实时重载。
- **日夜皮肤跟随系统**：默认跟随 Windows 深色/浅色主题自动切换「深色星夜 / 浅色樱紫」，也支持手动固定。

### 6. Antigravity 生命周期守护（可选）
- 配套静默后台守护脚本（`scripts/antigravity-pet-binder.ps1`），可在检测到 Antigravity 窗口打开时自动拉起桌宠，在 Antigravity 退出后自动优雅关闭（托盘菜单支持随时开关「随 Antigravity 自动退出」）。

---

## 🚀 快速开始

### 环境要求
- **操作系统**：Windows 10 / 11
- **运行时**：Node.js >= 18（已安装 `npm`）

### 安装与启动

```bash
git clone https://github.com/notwoguge-dev/ag-hajimi-pet.git
cd ag-hajimi-pet/pet-app
npm install
npm start
```

> **提示**：仓库内的快捷启动脚本（`启动哈基米桌宠.bat` / `启动哈基米桌宠.vbs`）、Hooks 脚本与守护脚本默认指向 `D:\Tools\ag-hajimi-theme`。
> - 推荐直接克隆到 `D:\Tools\ag-hajimi-theme`，即可开箱双击 `启动哈基米桌宠.bat`（或 `.vbs` 无黑框启动）。
> - 如果克隆到其他目录，可直接通过 `cd pet-app && npm start` 启动，并按需将 `pet-app/main.cjs` 与 `scripts/` 中的路径改为你的实际路径。

### 独立预览文件投喂（不触碰真实会话）

```bash
cd pet-app
npx electron . --feed-preview
```

---

## 🎮 交互操作速查

| 模式 | 操作 | 效果 |
| :--- | :--- | :--- |
| **迷你悬浮模式** | 左键轻点小宠 | 分部位摸头互动（过载时自动降温、断粮时自动投喂、打盹/摸鱼时戳醒） |
| **迷你悬浮模式** | 鼠标在小宠身上左右来回轻蹭 | 连续贴贴摸头 |
| **迷你悬浮模式** | 左键按住拖拽 | 自由移动位置（机身倾斜，快速晃动触发头晕彩蛋） |
| **迷你悬浮模式** | 鼠标滚轮上下滚动 | 在 `0.75x – 1.40x` 间缩放，点击体积同步变化 |
| **迷你悬浮模式** | 鼠标悬停 0.3 秒 | 两侧弹出快捷操作球（喂食 / 降温 / 换装 / 反重力） |
| **迷你悬浮模式** | 鼠标中键 / `Shift + 中键` | 一键换装变身 / 进入全屏反重力漫游 |
| **迷你悬浮模式** | 左键双击 | 展开完整控制面板 |
| **迷你悬浮模式** | 右键点击 | 打开快捷菜单（投喂、形态源、缩放预设、音效、置顶、隐藏） |
| **任意模式** | 拖入外部文件到小宠身上 | 播放吃文件动画并选择投喂给 Antigravity 或 Codex |
| **反重力模式** | 拖拽后松手 / 点击「回到工位」 | 按抛掷速度在全屏弹跳 / 返回原停靠位 |

---

## 🔗 Hooks 实时联动与生命周期守护

### 实时状态文件协议
桌宠通过轮询 `state/` 目录下的 JSON 文件与外部 Agent Hooks 实时同步（支持原子写入防竞态）：
- `state/live_state.json`：Antigravity 状态输入
- `state/codex_live_state.json`：Codex 状态输入（可通过 `scripts/codex-pet-hook.mjs` 从 Codex CLI/App Hooks 自动写入）

支持字段示例：
```json
{
  "source": "codex",
  "form": "codex",
  "mood": "typing",
  "tokenPct": 82,
  "tempPct": 48,
  "speech": "Codex 形态疾速改写代码中！💻⚡",
  "event": "PreToolUse",
  "updatedAt": 1798370302127,
  "autoRevertMs": 0,
  "revertMood": "idle"
}
```

### 启用 / 关闭 Antigravity 生命周期守护

```powershell
# 查看当前绑定与运行状态
powershell -ExecutionPolicy Bypass -File .\scripts\manage-antigravity-binding.ps1 -Action status

# 启用开机自启静默守护（随 Antigravity 自动启动与退出）
powershell -ExecutionPolicy Bypass -File .\scripts\manage-antigravity-binding.ps1 -Action enable

# 关闭并移除自启守护
powershell -ExecutionPolicy Bypass -File .\scripts\manage-antigravity-binding.ps1 -Action disable
```

---

## 🎨 自定义新形态

桌宠启动及运行期间会自动扫描并热重载 `assets/forms/<form_id>/` 目录。新增自定义形态只需：
1. 新建目录 `assets/forms/<你的形态ID>/sprites_512/` 并放入 2×2 序列帧 PNG；
2. 在 `assets/forms/<你的形态ID>/form.json` 中声明元数据（可参考 `assets/forms/codex/form.json`）；
3. 在桌宠内置的「🖼️ 2×2 序列帧管理器」中点击 **↻ 刷新素材** 或直接拖入图片保存即可生效。

---

## 📁 目录结构

```text
ag-hajimi-pet/
├── pet-app/                         # Electron 桌宠主应用
│   ├── main.cjs                     # 主进程：窗口管理、透明穿透、缩放、托盘与 IPC
│   ├── preload.cjs                  # ContextBridge 安全桥接 API
│   ├── index.html                   # 完整卡片 / 迷你悬浮 / Zero-G / 序列帧管理器 UI
│   ├── renderer.js                  # 动画循环、2×2 切片对齐、交互物理、热区同步与 8-bit 音效
│   ├── source-arbiter.js            # Antigravity / Codex 双源冲突仲裁器
│   ├── file-feed.cjs                # 文件投喂主进程桥接（Antigravity & Codex）
│   ├── file-feed-ui.js              # 文件拖拽高亮与智能体选择弹窗
│   └── feed-codex.ps1               # Windows UI Automation 投喂 Codex 辅助脚本
├── assets/                          # 像素序列帧素材与多形态包
│   ├── sprites_512/                 # Antigravity 形态 14 套高清去底序列帧
│   └── forms/codex/                 # Codex 形态配置（form.json）与序列帧
├── scripts/                         # 守护进程、Codex Hook 与素材预处理脚本
│   ├── antigravity-pet-binder.ps1   # Antigravity 窗口生命周期静默守护
│   ├── manage-antigravity-binding.ps1
│   ├── codex-pet-hook.mjs           # Codex Hooks 状态桥接脚本
│   └── prepare_*_assets.py          # 序列帧切片 / 去底预处理脚本
├── 启动哈基米桌宠.bat / .vbs         # Windows 一键启动入口
└── uninstall.bat / uninstall.ps1    # 卸载与自启清理脚本
```

---

## 🧹 卸载与清理

如需停止守护进程并清理开机自启项，可直接双击 `uninstall.bat` 或运行：

```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```
