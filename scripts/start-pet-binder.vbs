Set fso = CreateObject("Scripting.FileSystemObject")
Set WshShell = CreateObject("WScript.Shell")
scriptsDir = fso.GetParentFolderName(WScript.ScriptFullName)
binderScript = fso.BuildPath(scriptsDir, "antigravity-pet-binder.ps1")
WshShell.CurrentDirectory = scriptsDir
WshShell.Run "powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & binderScript & """", 0, False
