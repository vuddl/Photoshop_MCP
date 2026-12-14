# Photoshop MCP

Local MCP server that lets Claude Code, Claude Desktop and Codex drive Photoshop. The user writes Vietnamese; panel text is Vietnamese.

## Layout
- `claude-mcp/server/photoshop_mcp.py`: the MCP server (uv inline-script deps, MCP Python SDK 2.x: `mcp.server.mcpserver.MCPServer`). Tools: `run_jsx`, `run_uxp`, `preview`.
- `claude-mcp/`: CEP panel (Photoshop 2021+, Window > Extensions (legacy) > Claude MCP). `index.html` holds the status, per-client setup, port field and activity log.
- `claude-mcp-uxp/`: UXP panel (Photoshop 2023+). Untested: this machine only has Photoshop 2021 (22.0).
- `install.ps1` / `Cai dat.bat`: one installer for CEP, UXP (when PS >= 23.3), Claude Desktop, Claude Code, Codex.
- `test_photoshop_mcp.py`: self-check, `uv run --script test_photoshop_mcp.py` (needs Photoshop running; uses port 18765).

## How the bridge works
- Every client starts its own server copy. The first copy owns the WebSocket port (default 8765, or `~/.photoshop_mcp_port` set from the panel); the others relay calls through `/relay` and stay linked on `/agent` so the panel lists them.
- Owner answers `"ready"` on `/relay` and `/agent`; an owner that does not (old version) is skipped and the copy falls back to COM (`Photoshop.Application.DoJavaScript`).
- Panel messages: server -> panel `{id, code, client}` and `{agents: [...]}`; panel -> server `{id, result}`. UXP panel sends `{hello: "uxp"}` first.
- Connections with an `http*` Origin are rejected (no website may pose as the panel).

## Gotchas
- After changing the server or panel, copy `claude-mcp/` to `%APPDATA%\Adobe\CEP\extensions\claude-mcp` (or rerun `install.ps1`), reopen the panel, and restart the MCP clients: running copies keep the old code.
- No system Python; use `uv` (`%USERPROFILE%\.local\bin\uv.exe`).
- Unsigned CEP panels need `HKCU\Software\Adobe\CSXS.10/11/12` `PlayerDebugMode=1` (installer sets it).
- CEP manifest must stay valid XML; a broken manifest hides the panel silently (see `%TEMP%\CEP*PHXS*.log`, or run `diag.ps1`).
