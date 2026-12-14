# /// script
# requires-python = ">=3.11"
# dependencies = ["mcp>=2", "pywin32", "websockets>=14"]
# ///
"""Local MCP server for Photoshop.

Commands go through the "Claude MCP" panel inside Photoshop (WebSocket bridge, shown live
in the panel). If the panel is not open, they fall back to Photoshop's COM API.
"""
import asyncio
import itertools
import json
import os
import tempfile

import pythoncom
import win32com.client
from mcp.server.mcpserver import Image, MCPServer
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

PORT = 8765
mcp = MCPServer("photoshop")
_panels: dict[str, object] = {}  # "cep" / "uxp" -> websocket of that open panel
_pending: dict[int, asyncio.Future] = {}
_ids = itertools.count(1)


async def _panel_handler(ws):
    # Only the Photoshop panels may connect, never a website open in a browser.
    if (ws.request.headers.get("Origin") or "").startswith("http"):
        await ws.close(1008, "origin not allowed")
        return
    kind = "cep"  # the CEP panel sends no hello
    _panels[kind] = ws
    try:
        async for msg in ws:
            m = json.loads(msg)
            if "hello" in m:  # the UXP panel introduces itself
                if _panels.get(kind) is ws:
                    del _panels[kind]
                kind = str(m["hello"])
                _panels[kind] = ws
                continue
            fut = _pending.pop(m.get("id"), None)
            if fut and not fut.done():
                fut.set_result(str(m.get("result")))
    except ConnectionClosed:  # panel closed or Photoshop quit: normal, not an error
        pass
    finally:
        if _panels.get(kind) is ws:
            del _panels[kind]


async def _send(ws, code: str) -> str:
    i = next(_ids)
    fut = asyncio.get_running_loop().create_future()
    _pending[i] = fut
    try:
        await ws.send(json.dumps({"id": i, "code": code}))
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


@mcp.tool()
async def run_jsx(code: str) -> str:
    """Run ExtendScript (Photoshop JavaScript, ES3: no let/const/arrow/JSON in old versions)
    inside Photoshop. Returns the value of the last expression as a string.
    Example: 'app.activeDocument.name + " " + app.activeDocument.width'."""
    ws = _panels.get("cep")
    if ws is None:
        return await asyncio.to_thread(_com, code)
    return await _send(ws, code)


@mcp.tool()
async def run_uxp(code: str) -> str:
    """Run modern JavaScript in the Photoshop UXP API (needs Photoshop 2023+ with the
    "Claude MCP" UXP panel open). The code is the body of an async function run inside
    executeAsModal, with `ps` = require("photoshop"), `batchPlay` and `uxp` in scope.
    Use `return` for the result; objects come back as JSON.
    Example: 'return ps.app.activeDocument.layers.map(l => l.name)'."""
    ws = _panels.get("uxp")
    if ws is None:
        return "ERROR: the UXP panel is not open (Plugins > Claude MCP, Photoshop 2023+). Use run_jsx instead."
    return await _send(ws, code)


@mcp.tool()
async def preview(max_size: int = 1024) -> Image | str:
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
    res = await run_jsx(jsx)
    if res != "ok":
        return res
    with open(path, "rb") as f:
        return Image(data=f.read(), format="png")


async def main():
    try:
        server = await serve(_panel_handler, "127.0.0.1", PORT)
    except OSError:  # port taken (e.g. a second Claude window): this instance uses COM only
        server = None
    try:
        await mcp.run_stdio_async()
    finally:
        if server:
            server.close()


if __name__ == "__main__":
    asyncio.run(main())
