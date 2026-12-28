# 哈基米 · 像素星穹 v4.0（星穹幻梦 · 晨曦 / 星夜双态动态版）

为 Antigravity 桌面端打造的**零侵入官方主题插件**（配套支持跟随 Windows 系统的独立悬浮桌宠、实时 Hooks 联动与哈基米聊天表情系统）：

## 主题亮点

1. **全新浅色首页「星穹幻梦 · 晨曦」(`assets/home-light.svg`)**
   - 与深色首页 `home-dark.svg` 完全对称构图：粉紫青金晨曦银河 × 柔光琉璃金月 × 4 枚棱镜晶簇 × 4 帧眨眼挥手哈基米
   - 60 FPS 原生 SMIL 动画：左侧金环星盘逆向旋转、轨道星珠巡航、极光呼吸、晶簇微浮闪光、20 颗曲线四角星与 5 颗柔光流星
2. **深色首页「星穹幻梦 · 星夜」(`assets/home-dark.svg`)**
   - 二次元精绘星海 × 琉璃金月 × 晶簇星盘 × 异色瞳哈基米，同款 60 FPS 原生 SMIL 动效
3. **浅/深双态对话背景同步配对**
   - `chat-dark.svg` / `chat-eyecare-dark.svg`：外缘星云 + 四角旋转金环星盘，中央阅读走廊纯净护眼（正文对比度 `> 14.9:1`）
   - `chat-light.svg` / `chat-eyecare-light.svg`：增强外缘粉紫青水彩星云与香槟金星盘，兼顾晨曦氛围与高可读性
   - `col-dark.svg` / `col-light.svg`：统一香槟金/紫晶/极光青微光边栏与曲线四角星 + 左下角挥手哈基米
4. **独立悬浮桌宠跟随 Windows 系统浅/深色 (`pet-app/`)**
   - 默认 `🌓 跟随系统`，实时监听 `nativeTheme.on('updated')` 自动切换深色星夜 / 浅色樱紫皮肤
   - 顶部按钮支持循环切换 `🌓 跟随系统 → 🌙 深色 → 🌸 浅色`，右键托盘菜单提供 **外观皮肤** 单选子菜单

## 内置两套配对预设（支持跟随系统）

1. **`哈基米 · 像素星穹`**（氛围版）：`hajimi-dark.json` + `hajimi-light.json`
2. **`哈基米 · 星穹护眼`**（极简阅读版）：`hajimi-eyecare-dark.json` + `hajimi-eyecare-light.json`

> 在 **Settings > Appearance** 将模式设为 **System（跟随系统）** 并选择对应 Preset，即可随 Windows 浅/深色自动切换日夜双版动态壁纸。

## 独立悬浮桌宠与安装管理

- **启动独立悬浮桌宠**：双击项目根目录的 `启动哈基米桌宠.bat`（或 `.vbs`）。
- **一键安装 / 校验 / 卸载**：在项目根目录运行 `node install.mjs`（支持 `--dry-run` / `--check` / `--uninstall`）。
