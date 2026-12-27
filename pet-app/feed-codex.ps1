# Feed the Codex desktop composer through its Windows accessibility controls.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms,UIAutomationClient,UIAutomationTypes
$app = @(Get-Process -Name ChatGPT,Codex -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 })
if ($app.Count -ne 1) { throw 'No unique Codex window' }
$app = $app[0]
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class FeedWindow {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, IntPtr pid);
  [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint thread, uint other, bool attach);
  public static void Activate(IntPtr handle) {
    var foreground = GetForegroundWindow();
    var inputThread = GetWindowThreadProcessId(foreground, IntPtr.Zero);
    var caller = GetCurrentThreadId();
    bool attached = inputThread != 0 && caller != inputThread && AttachThreadInput(caller, inputThread, true);
    try { SetForegroundWindow(handle); }
    finally { if (attached) AttachThreadInput(caller, inputThread, false); }
  }
}
"@
$handle = $app.MainWindowHandle
function Get-Elements {
  $root = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
  $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
}
function Get-Composer($elements) {
  @($elements | Where-Object { $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit -and $_.Current.ClassName -match '\bProseMirror\b' })
}
function Assert-Foreground {
  if ([FeedWindow]::GetForegroundWindow() -ne $handle) { throw 'Codex is no longer foreground' }
}
$null = [FeedWindow]::ShowWindowAsync($handle, 9)
[FeedWindow]::Activate($handle)
Start-Sleep -Milliseconds 180
if ([FeedWindow]::GetForegroundWindow() -ne $handle) {
  $null = (New-Object -ComObject WScript.Shell).AppActivate($app.Id)
  Start-Sleep -Milliseconds 180
}
$elements = Get-Elements
if ($app.ProcessName -ne 'Codex') {
  $codexMode = @($elements | Where-Object { $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button -and $_.Current.Name -match '(当前模式|current mode).*Codex' })
  if ($codexMode.Count -lt 1) { throw 'Codex mode could not be confirmed' }
}
$buttons = @($elements | Where-Object { $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button -and $_.Current.Name -match '^(New (chat|thread|conversation)|新建(聊天|对话|会话|线程)|新聊天|新对话|新线程)$' -and $_.Current.IsEnabled })
if ($buttons.Count -eq 0) {
  $buttons = @($elements | Where-Object { $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button -and $_.Current.Name -match '^(在项目外开启新聊天|开始新聊天|开启新聊天|Start new chat)$' -and $_.Current.IsEnabled })
}
$oldDocument = @($elements | Where-Object { $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Document } | Select-Object -First 1)
$oldName = if ($oldDocument.Count) { $oldDocument[0].Current.Name } else { '' }
$oldComposer = @(Get-Composer $elements)
$oldId = if ($oldComposer.Count -eq 1) { $oldComposer[0].GetRuntimeId() -join ',' } else { '' }
$composer = $null
if ($buttons.Count -ge 1) {
  $buttons[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
  for ($attempt=0; $attempt -lt 15; $attempt++) {
    Start-Sleep -Milliseconds 200
    $elements = Get-Elements
    $candidates = @(Get-Composer $elements)
    $doc = @($elements | Where-Object { $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Document } | Select-Object -First 1)
    $isNewOrFresh = ($candidates.Count -eq 1) -and (
      (($candidates[0].GetRuntimeId() -join ',') -ne $oldId) -or
      ($doc.Count -and $doc[0].Current.Name -ne $oldName) -or
      ($candidates[0].Current.Name -match '^(随心输入|Ask anything|和 Codex 一起工作|Work with Codex|Ask Codex)' -and ($doc.Count -eq 0 -or $doc[0].Current.Name -match '^(ChatGPT|Codex|新聊天|新线程|New chat)$'))
    )
    if ($isNewOrFresh) {
      $value = $null
      if ($candidates[0].TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$value) -and !$value.Current.IsReadOnly -and !$value.Current.Value.Trim()) {
        $composer = $candidates[0]; break
      }
    }
  }
} elseif ($oldComposer.Count -eq 1) {
  $value = $null
  if ($oldComposer[0].TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$value) -and !$value.Current.IsReadOnly -and !$value.Current.Value.Trim() -and $oldName -match '^(ChatGPT|Codex|新聊天|新线程|New chat|)$') {
    $composer = $oldComposer[0]
  } else {
    throw 'New chat control unavailable'
  }
} else {
  throw 'New chat control unavailable'
}
if (!$composer) { throw 'A fresh Codex composer could not be verified' }
$composer.SetFocus()
[FeedWindow]::Activate($handle)
Start-Sleep -Milliseconds 180
$files = @(ConvertFrom-Json $env:HAJIMI_FEED_FILES)
$attached = 0
$originalClipboard = $null
if ([FeedWindow]::GetForegroundWindow() -ne $handle) {
  # UIA can set a verified draft directly even when Windows declines keyboard focus.
  $value = $composer.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
  $value.SetValue($env:HAJIMI_FEED_TEXT)
  foreach ($file in $files) { if (!$value.Current.Value.Contains($file)) { throw 'Draft could not be verified' } }
  [Console]::WriteLine((@{ confirmed = $true; attached = 0 } | ConvertTo-Json -Compress))
  exit
}
try {
  # Explorer file-drop clipboard format lets a supported composer create real attachment chips.
  $originalClipboard = [Windows.Forms.Clipboard]::GetDataObject()
  $drop = New-Object Collections.Specialized.StringCollection
  $drop.AddRange([string[]]$files)
  [Windows.Forms.Clipboard]::SetFileDropList($drop)
  [Windows.Forms.SendKeys]::SendWait('^v')
  Start-Sleep -Milliseconds 550
  Assert-Foreground
  $elements = Get-Elements
  foreach ($file in $files) {
    $name = [IO.Path]::GetFileName($file)
    if (@($elements | Where-Object { $_.Current.Name -eq $name -or $_.Current.Name -eq "Remove $name" -or $_.Current.Name -eq "移除 $name" }).Count -gt 0) { $attached++ }
  }
  $candidates = @(Get-Composer $elements)
  if ($candidates.Count -ne 1) { throw 'Codex composer changed during feed' }
  $composer = $candidates[0]
  $composer.SetFocus()
  Assert-Foreground
  $value = $composer.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
  # Keep native attachment chips and add paths as references only when needed.
  if ($attached -lt $files.Count) {
    $draft = $env:HAJIMI_FEED_TEXT
    [Windows.Forms.Clipboard]::SetText($draft)
    [Windows.Forms.SendKeys]::SendWait('^v')
    Start-Sleep -Milliseconds 250
    $actual = $value.Current.Value
    foreach ($file in $files) { if (!$actual.Contains($file)) { throw 'Draft could not be verified' } }
  }
  [Console]::WriteLine((@{ confirmed = $true; attached = $attached } | ConvertTo-Json -Compress))
} finally {
  if ($null -ne $originalClipboard) { try { [Windows.Forms.Clipboard]::SetDataObject($originalClipboard, $true) } catch {} }
}
