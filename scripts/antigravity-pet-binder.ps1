$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$PetAppDir = Join-Path $RepoRoot 'pet-app'
$ElectronExe = Join-Path $PetAppDir 'node_modules\electron\dist\electron.exe'
$StateDir = if ($env:HAJIMI_STATE_DIR) { $env:HAJIMI_STATE_DIR } else { Join-Path $RepoRoot 'state' }
$PetStatePath = Join-Path $StateDir 'pet_state.json'
$ControlPath = Join-Path $StateDir 'binder_control.json'
$LogPath = Join-Path $StateDir 'binder.log'
$PetAppPattern = [regex]::Escape($PetAppDir) -replace '\\\\', '[\\/]'
$PollIntervalMs = 2000
$StartDelayMs = 1200
$ExitGraceSeconds = 5

$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\HajimiAntigravityPetBinder_v1', [ref]$createdNew)
if (-not $createdNew) {
    $mutex.Dispose()
    exit 0
}

function Write-BinderLog {
    param([string]$Message)
    try {
        if (-not (Test-Path -LiteralPath $StateDir)) {
            New-Item -ItemType Directory -Path $StateDir -Force | Out-Null
        }
        $ts = [DateTime]::UtcNow.ToString('o')
        $line = "[$ts] $Message"
        Add-Content -LiteralPath $LogPath -Value $line -Encoding ASCII -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $LogPath) {
            $fi = Get-Item -LiteralPath $LogPath -ErrorAction SilentlyContinue
            if ($fi -and $fi.Length -gt 262144) {
                $tail = Get-Content -LiteralPath $LogPath -Tail 200 -ErrorAction SilentlyContinue
                if ($null -ne $tail) {
                    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
                    [System.IO.File]::WriteAllLines($LogPath, [string[]]$tail, $utf8NoBom)
                }
            }
        }
    } catch {}
}

. "$PSScriptRoot\antigravity-window.ps1"

function Get-HajimiPetPids {
    $elProcs = [System.Diagnostics.Process]::GetProcessesByName('electron')
    $hasAnyElectron = ($elProcs.Length -gt 0)
    foreach ($p in $elProcs) {
        try { $p.Dispose() } catch {}
    }
    if (-not $hasAnyElectron) {
        return @()
    }
    $results = @()
    try {
        $cimProcs = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -ErrorAction SilentlyContinue
        foreach ($cp in $cimProcs) {
            if ($cp.ExecutablePath -eq $ElectronExe -and $cp.CommandLine -and ($cp.CommandLine -match $PetAppPattern)) {
                $results += [pscustomobject]@{
                    Pid = [int]$cp.ProcessId
                    IsMain = ($cp.CommandLine -notmatch '--type=')
                }
            }
        }
    } catch {}
    return $results
}

function Test-AutoExitEnabled {
    try {
        if (-not (Test-Path -LiteralPath $PetStatePath)) { return $true }
        $raw = [System.IO.File]::ReadAllText($PetStatePath, [System.Text.Encoding]::UTF8)
        $raw = $raw.TrimStart([char]0xFEFF)
        if ([string]::IsNullOrWhiteSpace($raw)) { return $true }
        $json = $raw | ConvertFrom-Json
        if ($null -eq $json -or $null -eq $json.autoExitWithAntigravity) { return $true }
        return [bool]$json.autoExitWithAntigravity
    } catch {
        return $true
    }
}

function Write-JsonNoBom {
    param(
        [string]$Path,
        [hashtable]$Obj
    )
    $dir = Split-Path -Parent $Path
    if (-not (Test-Path -LiteralPath $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
    $json = $Obj | ConvertTo-Json -Compress
    $tmp = "$Path.$PID.tmp"
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($tmp, $json, $utf8NoBom)
    Move-Item -LiteralPath $tmp -Destination $Path -Force
}

function Start-HajimiPet {
    $existing = @(Get-HajimiPetPids)
    if (@($existing | Where-Object IsMain).Count -gt 0) {
        Write-BinderLog "Pet already running (count=$($existing.Count)); skipping launch."
        return $true
    }
    if (-not (Test-Path -LiteralPath $ElectronExe)) {
        Write-BinderLog "ERROR: Electron executable not found at $ElectronExe"
        return $false
    }
    if (Test-Path -LiteralPath $ControlPath) {
        Remove-Item -LiteralPath $ControlPath -Force -ErrorAction SilentlyContinue
    }
    Start-Process -FilePath $ElectronExe -ArgumentList ('"' + $PetAppDir + '"') -WorkingDirectory $PetAppDir -WindowStyle Normal
    Write-BinderLog "Launched Hajimi pet."
    return $true
}

function Stop-HajimiPetGracefully {
    if (-not (Test-AutoExitEnabled)) {
        Write-BinderLog "autoExitWithAntigravity is disabled; keeping pet running."
        return
    }
    $existing = @(Get-HajimiPetPids)
    if ($existing.Count -eq 0) {
        return
    }
    $epoch = New-Object DateTime(1970, 1, 1, 0, 0, 0, [DateTimeKind]::Utc)
    $nowMs = [int64](([DateTime]::UtcNow - $epoch).TotalMilliseconds)
    Write-JsonNoBom -Path $ControlPath -Obj @{
        action = 'quit'
        reason = 'antigravity-exited'
        ts = $nowMs
    }
    Write-BinderLog "Sent graceful quit signal (ts=$nowMs)."

    $deadline = [DateTime]::UtcNow.AddSeconds($ExitGraceSeconds)
    while ([DateTime]::UtcNow -lt $deadline) {
        Start-Sleep -Milliseconds 250
        if ((Test-AntigravityRunning) -or -not (Test-AutoExitEnabled)) {
            Remove-Item -LiteralPath $ControlPath -Force -ErrorAction SilentlyContinue
            Write-BinderLog "Host restarted during quit wait; aborting fallback stop."
            return
        }
        $remaining = @(Get-HajimiPetPids)
        if ($remaining.Count -eq 0) {
            Write-BinderLog "Pet exited gracefully."
            return
        }
    }

    if ((Test-AntigravityRunning) -or -not (Test-AutoExitEnabled)) {
        Remove-Item -LiteralPath $ControlPath -Force -ErrorAction SilentlyContinue
        Write-BinderLog "Host restarted before fallback stop; aborting."
        return
    }
    $leftover = @(Get-HajimiPetPids)
    if ($leftover.Count -gt 0) {
        foreach ($p in $leftover) {
            Stop-Process -Id $p.Pid -Force -ErrorAction SilentlyContinue
        }
        Write-BinderLog "Fallback forced stop for $($leftover.Count) lingering pet process(es)."
    }
}

try {
    $hostRunning = $false
    $hostGoneSince = $null
    # Check for a pet left running before the binder started.
    $pendingExit = $true
    $tick = 0
    Write-BinderLog "Binder started (PID=$PID, lifecycle=antigravity-window-only)."

    while ($true) {
        try {
            $nowRunning = Test-AntigravityRunning
            if ($nowRunning) {
                $hostGoneSince = $null
                $pendingExit = $false
                if (-not $hostRunning) {
                    Write-BinderLog "Antigravity window detected."
                    Start-Sleep -Milliseconds $StartDelayMs
                    if (Test-AntigravityRunning) {
                        $hostRunning = Start-HajimiPet
                    } else {
                        $hostRunning = $false
                        $pendingExit = $true
                        Write-BinderLog "Host exited during start delay; skipping launch."
                    }
                }
            } else {
                if ($hostRunning) {
                    $hostRunning = $false
                    $pendingExit = $true
                }
                if ($pendingExit) {
                    if ($null -eq $hostGoneSince) {
                        $hostGoneSince = [DateTime]::UtcNow
                        Write-BinderLog "Antigravity window absent; starting ${ExitGraceSeconds}s grace timer."
                    } elseif (([DateTime]::UtcNow - $hostGoneSince).TotalSeconds -ge $ExitGraceSeconds) {
                        Stop-HajimiPetGracefully
                        $pendingExit = (Test-AutoExitEnabled) -and (@(Get-HajimiPetPids).Count -gt 0) -and -not (Test-AntigravityRunning)
                        $hostGoneSince = $null
                    }
                }
            }

            $tick++
            if (($tick % 300) -eq 0) {
                [System.GC]::Collect()
            }
        } catch {
            Write-BinderLog "Loop error: $($_.Exception.Message)"
        }
        Start-Sleep -Milliseconds $PollIntervalMs
    }
} finally {
    try { $mutex.ReleaseMutex() } catch {}
    $mutex.Dispose()
}
