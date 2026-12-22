<#
.SYNOPSIS
    一键无痕卸载「哈基米 · Q版像素星穹 v3.0」Antigravity 官方插件及独立悬浮桌宠。
.PARAMETER CleanWorkspace
    可选：同时删除 D:\Tools\ag-hajimi-theme\dist\ 与 pet-app\（保留 src/assets/raw 备份）。
#>
param(
    [switch]$CleanWorkspace
)

$ErrorActionPreference = 'Stop'
$pluginDir = Join-Path $env:USERPROFILE '.gemini\config\plugins\hajimi-starry-theme'
$distDir = 'D:\Tools\ag-hajimi-theme\dist'
$petAppDir = 'D:\Tools\ag-hajimi-theme\pet-app'

Write-Host '=== 哈基米 · Q版像素星穹 v3.0 一键卸载 ===' -ForegroundColor Magenta

# 移除开机自启绑定并停止后台监听进程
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
    $controlPath = 'D:\Tools\ag-hajimi-theme\state\binder_control.json'
    if (Test-Path -LiteralPath $controlPath) {
        Remove-Item -LiteralPath $controlPath -Force -ErrorAction SilentlyContinue
    }
} catch {}

# 仅关闭命令行指向 ag-hajimi-theme\pet-app 的独立桌宠进程，绝不影响 Antigravity 宿主
try {
    $petProcs = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine -match 'ag-hajimi-theme[\\/]pet-app' }
    foreach ($p in $petProcs) {
        Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
        Write-Host "[OK] 已关闭独立桌宠进程 PID=$($p.ProcessId)" -ForegroundColor Green
    }
} catch {}

if (Test-Path $pluginDir) {
    Remove-Item -LiteralPath $pluginDir -Recurse -Force
    Write-Host "[OK] 已移除插件目录: $pluginDir" -ForegroundColor Green
} else {
    Write-Host "[INFO] 插件目录不存在（可能已卸载）: $pluginDir" -ForegroundColor Yellow
}

if ($CleanWorkspace) {
    foreach ($d in @($distDir, $petAppDir)) {
        if (Test-Path $d) {
            Remove-Item -LiteralPath $d -Recurse -Force
            Write-Host "[OK] 已清理目录: $d" -ForegroundColor Green
        }
    }
}

Write-Host ''
Write-Host '说明：本主题与独立悬浮桌宠均为零侵入方案，未修改任何 Antigravity 宿主二进制或 app.asar 文件（改动数为 0）。' -ForegroundColor Cyan
Write-Host '提示：若界面仍应用着该主题，请前往 Settings > Appearance > Preset 切回 Default，并按需刷新或重启桌面端。' -ForegroundColor Cyan
