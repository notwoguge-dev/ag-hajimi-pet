Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "D:\Tools\ag-hajimi-theme\scripts"
WshShell.Run "powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File ""D:\Tools\ag-hajimi-theme\scripts\antigravity-pet-binder.ps1""", 0, False
