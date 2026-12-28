param(
    [ValidateSet('enable', 'disable', 'status')]
    [string]$Action = 'status'
)

$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\antigravity-window.ps1"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$PetAppDir = Join-Path $RepoRoot 'pet-app'
$StateDir = if ($env:HAJIMI_STATE_DIR) { $env:HAJIMI_STATE_DIR } else { Join-Path $RepoRoot 'state' }
$PetAppPattern = [regex]::Escape($PetAppDir) -replace '\\\\', '[\\/]'
$RunKeyPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$RunValueName = 'HajimiAntigravityBinder'
$VbsPath = Join-Path $PSScriptRoot 'start-pet-binder.vbs'
$RunValueData = "wscript.exe //nologo `"$VbsPath`""
$ControlPath = Join-Path $StateDir 'binder_control.json'
$PetStatePath = Join-Path $StateDir 'pet_state.json'

function Get-BinderProcesses {
    $all = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue
    $matched = @()
    foreach ($p in $all) {
        if ($p.CommandLine -and ($p.CommandLine -match 'antigravity-pet-binder\.ps1')) {
            $matched += $p
        }
    }
    return $matched
}

function Get-PetProcesses {
    $all = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -ErrorAction SilentlyContinue
    $matched = @()
    foreach ($p in $all) {
        if ($p.CommandLine -and ($p.CommandLine -match $PetAppPattern)) {
            $matched += $p
        }
    }
    return $matched
}

function Get-AutoExitSetting {
    try {
        if (-not (Test-Path -LiteralPath $PetStatePath)) { return $true }
        $raw = [System.IO.File]::ReadAllText($PetStatePath, [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF)
        $json = $raw | ConvertFrom-Json
        if ($null -eq $json -or $null -eq $json.autoExitWithAntigravity) { return $true }
        return [bool]$json.autoExitWithAntigravity
    } catch {
        return $true
    }
}

switch ($Action) {
    'enable' {
        if (-not (Test-Path -LiteralPath $VbsPath)) {
            throw "Launcher not found: $VbsPath"
        }
        Set-ItemProperty -Path $RunKeyPath -Name $RunValueName -Value $RunValueData -Type String
        Write-Host "[OK] Registered HKCU Run entry: $RunValueName" -ForegroundColor Green

        $existing = @(Get-BinderProcesses)
        if ($existing.Count -eq 0) {
            Start-Process -FilePath 'wscript.exe' -ArgumentList @('//nologo', $VbsPath) | Out-Null
            Write-Host "[OK] Started silent binder daemon." -ForegroundColor Green
        } else {
            $pids = ($existing | ForEach-Object { $_.ProcessId }) -join ', '
            Write-Host "[OK] Binder daemon already running (PID: $pids)." -ForegroundColor Cyan
        }
    }
    'disable' {
        $prop = Get-ItemProperty -Path $RunKeyPath -Name $RunValueName -ErrorAction SilentlyContinue
        if ($null -ne $prop) {
            Remove-ItemProperty -Path $RunKeyPath -Name $RunValueName -ErrorAction SilentlyContinue
            Write-Host "[OK] Removed HKCU Run entry: $RunValueName" -ForegroundColor Green
        } else {
            Write-Host "[INFO] HKCU Run entry was not present: $RunValueName" -ForegroundColor Yellow
        }

        $binders = @(Get-BinderProcesses)
        if ($binders.Count -gt 0) {
            foreach ($b in $binders) {
                Stop-Process -Id $b.ProcessId -Force -ErrorAction SilentlyContinue
                Write-Host "[OK] Stopped binder daemon PID=$($b.ProcessId)" -ForegroundColor Green
            }
        } else {
            Write-Host "[INFO] No running binder daemon found." -ForegroundColor Yellow
        }

        if (Test-Path -LiteralPath $ControlPath) {
            Remove-Item -LiteralPath $ControlPath -Force -ErrorAction SilentlyContinue
            Write-Host "[OK] Removed $ControlPath" -ForegroundColor Green
        }
    }
    'status' {
        $prop = Get-ItemProperty -Path $RunKeyPath -Name $RunValueName -ErrorAction SilentlyContinue
        $regVal = if ($null -ne $prop) { $prop.$RunValueName } else { $null }
        $binders = @(Get-BinderProcesses)
        $agProcs = [System.Diagnostics.Process]::GetProcessesByName('Antigravity')
        $agCount = $agProcs.Length
        $agWindowOpen = Test-AntigravityRunning
        foreach ($p in $agProcs) { try { $p.Dispose() } catch {} }

        $codexCliProcs = [System.Diagnostics.Process]::GetProcessesByName('codex')
        $codexCliCount = $codexCliProcs.Length
        foreach ($p in $codexCliProcs) { try { $p.Dispose() } catch {} }

        $codexAppCount = 0
        try {
            $gptCim = Get-CimInstance Win32_Process -Filter "Name='ChatGPT.exe'" -ErrorAction SilentlyContinue
            foreach ($gp in $gptCim) {
                if ($gp.ExecutablePath -and ($gp.ExecutablePath -match 'OpenAI\.Codex')) {
                    $codexAppCount++
                }
            }
        } catch {}

        $pets = @(Get-PetProcesses)
        $petMain = @($pets | Where-Object { $_.CommandLine -notmatch '--type=' })
        $autoExit = Get-AutoExitSetting

        Write-Host "=== Hajimi <-> Antigravity Lifecycle Status ===" -ForegroundColor Magenta
        if ($regVal) {
            Write-Host "HKCU Run      : Enabled ($regVal)"
        } else {
            Write-Host "HKCU Run      : Disabled"
        }
        if ($binders.Count -gt 0) {
            Write-Host ("Binder PID(s) : " + (($binders | ForEach-Object { $_.ProcessId }) -join ', '))
        } else {
            Write-Host "Binder PID(s) : Not running"
        }
        Write-Host "Antigravity   : $(if ($agWindowOpen) { "Window open ($agCount processes)" } else { "No window ($agCount processes)" })"
        Write-Host "Codex         : $(if (($codexCliCount + $codexAppCount) -gt 0) { "Running (cli=$codexCliCount, desktop=$codexAppCount)" } else { 'Not running' })"
        if ($petMain.Count -gt 0) {
            Write-Host ("Pet Main PID  : " + (($petMain | ForEach-Object { $_.ProcessId }) -join ', ') + " (total electron=$($pets.Count))")
        } else {
            Write-Host "Pet Main PID  : Not running"
        }
        Write-Host "Auto-Exit     : $autoExit"
    }
}
