---
"@elabs-ai/components-tokens": patch
"@elabs-ai/components-ui": patch
"@elabs-ai/components-ai": patch
---

`ThemeProvider` no longer crashes where browser storage is blocked, `SidebarMenuSkeleton` renders the same width on server and client, and `PromptInput` now calls `onError` once per reason, also when only part of a batch is rejected, without leaking blob URLs under StrictMode. One batch can therefore produce several `onError` calls, and a call no longer means the whole batch was dropped; the two messages now read “Files of an unsupported type were not added.” and “Files over the maximum size were not added.”
