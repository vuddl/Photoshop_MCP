# /// script
# requires-python = ">=3.11"
# dependencies = ["mcp>=2", "pywin32", "websockets>=14"]
# ///
# Runs the JSX tool library against real Photoshop (COM; no panel needed).
#   uv run --script test_tools.py             -> list tools + check every library file compiles
#   uv run --script test_tools.py name '{json}' -> call one tool
import asyncio, json, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "claude-mcp", "server"))
import photoshop_mcp as p
p.PORT = 18765  # never relay to a live server
p.PORT_FILE = os.path.join(os.path.dirname(__file__), "no_such_port_file")


async def call(name, args):
    res = await p.mcp.call_tool(name, args)
    return "".join(getattr(c, "text", "") for c in res.content)


async def main():
    if len(sys.argv) > 1:
        print(await call(sys.argv[1], json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}))
        return
    tools = await p.mcp.list_tools()
    lib = [t for t in tools if t.name not in ("run_jsx", "run_uxp", "preview")]
    print(len(lib), "library tools")
    names = [t.name for t in lib]
    assert len(names) == len(set(names)), "duplicate tool names"
    for t in lib:
        assert t.description, f"{t.name}: no description"
    # every file must compile and define its functions (no tool runs)
    common = open(os.path.join(p.JSX_DIR, "common.jsx"), encoding="utf-8").read()
    for f in sorted(os.listdir(p.JSX_DIR)):
        if f.endswith(".jsx") and f != "common.jsx":
            src = open(os.path.join(p.JSX_DIR, f), encoding="utf-8").read()
            fns = [t["fn"] for t in p._parse_jsx(src)]
            check = " && ".join(f"typeof {n} === 'function'" for n in fns) or "true"
            r = await p._exec("cep", f"{common}\n{src}\n({check}) ? 'ok' : 'missing';", "Test")
            print(f"{f}: {len(fns)} tools, compile {r}")
            assert r == "ok", f
    print("all ok")


asyncio.run(main())
