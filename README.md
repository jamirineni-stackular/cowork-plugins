# Cowork Plugins

Personal MCP server marketplace by Jay Amirineni.

## Packages

| Package | Description | Install |
|---------|-------------|---------|
| [@jamirineni-stackular/mcp-adb-tools](./packages/mcp-adb-tools) | Android Debug Bridge tools | `npx @jamirineni-stackular/mcp-adb-tools` |
| [@jamirineni-stackular/mcp-yopmail-tools](./packages/mcp-yopmail-tools) | Disposable YOPmail email tools | `npx @jamirineni-stackular/mcp-yopmail-tools` |

## Usage with Claude Desktop

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "adb-tools": {
      "command": "npx",
      "args": ["--yes", "@jamirineni-stackular/mcp-adb-tools@latest"]
    },
    "yopmail-tools": {
      "command": "npx",
      "args": ["--yes", "@jamirineni-stackular/mcp-yopmail-tools@latest"]
    }
  }
}
```

## Usage with Claude Code

```bash
claude mcp add adb-tools -- npx --yes @jamirineni-stackular/mcp-adb-tools@latest
claude mcp add yopmail-tools -- npx --yes @jamirineni-stackular/mcp-yopmail-tools@latest
```
