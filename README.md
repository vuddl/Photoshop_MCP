# Photoshop MCP

MCP server chạy local để Claude (Desktop / Code) và Codex điều khiển Photoshop trên Windows, kèm panel trong Photoshop hiển thị trạng thái kết nối và nhật ký lệnh.

## Cài đặt

Cần [uv](https://docs.astral.sh/uv/) (`powershell -ExecutionPolicy Bypass -c "irm https://astral.sh/uv/install.ps1 | iex"`).

1. Tải repo, bấm đúp **`Cai dat.bat`**.
2. Khởi động lại Photoshop và Claude / Codex.
3. Mở panel:
   - Photoshop 2021 – 2023.2: **Window > Extensions (legacy) > Photoshop MCP** (CEP)
   - Photoshop 23.3+: **Plugins > Photoshop MCP** (UXP)

Bộ cài luôn cài panel CEP + server, cài thêm panel UXP nếu có Photoshop 23.3+, và đăng ký server `photoshop` cho Claude Desktop, Claude Code, Codex (client nào có trên máy). Trong panel CEP có thể cấu hình lại từng client.

## Tools

| Tool | Việc |
|------|------|
| `run_jsx(code)` | Chạy ExtendScript trong Photoshop (qua panel CEP, hoặc COM nếu panel đóng) |
| `run_uxp(code)` | Chạy JavaScript UXP (`ps`, `batchPlay`, `uxp`) — cần panel UXP, Photoshop 23.3+ |
| `preview(max_size)` | Ảnh PNG của file đang mở |

## Cấu trúc

- `claude-mcp/` — panel CEP + `server/photoshop_mcp.py` (MCP server, WebSocket `127.0.0.1:8765`)
- `claude-mcp-uxp/` — panel UXP
- `install.ps1`, `Cai dat.bat` — bộ cài
- `test_photoshop_mcp.py` — tự kiểm tra (`uv run --script test_photoshop_mcp.py`, cần Photoshop)
- `diag.ps1` — chẩn đoán khi panel không hiện

## Lưu ý

- Bộ cài bật `PlayerDebugMode` (HKCU) để Photoshop nạp panel CEP chưa ký; khoá này cho phép mọi panel chưa ký.
- `run_jsx` / `run_uxp` chạy mọi code trong Photoshop, chỉ kết nối với client bạn tin.
- Mỗi lúc chỉ một client hiện lên panel; client thứ hai vẫn điều khiển qua COM.
- Panel UXP chưa được thử trên Photoshop 23.3+ thật.
