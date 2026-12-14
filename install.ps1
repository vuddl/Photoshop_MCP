# Photoshop MCP for Photoshop - one installer for every Photoshop version (current user only).
#   - CEP panel + MCP server: always (works in Photoshop 2021+, Window > Extensions (legacy))
#   - UXP panel: also, when Photoshop 23.3+ is installed (Plugins > Photoshop MCP)
#   - registers the "photoshop" MCP server in Claude Desktop, Claude Code and Codex
$ErrorActionPreference = "Stop"
function Write-Step($t) { Write-Host "`n== $t" -ForegroundColor Cyan }

# ---- 1. CEP panel + server -------------------------------------------------
Write-Step "CEP panel"
$cep = Join-Path $env:APPDATA "Adobe\CEP\extensions\claude-mcp"
if (Test-Path $cep) { Remove-Item -Recurse -Force $cep }
New-Item -ItemType Directory -Force (Split-Path $cep) | Out-Null
Copy-Item -Recurse (Join-Path $PSScriptRoot "claude-mcp") $cep
# Unsigned CEP panels load only with PlayerDebugMode (CSXS.10 = PS 2021, .11 = 2022-2024, .12 = 2025+).
foreach ($v in 10, 11, 12) {
    $k = "HKCU:\Software\Adobe\CSXS.$v"
    if (-not (Test-Path $k)) { New-Item $k | Out-Null }
    Set-ItemProperty $k PlayerDebugMode "1"
}
Write-Host "Installed to $cep"
$server = Join-Path $cep "server\photoshop_mcp.py"

# ---- 2. UXP panel for Photoshop 23.3+ --------------------------------------
Write-Step "UXP panel"
$ps = Get-ChildItem "C:\Program Files\Adobe" -Directory -Filter "Adobe Photoshop*" -ErrorAction SilentlyContinue |
    ForEach-Object { Get-Item (Join-Path $_.FullName "Photoshop.exe") -ErrorAction SilentlyContinue } |
    Where-Object { $_ -and [version]$_.VersionInfo.ProductVersion -ge [version]"23.3" }
if (-not $ps) {
    Write-Host "No Photoshop 23.3+ found: skipped (the CEP panel covers older versions)."
} else {
    $ps | ForEach-Object { Write-Host "Found $($_.VersionInfo.ProductVersion): $($_.FullName)" }
    $uxpDir = Join-Path $env:APPDATA "ClaudeMCP\uxp"
    if (Test-Path $uxpDir) { Remove-Item -Recurse -Force $uxpDir }
    New-Item -ItemType Directory -Force $uxpDir | Out-Null
    Copy-Item -Recurse (Join-Path $PSScriptRoot "claude-mcp-uxp\*") $uxpDir
    $zip = Join-Path $env:TEMP "claude-mcp.zip"
    Compress-Archive -Force (Join-Path $uxpDir "*") $zip
    $ccx = Join-Path $env:APPDATA "ClaudeMCP\claude-mcp.ccx"
    Move-Item -Force $zip $ccx
    $upia = "C:\Program Files\Common Files\Adobe\Adobe Desktop Common\RemoteComponents\UPI\UnifiedPluginInstallerAgent\UnifiedPluginInstallerAgent.exe"
    $ok = $false
    if (Test-Path $upia) {
        & $upia /install $ccx
        $ok = $LASTEXITCODE -eq 0
    }
    if ($ok) { Write-Host "UXP plugin installed. Restart Photoshop, then Plugins > Photoshop MCP." }
    else {
        Write-Host "Could not install the UXP plugin automatically (needs Creative Cloud; unsigned plugins may be refused)." -ForegroundColor Yellow
        Write-Host "Load it with UXP Developer Tool: Add Plugin > $uxpDir\manifest.json > Load."
        Write-Host "Package: $ccx"
    }
}

# ---- 3. Register the MCP server with Claude --------------------------------
Write-Step "Claude"
$uv = Join-Path $env:USERPROFILE ".local\bin\uv.exe"
if (-not (Test-Path $uv)) { $uv = (Get-Command uv -ErrorAction SilentlyContinue).Source }
if (-not $uv) {
    Write-Host "uv is not installed. Install it, then run this installer again:" -ForegroundColor Yellow
    Write-Host '  powershell -ExecutionPolicy Bypass -c "irm https://astral.sh/uv/install.ps1 | iex"'
    exit 1
}

$cfgDir = Join-Path $env:APPDATA "Claude"
if (Test-Path $cfgDir) {
    $cfgFile = Join-Path $cfgDir "claude_desktop_config.json"
    $cfg = [pscustomobject]@{}
    $raw = if (Test-Path $cfgFile) { Get-Content -Raw -Encoding utf8 $cfgFile }
    if ($raw -and $raw.Trim()) {
        try { $cfg = $raw | ConvertFrom-Json }
        catch { Write-Host "Claude Desktop config is not valid JSON, left untouched: $cfgFile" -ForegroundColor Yellow; $cfg = $null }
    }
    if ($cfg) {
        if (-not $cfg.mcpServers) { $cfg | Add-Member -Force mcpServers ([pscustomobject]@{}) }
        $cfg.mcpServers | Add-Member -Force photoshop ([pscustomobject]@{ command = $uv; args = @("run", "--script", $server) })
        # WriteAllText = UTF-8 without BOM, which Claude Desktop's JSON parser needs.
        [IO.File]::WriteAllText($cfgFile, ($cfg | ConvertTo-Json -Depth 20))
        Write-Host "Claude Desktop: registered (restart Claude Desktop)."
    }
} else { Write-Host "Claude Desktop not found: skipped." }

if (Get-Command claude -ErrorAction SilentlyContinue) {
    try { claude mcp remove photoshop -s user 2>$null | Out-Null } catch {}  # absent on first install
    claude mcp add photoshop -s user -- $uv run --script $server
    Write-Host "Claude Code: registered."
} else { Write-Host "Claude Code not found: skipped." }

# Codex reads MCP servers from ~/.codex/config.toml.
$codexCfg = Join-Path $env:USERPROFILE ".codex\config.toml"
if (Get-Command codex -ErrorAction SilentlyContinue) {
    try { codex mcp remove photoshop 2>$null | Out-Null } catch {}
    codex mcp add photoshop -- $uv run --script $server
    Write-Host "Codex: registered."
} elseif (Test-Path $codexCfg) {
    if (Select-String -Quiet -SimpleMatch "[mcp_servers.photoshop]" $codexCfg) { Write-Host "Codex: already registered." }
    else {
        # TOML literal strings ('...') keep Windows backslashes as-is.
        Add-Content -Encoding utf8 $codexCfg "`n[mcp_servers.photoshop]`ncommand = '$uv'`nargs = ['run', '--script', '$server']`n"
        Write-Host "Codex: registered in $codexCfg."
    }
} else { Write-Host "Codex not found: skipped." }

Write-Step "Done"
Write-Host "Restart Photoshop. Photoshop 2021-2023.2: Window > Extensions (legacy) > Photoshop MCP. Photoshop 23.3+: Plugins > Photoshop MCP."
