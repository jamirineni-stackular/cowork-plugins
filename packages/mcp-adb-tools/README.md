# @jamirineni-stackular/mcp-adb-tools

MCP server for Android Debug Bridge (ADB) — manage Android devices and emulators from Claude.

## Install

```bash
npx @jamirineni-stackular/mcp-adb-tools
```

## Requirements

- Node.js >= 18
- ADB installed and on PATH (or set `ADB_PATH` env var)

## Tools

- **list_devices** — List connected devices/emulators
- **device_info** — Get model, OS version, screen size
- **shell** — Run ADB shell commands
- **logcat** / **logcat_clear** — Capture/clear logs
- **install_apk** / **uninstall_app** — Manage apps
- **list_packages** — List installed packages
- **push_file** / **pull_file** — Transfer files
- **screenshot** — Capture screen
- **screen_record_start** — Record screen
- **forward_port** / **reverse_port** — Port forwarding
- **input_text** / **input_keyevent** — Device input
- **start_activity** / **force_stop** — App lifecycle

## Claude Desktop Config

```json
{
  "mcpServers": {
    "adb-tools": {
      "command": "npx",
      "args": ["--yes", "@jamirineni-stackular/mcp-adb-tools@latest"],
      "env": { "ADB_PATH": "adb" }
    }
  }
}
```
