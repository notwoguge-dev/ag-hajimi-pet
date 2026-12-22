# Minimized windows still have a main window handle; background helpers do not.
function Test-AntigravityRunning {
    $procs = [System.Diagnostics.Process]::GetProcessesByName('Antigravity')
    try {
        foreach ($p in $procs) {
            try {
                if ($p.MainWindowHandle -ne [IntPtr]::Zero -and -not [string]::IsNullOrWhiteSpace($p.MainWindowTitle)) {
                    return $true
                }
            } catch {
                # The process may have exited during inspection.
            }
        }
        return $false
    } finally {
        foreach ($p in $procs) { $p.Dispose() }
    }
}
