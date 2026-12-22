$ErrorActionPreference = 'Stop'

$PetAppDir = 'D:\Tools\ag-hajimi-theme\pet-app'
$ElectronExe = 'D:\Tools\ag-hajimi-theme\pet-app\node_modules\electron\dist\electron.exe'
$StateDir = 'D:\Tools\ag-hajimi-theme\state'
$PetStatePath = 'D:\Tools\ag-hajimi-theme\state\pet_state.json'
$ControlPath = 'D:\Tools\ag-hajimi-theme\state\binder_control.json'
$LogPath = 'D:\Tools\ag-hajimi-theme\state\binder.log'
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

function Test-AntigravityRunning {
    $procs = [System.Diagnostics.Process]::GetProcessesByName('Antigravity')
    try {
        return ($procs.Length -gt 0)
    } finally {
        foreach ($p in $procs) {
            try { $p.Dispose() } catch {}
        }
    }
}

function Test-CodexRunning {
    $codexProcs = [System.Diagnostics.Process]::GetProcessesByName('codex')
    $hasCodexCli = ($codexProcs.Length -gt 0)
    foreach ($p in $codexProcs) {
        try { $p.Dispose() } catch {}
    }
    if ($hasCodexCli) { return $true }

    $gptProcs = [System.Diagnostics.Process]::GetProcessesByName('ChatGPT')
    $hasGpt = ($gptProcs.Length -gt 0)
    foreach ($p in $gptProcs) {
        try { $p.Dispose() } catch {}
    }
    if (-not $hasGpt) { return $false }

    try {
        $cimProcs = Get-CimInstance Win32_Process -Filter "Name='ChatGPT.exe'" -ErrorAction SilentlyContinue
        foreach ($cp in $cimProcs) {
            if ($cp.ExecutablePath -and ($cp.ExecutablePath -match 'OpenAI\.Codex')) {
                return $true
            }
        }
    } catch {}
    return $false
}

function Test-AnyHostRunning {
    return ((Test-AntigravityRunning) -or (Test-CodexRunning))
}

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
            if ($cp.CommandLine -and ($cp.CommandLine -match 'ag-hajimi-theme[\\/]pet-app')) {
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
    if ($existing.Count -gt 0) {
        Write-BinderLog "Pet already running (count=$($existing.Count)); skipping launch."
        return
    }
    if (-not (Test-Path -LiteralPath $ElectronExe)) {
        Write-BinderLog "ERROR: Electron executable not found at $ElectronExe"
        return
    }
    if (Test-Path -LiteralPath $ControlPath) {
        Remove-Item -LiteralPath $ControlPath -Force -ErrorAction SilentlyContinue
    }
    Start-Process -FilePath $ElectronExe -ArgumentList ('"' + $PetAppDir + '"') -WorkingDirectory $PetAppDir -WindowStyle Normal
    Write-BinderLog "Launched Hajimi pet."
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
        if (Test-AnyHostRunning) {
            Write-BinderLog "Host restarted during quit wait; aborting fallback stop."
            return
        }
        $remaining = @(Get-HajimiPetPids)
        if ($remaining.Count -eq 0) {
            Write-BinderLog "Pet exited gracefully."
            return
        }
    }

    if (Test-AnyHostRunning) {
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
    $agStart = Test-AntigravityRunning
    $cxStart = Test-CodexRunning
    $hostRunning = ($agStart -or $cxStart)
    $hostGoneSince = $null
    $tick = 0
    Write-BinderLog "Binder started (PID=$PID, antigravityRunning=$agStart, codexRunning=$cxStart)."

    if ($hostRunning -and (@(Get-HajimiPetPids).Count -eq 0)) {
        Start-HajimiPet
    }

    while ($true) {
        try {
            $nowAg = Test-AntigravityRunning
            $nowCx = Test-CodexRunning
            $nowRunning = ($nowAg -or $nowCx)
            if ($nowRunning) {
                $hostGoneSince = $null
                if (-not $hostRunning) {
                    $hostRunning = $true
                    Write-BinderLog "Host launch detected (antigravity=$nowAg, codex=$nowCx)."
                    Start-Sleep -Milliseconds $StartDelayMs
                    if (Test-AnyHostRunning) {
                        Start-HajimiPet
                    } else {
                        $hostRunning = $false
                        Write-BinderLog "Host exited during start delay; skipping launch."
                    }
                }
            } else {
                if ($hostRunning) {
                    if ($null -eq $hostGoneSince) {
                        $hostGoneSince = [DateTime]::UtcNow
                        Write-BinderLog "All hosts exited (Antigravity & Codex); starting ${ExitGraceSeconds}s grace timer."
                    } elseif (([DateTime]::UtcNow - $hostGoneSince).TotalSeconds -ge $ExitGraceSeconds) {
                        $hostRunning = $false
                        $hostGoneSince = $null
                        Stop-HajimiPetGracefully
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
