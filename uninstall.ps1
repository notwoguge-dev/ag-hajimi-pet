<#
.SYNOPSIS
    一键无痕卸载「哈基米 · Antigravity 星穹三合一套装」（主题插件 + 聊天表情包规则 + 悬浮桌宠守护）。
.PARAMETER KeepMeme
    可选：保留聊天表情包规则与贴纸，仅卸载主题插件与桌宠守护。
#>
param(
    [switch]$KeepMeme
)

$ErrorActionPreference = 'Stop'
$RepoRoot = $PSScriptRoot
$PetAppDir = Join-Path $RepoRoot 'pet-app'
$StateDir = if ($env:HAJIMI_STATE_DIR) { $env:HAJIMI_STATE_DIR } else { Join-Path $RepoRoot 'state' }
$PetAppPattern = [regex]::Escape($PetAppDir) -replace '\\\\', '[\\/]'
$pluginDir = Join-Path $env:USERPROFILE '.gemini\config\plugins\hajimi-starry-theme'

Write-Host '=== 哈基米 · Antigravity 星穹三合一套装 一键卸载 ===' -ForegroundColor Magenta

# 1. 移除开机自启绑定并停止后台监听进程
try {
    $runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
    $runName = 'HajimiAntigravityBinder'
    $prop = Get-ItemProperty -Path $runKey -Name $runName -ErrorAction SilentlyContinue
    if ($null -ne $prop) {
        Remove-ItemProperty -Path $runKey -Name $runName -ErrorAction SilentlyContinue
        Write-Host "[OK] 已移除 Antigravity 绑定自启项: $runName" -ForegroundColor Green
    }
    $binderProcs = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine -match 'antigravity-pet-binder\.ps1' }
    foreach ($b in $binderProcs) {
        Stop-Process -Id $b.ProcessId -Force -ErrorAction SilentlyContinue
        Write-Host "[OK] 已停止 Antigravity 绑定监听进程 PID=$($b.ProcessId)" -ForegroundColor Green
    }
    $controlPath = Join-Path $StateDir 'binder_control.json'
    if (Test-Path -LiteralPath $controlPath) {
        Remove-Item -LiteralPath $controlPath -Force -ErrorAction SilentlyContinue
    }
} catch {}

# 2. 仅关闭命令行指向当前仓库 pet-app 的独立桌宠进程，绝不影响 Antigravity 宿主
try {
    $petProcs = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine -match $PetAppPattern }
    foreach ($p in $petProcs) {
        Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
        Write-Host "[OK] 已关闭独立桌宠进程 PID=$($p.ProcessId)" -ForegroundColor Green
    }
} catch {}

# 3. 通过统一安装器卸载主题插件（及可选的表情包规则与贴纸）
$installer = Join-Path $RepoRoot 'install.mjs'
if ((Get-Command node -ErrorAction SilentlyContinue) -and (Test-Path -LiteralPath $installer)) {
    $argsList = @($installer, '--uninstall')
    if ($KeepMeme) { $argsList += @('--only', 'theme') }
    & node @argsList
} else {
    if (Test-Path -LiteralPath $pluginDir) {
        Remove-Item -LiteralPath $pluginDir -Recurse -Force
        Write-Host "[OK] 已移除插件目录: $pluginDir" -ForegroundColor Green
    } else {
        Write-Host "[INFO] 插件目录不存在（可能已卸载）: $pluginDir" -ForegroundColor Yellow
    }
}

Write-Host ''
Write-Host '说明：本套装全程零侵入，未修改任何 Antigravity 宿主二进制或 app.asar 文件。' -ForegroundColor Cyan
Write-Host '提示：若界面仍应用着该主题，请前往 Settings > Appearance > Preset 切回 Default。' -ForegroundColor Cyan
