---
"@elabs-ai/components-cli": minor
---

The MCP server (`brand-ui mcp` and the hosted one) now speaks protocol revisions `2025-11-25` and `2026-07-28` in addition to the earlier ones. A client of the new revision connects with `server/discover`, without the `initialize` handshake.
