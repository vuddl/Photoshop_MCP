# Read-only diagnostics for the Photoshop MCP panel.
"--- Photoshop process"
Get-Process Photoshop -ErrorAction SilentlyContinue | Select-Object StartTime, Path | Format-List
"--- installed at"
(Get-Item "$env:APPDATA\Adobe\CEP\extensions\claude-mcp").LastWriteTime
"--- CSXS keys"
Get-ChildItem HKCU:\Software\Adobe | Where-Object Name -like "*CSXS*" | ForEach-Object { $_.PSChildName + " PlayerDebugMode=" + $_.GetValue("PlayerDebugMode") }
"--- CEP logs"
Get-ChildItem $env:TEMP -Filter "CEP*.log" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 5 Name, LastWriteTime, Length | Format-Table -AutoSize
$log = Get-ChildItem $env:TEMP -Filter "CEP*PHXS*.log" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($log) { Get-Content $log.FullName -Tail 40 }
"--- CEP runtime folders"
Get-ChildItem "C:\Program Files\Common Files\Adobe\CEP\extensions" -Name -ErrorAction SilentlyContinue
Get-ChildItem "C:\Program Files\Adobe\Adobe Photoshop 2021\Required\CEP" -Name -ErrorAction SilentlyContinue
