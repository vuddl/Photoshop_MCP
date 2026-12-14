# /// script
# requires-python = ">=3.11"
# dependencies = ["mcp>=2", "pywin32", "websockets>=14"]
# ///
"""Local MCP server for Photoshop.

Commands go through the "Claude MCP" panel inside Photoshop (WebSocket bridge, shown live
in the panel). If the panel is not open, they fall back to Photoshop's COM API.
Several agents (Claude Code, Claude Desktop, Codex, ...) each start their own copy of this
server; the first one owns the port and the others relay their calls through it, so every
agent shows up in the same panel, which also lists the connected agents.
The port is 8765 unless the panel saved another one in ~/.photoshop_mcp_port.
"""
import asyncio
import itertools
import json
import os
import tempfile

import pythoncom
import win32com.client
from mcp.server.mcpserver import Context, Image, MCPServer
from mcp_types import NotificationParams
from websockets.asyncio.client import connect
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

PORT = 8765  # default; the panel can save another in PORT_FILE
PORT_FILE = os.path.expanduser("~/.photoshop_mcp_port")
mcp = MCPServer("photoshop")
_panels: dict[str, object] = {}  # "cep" / "uxp" -> websocket of that open panel
_pending: dict[int, asyncio.Future] = {}
_ids = itertools.count(1)
_server = None  # the WebSocket server, when this copy owns the port
_bound = 0  # the port _server listens on
_me = "AI"  # this copy's agent, known once its client initializes
_agents: dict[object, str] = {}  # owner only: websocket of another copy -> its agent


def _port() -> int:
    try:
        with open(PORT_FILE) as f:
            p = int(f.read().strip())
        return p if 1024 <= p <= 65535 else PORT
    except (OSError, ValueError):
        return PORT


async def _broadcast():
    """Tell the open panels which agents are connected."""
    msg = json.dumps({"agents": sorted([_me, *_agents.values()])})
    for ws in list(_panels.values()):
        try:
            await ws.send(msg)
        except Exception:  # panel just closed; its handler cleans up
            pass


async def _panel_handler(ws):
    # Only the Photoshop panels may connect, never a website open in a browser.
    if (ws.request.headers.get("Origin") or "").startswith("http"):
        await ws.close(1008, "origin not allowed")
        return
    if ws.request.path == "/relay":  # another copy of this server forwarding one call
        await ws.send("ready")
        m = json.loads(await ws.recv())
        await ws.send(await _exec(m["kind"], m["code"], m.get("client") or "AI"))
        return
    if ws.request.path == "/agent":  # another copy staying connected so the panel lists it
        await ws.send("ready")
        try:
            async for name in ws:
                _agents[ws] = str(name)[:40]
                await _broadcast()
        except ConnectionClosed:
            pass
        finally:
            _agents.pop(ws, None)
            await _broadcast()
        return
    kind = "cep"  # the CEP panel sends no hello
    _panels[kind] = ws
    try:
        await _broadcast()
        async for msg in ws:
            m = json.loads(msg)
            if "hello" in m:  # the UXP panel introduces itself
                if _panels.get(kind) is ws:
                    del _panels[kind]
                kind = str(m["hello"])
                _panels[kind] = ws
                await _broadcast()
                continue
            fut = _pending.pop(m.get("id"), None)
            if fut and not fut.done():
                fut.set_result(str(m.get("result")))
    except ConnectionClosed:  # panel closed or Photoshop quit: normal, not an error
        pass
    finally:
        if _panels.get(kind) is ws:
            del _panels[kind]


async def _send(ws, code: str, client: str) -> str:
    i = next(_ids)
    fut = asyncio.get_running_loop().create_future()
    _pending[i] = fut
    try:
        await ws.send(json.dumps({"id": i, "code": code, "client": client}))
        return await asyncio.wait_for(fut, 300)
    except Exception as e:  # panel closed mid-call or timed out
        return f"ERROR: panel: {e!r}"
    finally:
        _pending.pop(i, None)


def _com(code: str) -> str:
    pythoncom.CoInitialize()  # runs on a worker thread; COM needs init per thread
    try:
        return str(win32com.client.Dispatch("Photoshop.Application").DoJavaScript(code))
    except Exception as e:  # surface Photoshop's error text to the model instead of crashing
        return f"ERROR: {e}"


async def _relay(kind: str, code: str, client: str) -> str | None:
    """Hand the call to the copy that owns the port. None if there is no such copy."""
    try:
        ws = await connect(f"ws://127.0.0.1:{_port()}/relay", open_timeout=3, max_size=None)
    except Exception:
        return None
    async with ws:
        if not await _ready(ws):
            return None
        try:
            await ws.send(json.dumps({"kind": kind, "code": code, "client": client}))
            return str(await asyncio.wait_for(ws.recv(), 310))
        except Exception as e:  # sent already: never re-run it here, it may have run
            return f"ERROR: relay: {e!r}"


async def _exec(kind: str, code: str, client: str) -> str:
    if _server is None:
        res = await _relay(kind, code, client)
        if res is not None:
            return res
    ws = _panels.get(kind)
    if ws is not None:
        return await _send(ws, code, client)
    if kind == "cep":
        return await asyncio.to_thread(_com, code)
    return "ERROR: the UXP panel is not open (Plugins > Claude MCP, Photoshop 2023+). Use run_jsx instead."


def _client(ctx: Context) -> str:
    try:
        n = ctx.session.client_params.client_info.name.lower()
    except Exception:
        return "AI"
    if "codex" in n:
        return "Codex"
    if "claude-code" in n or n == "claude code":
        return "Claude Code"
    return "Claude" if "claude" in n else n


@mcp.tool()
async def run_jsx(code: str, ctx: Context) -> str:
    """Run ExtendScript (Photoshop JavaScript, ES3: no let/const/arrow/JSON in old versions)
    inside Photoshop. Returns the value of the last expression as a string.
    Example: 'app.activeDocument.name + " " + app.activeDocument.width'."""
    return await _exec("cep", code, _client(ctx))


@mcp.tool()
async def run_uxp(code: str, ctx: Context) -> str:
    """Run modern JavaScript in the Photoshop UXP API (needs Photoshop 2023+ with the
    "Claude MCP" UXP panel open). The code is the body of an async function run inside
    executeAsModal, with `ps` = require("photoshop"), `batchPlay` and `uxp` in scope.
    Use `return` for the result; objects come back as JSON.
    Example: 'return ps.app.activeDocument.layers.map(l => l.name)'."""
    return await _exec("uxp", code, _client(ctx))


@mcp.tool()
async def preview(ctx: Context, max_size: int = 1024) -> Image | str:
    """Return a PNG snapshot of the active document (flattened copy, longest side <= max_size)."""
    path = os.path.join(tempfile.gettempdir(), "ps_mcp_preview.png").replace("\\", "/")
    jsx = f"""
    var d = app.activeDocument.duplicate("mcp_preview", true);
    var w = d.width.as("px"), h = d.height.as("px"), m = {int(max_size)};
    if (Math.max(w, h) > m) d.resizeImage(UnitValue(w * m / Math.max(w, h), "px"), UnitValue(h * m / Math.max(w, h), "px"));
    d.saveAs(new File("{path}"), new PNGSaveOptions(), true);
    d.close(SaveOptions.DONOTSAVECHANGES);
    "ok";
    """
    res = await _exec("cep", jsx, _client(ctx))
    if res != "ok":
        return res
    with open(path, "rb") as f:
        return Image(data=f.read(), format="png")


async def _ready(ws) -> bool:
    """True if the port owner speaks this protocol (an old version never says "ready")."""
    try:
        return await asyncio.wait_for(ws.recv(), 3) == "ready"
    except Exception:
        return False


async def _hold_port():
    """Own the port when free (the next copy takes over within seconds when the owner quits);
    otherwise stay connected to the owner so the panel lists this agent."""
    global _server, _bound
    link, link_port, sent, skip_until = None, 0, None, 0.0
    loop = asyncio.get_running_loop()
    while True:
        port = _port()
        if _server is not None and _bound != port:  # port changed in the panel: move there
            _server.close()
            _server = None
        if _server is None:
            try:
                _server = await serve(_panel_handler, "127.0.0.1", port, max_size=None)
                _bound = port
                if link:
                    await link.close()
                    link = None
            except OSError:  # another copy owns it
                pass
        if _server is None and loop.time() >= skip_until:
            try:
                if link is None or link.close_code is not None or link_port != port:
                    if link:
                        await link.close()
                    link, link_port, sent = await connect(f"ws://127.0.0.1:{port}/agent", open_timeout=2), port, None
                    if not await _ready(link):
                        await link.close()
                        link, skip_until = None, loop.time() + 60  # old owner: retry later
                if link and sent != _me:
                    await link.send(_me)
                    sent = _me
            except Exception:  # owner gone or port changing: retry next round
                link = None
        await asyncio.sleep(2)


async def _on_initialized(ctx, _params):
    global _me
    _me = _client(ctx)
    if _server is not None:
        await _broadcast()


mcp._lowlevel_server.add_notification_handler("notifications/initialized", NotificationParams, _on_initialized)


async def main():
    keeper = asyncio.create_task(_hold_port())
    try:
        await mcp.run_stdio_async()
    finally:
        keeper.cancel()
        if _server:
            _server.close()


if __name__ == "__main__":
    asyncio.run(main())
