Set fso = CreateObject("Scripting.FileSystemObject")
Set WshShell = CreateObject("WScript.Shell")
repoRoot = fso.GetParentFolderName(WScript.ScriptFullName)
petAppDir = fso.BuildPath(repoRoot, "pet-app")
electronExe = fso.BuildPath(petAppDir, "node_modules\electron\dist\electron.exe")
WshShell.CurrentDirectory = petAppDir
WshShell.Run """" & electronExe & """ """ & petAppDir & """", 0, False
