Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "D:\Tools\ag-hajimi-theme\pet-app"
WshShell.Run """D:\Tools\ag-hajimi-theme\pet-app\node_modules\electron\dist\electron.exe"" ""D:\Tools\ag-hajimi-theme\pet-app""", 0, False
