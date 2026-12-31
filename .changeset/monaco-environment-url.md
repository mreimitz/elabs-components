---
"@elabs-ai/components-editor": minor
---

Add the opt-in `@elabs-ai/components-editor/monaco-environment-url` import, which starts Monaco's web workers in Next.js and webpack apps (`./monaco-environment` stays the Vite one). An app that already sets `MonacoEnvironment.getWorker` or `getWorkerUrl` keeps its own.
