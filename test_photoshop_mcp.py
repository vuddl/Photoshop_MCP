# /// script
# requires-python = ">=3.11"
# dependencies = ["mcp>=2", "pywin32", "websockets>=14"]
# ///
# Self-check: 1) bridge routes commands to a fake panel, 2) without a panel it uses real Photoshop via COM.
import asyncio, json, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "claude-mcp", "server"))
import photoshop_mcp as p
p.PORT = 18765  # the live server may already hold 8765
from websockets.asyncio.client import connect
from websockets.asyncio.server import serve


async def fake_panel(origin=None, kind=None):
    async with connect(f"ws://127.0.0.1:{p.PORT}", origin=origin) as ws:
        if kind:
            await ws.send(json.dumps({"hello": kind}))
        async for msg in ws:
            m = json.loads(msg)
            await ws.send(json.dumps({"id": m["id"], "result": f"{kind or 'cep'}:" + m["code"]}))


async def main():
    server = await serve(p._panel_handler, "127.0.0.1", p.PORT)

    # a website must not be able to pose as the panel
    bad = asyncio.create_task(fake_panel(origin="http://evil.example"))
    await asyncio.sleep(0.5)
    assert not p._panels
    bad.cancel()

    assert (await p.run_uxp("return 1")).startswith("ERROR"), "run_uxp without panel must error"
    cep = asyncio.create_task(fake_panel())
    uxp = asyncio.create_task(fake_panel(kind="uxp"))
    await asyncio.sleep(0.5)
    assert set(p._panels) == {"cep", "uxp"}, p._panels
    assert await p.run_jsx("1+1") == "cep:1+1"
    assert await p.run_uxp("return 2") == "uxp:return 2"
    cep.cancel(); uxp.cancel()
    await asyncio.sleep(0.5)
    assert not p._panels, "panel disconnect not detected"

    # COM fallback against real Photoshop
    print("version:", await p.run_jsx("app.version"))
    assert await p.run_jsx("app.documents.add(200, 100, 72, 'mcp_test'); app.activeDocument.name") == "mcp_test"
    img = await p.preview(64)
    assert not isinstance(img, str), img
    assert img.data[:4] == b"\x89PNG"
    assert (await p.run_jsx("bad syntax (((")).startswith("ERROR")
    await p.run_jsx("app.activeDocument.close(SaveOptions.DONOTSAVECHANGES); 'closed'")
    server.close()
    print("all ok")


asyncio.run(main())
