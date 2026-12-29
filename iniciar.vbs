Set sh = CreateObject("WScript.Shell")
pasta = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = pasta
sh.Environment("PROCESS").Remove "ELECTRON_RUN_AS_NODE"
sh.Run """" & pasta & "\node_modules\electron\dist\electron.exe"" """ & pasta & """", 1, False
