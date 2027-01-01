---
"@elabs-ai/components-tokens": patch
"@elabs-ai/components-ui": patch
"@elabs-ai/components-ai": patch
---

`ThemeProvider` no longer crashes where browser storage is blocked, `SidebarMenuSkeleton` renders the same width on server and client, and `PromptInput` now calls `onError` once per reason, also when only part of a batch is rejected, without leaking blob URLs under StrictMode.
