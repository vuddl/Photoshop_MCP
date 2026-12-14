# /// script
# requires-python = ">=3.11"
# dependencies = ["mcp>=2", "pywin32", "websockets>=14"]
# ///
# Self-check: 1) bridge routes commands to a fake panel, 2) without a panel it uses real Photoshop via COM.
import asyncio, json, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "claude-mcp", "server"))
import photoshop_mcp as p
p.PORT = 18765  # the live server may already hold 8765
p.PORT_FILE = os.path.join(os.path.dirname(__file__), "no_such_port_file")
from websockets.asyncio.client import connect
from websockets.asyncio.server import serve


async def fake_panel(origin=None, kind=None):
    async with connect(f"ws://127.0.0.1:{p.PORT}", origin=origin) as ws:
        if kind:
            await ws.send(json.dumps({"hello": kind}))
        async for msg in ws:
            m = json.loads(msg)
            if "agents" in m:
                agents.append([a["name"] for a in m["agents"]])
                continue
            seen.append(m.get("client"))
            await ws.send(json.dumps({"id": m["id"], "result": f"{kind or 'cep'}:" + m["code"]}))


seen, agents = [], []
jsx = lambda code: p._exec("cep", code, "Test")
uxp_ = lambda code: p._exec("uxp", code, "Test")


async def main():
    server = p._server = await serve(p._panel_handler, "127.0.0.1", p.PORT)

    # a website must not be able to pose as the panel
    bad = asyncio.create_task(fake_panel(origin="http://evil.example"))
    await asyncio.sleep(0.5)
    assert not p._panels
    bad.cancel()

    assert (await uxp_("return 1")).startswith("ERROR"), "run_uxp without panel must error"
    cep = asyncio.create_task(fake_panel())
    uxp = asyncio.create_task(fake_panel(kind="uxp"))
    await asyncio.sleep(0.5)
    assert set(p._panels) == {"cep", "uxp"}, p._panels
    assert await jsx("1+1") == "cep:1+1"
    assert await uxp_("return 2") == "uxp:return 2"
    # a second agent (another server copy) relays through the port owner, with its name
    assert await p._relay("cep", "3+3", "Codex") == "cep:3+3"
    assert seen[-1] == "Codex", seen
    # another copy staying connected shows up in the panel list, and leaves it on exit
    async with connect(f"ws://127.0.0.1:{p.PORT}/agent") as link:
        assert await link.recv() == "ready"
        await link.send(json.dumps({"name": "Codex", "pid": 1, "since": "12:00"}))
        await asyncio.sleep(0.3)
        assert agents[-1] == ["AI", "Codex"], agents
    await asyncio.sleep(0.3)
    assert agents[-1] == ["AI"], agents
    # an owner that does not speak the relay protocol (old version) is skipped fast
    old = await serve(lambda ws: asyncio.sleep(30), "127.0.0.1", p.PORT + 1)
    p.PORT += 1
    assert await p._relay("cep", "1", "Codex") is None
    p.PORT -= 1; old.close()
    cep.cancel(); uxp.cancel()
    await asyncio.sleep(0.5)
    assert not p._panels, "panel disconnect not detected"

    # COM fallback against real Photoshop
    print("version:", await jsx("app.version"))
    assert await jsx("app.documents.add(200, 100, 72, 'mcp_test'); app.activeDocument.name") == "mcp_test"
    img = await p.preview(None, 64)
    assert not isinstance(img, str), img
    assert img.data[:4] == b"\x89PNG"
    assert (await jsx("bad syntax (((")).startswith("ERROR")
    await jsx("app.activeDocument.close(SaveOptions.DONOTSAVECHANGES); 'closed'")
    server.close()
    print("all ok")


asyncio.run(main())
