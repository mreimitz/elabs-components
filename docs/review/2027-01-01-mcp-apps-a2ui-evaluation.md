# MCP Apps and public A2UI — evaluation for a decision

Date: 2027-01-01 · Subject: the generative-UI surface in `@elabs-ai/components-ai` (`main` @ 29ce40d9) against Google's public A2UI specification, and whether an MCP Apps frame belongs in this library · Roadmap item: RM-259.

This note proposes and does not decide. It contains no code, and nothing in it has been prototyped: every size is an estimate from reading.

**Three findings change the question as it was asked:**

1. **Public A2UI is at 1.0, not 0.9.** Version 1.0 was announced as the first stable release on 11 November 2026. The project lists 0.9 and 0.9.1 as "previous". This note compares against 1.0 and says where 0.9 differs.
2. **The local format shares a name with public A2UI, but not a wire format.** No valid document in one is valid in the other. The local version stamp (`"a2ui": "1"`) is easy to misread as public 1.0.
3. **Ready-made React renderers for MCP Apps exist**, including one in the AI SDK's React package, whose message types this library already renders.

## 0. Terms and method

| Term       | Meaning here                                                                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A2UI       | A JSON format in which an agent describes a screen as data. The app draws it with its own components. No code crosses the wire.                              |
| Surface    | One such agent-described screen.                                                                                                                             |
| Catalog    | The list of components an agent may name, with the properties each accepts.                                                                                  |
| MCP        | Model Context Protocol: how an AI application (the **host**) talks to a **server** that offers tools and resources.                                          |
| MCP Apps   | An MCP extension. A server supplies an HTML page, addressed by a `ui://` link, and the host shows it in an isolated frame.                                   |
| Sandbox    | Browser restrictions on a frame (`<iframe>`) that keep its page away from the page around it.                                                                |
| CSP        | Content Security Policy: a browser rule listing which network addresses a page may load from or connect to.                                                  |
| Bridge     | The message exchange between host page and frame: JSON-RPC (numbered requests and replies in JSON) over the browser's `postMessage`.                         |
| D3, D5, D6 | Decisions in [`docs/DECISIONS.md`](../DECISIONS.md): which package, presentation layer only, and the AI SDK as types only.                                   |
| S / M / L  | S: documentation or a few lines in existing files. M: one new module in one package, with tests, stories and docs. L: a new engine, or work across packages. |

The specifications were read from their own repositories and sites on 2027-01-01 (§6). The local shape was read from source.

### Claims checked

| Claim in the library review                                      | Result                                                                                                                                                                                                                    |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MCP Apps became the first official MCP extension in January 2026 | **Confirmed.** The MCP blog, 26 January 2026: "MCP Apps is now live as the first official MCP extension" [M3]. The specification's status is "Stable (2026-01-26)" [M1].                                                  |
| Supported by the major hosts                                     | **Confirmed as listed, not tested.** The official support matrix ticks Claude (web and desktop), ChatGPT, VS Code GitHub Copilot, Microsoft 365 Copilot, Goose and Cursor [M4]. The page says the community maintains it. |
| assistant-ui ships a renderer                                    | **Confirmed** from its own documentation: `McpAppRenderer` [R1].                                                                                                                                                          |
| A2UI reached 0.9 in April 2026                                   | **Confirmed, and out of date.** Google's announcement is dated 17 April 2026 [A6]. Version 1.0 followed on 11 November 2026 [A5], and the project's version file marks 1.0 "current" [A1].                                |
| Nothing in this repository matches MCP Apps                      | **Confirmed** by search: no `ui://`, `McpApp` or `AppRenderer` in package source.                                                                                                                                         |

## 1. Local shape versus public A2UI

### What the local implementation is

The agent emits **one JSON document**: a version, an optional title and a nested tree.

```json
{
  "a2ui": "1",
  "root": {
    "type": "Button",
    "children": ["Approve"],
    "on": { "click": { "name": "approve", "payload": { "id": 7 } } }
  }
}
```

- **Types and version:** [`core/spec.ts`](../../packages/ai/src/a2ui/core/spec.ts), version at line 19, action at 44–49, node at 52–66, document at 71–78.
- **Validator:** [`core/validate.ts`](../../packages/ai/src/a2ui/core/validate.ts), `validateA2uiSurface` at 451–489. It never repairs. Each problem carries a path and one of eleven codes (`spec.ts` 173–184).
- **Renderer:** [`a2ui-surface.tsx`](../../packages/ai/src/a2ui/a2ui-surface.tsx). `A2uiSurface` takes the document as an object or as growing text, and sends user events to the host's `onAction`.
- **Catalog:** [`catalog.source.json`](../../packages/ai/src/a2ui/catalog.source.json) names 71 types: 2 drawn by the renderer, 62 from `ui`, 6 from `charts` and 1 from `data`. `ai` binds the first 64. An app merges the rest with `createA2uiCatalog` ([`ui-catalog.tsx`](../../packages/ai/src/a2ui/ui-catalog.tsx) 186–203).
- **Command line and MCP server:** `brand-ui a2ui catalog | schema | validate | example` runs a bundle of the same validator ([`packages/cli/lib/a2ui.mjs`](../../packages/cli/lib/a2ui.mjs)). This repository's own MCP server exposes the same verbs as a tool named `a2ui` ([`mcp.mjs`](../../packages/cli/lib/mcp.mjs) 234).

The same button in public 1.0 is a message that creates a surface holding a flat list:

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "s1",
    "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
    "components": [
      {
        "id": "root",
        "component": "Button",
        "child": "label",
        "action": { "event": { "name": "approve", "context": { "id": 7 } } }
      },
      { "id": "label", "component": "Text", "text": "Approve" }
    ]
  }
}
```

### The diff

Public facts are from the 1.0 protocol [A2], its evolution guide [A3] and the 0.9 protocol [A4].

| Aspect                               | Local (`"a2ui": "1"`)                                                                                                                                                                               | Public A2UI 1.0                                                                                                                                                                                     | Where 0.9 differs                                                                | Gap                                                                                 |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **Envelope**                         | One document: `a2ui`, `title?`, `root`.                                                                                                                                                             | A sequence of messages, each with `version` and one of six keys: `createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`, `callRendererFunction`, `agentFunctionResponse`.          | Four message types. A surface cannot be created with its content in one message. | Structural                                                                          |
| **Surface identity**                 | None. One component shows one document.                                                                                                                                                             | `surfaceId`, unique among active surfaces. Messages address it.                                                                                                                                     | Same.                                                                            | Structural                                                                          |
| **Component model**                  | Nested tree. A node is text or `{ type, id?, props?, children?, on? }`. `id` is optional.                                                                                                           | Flat list. `id` is required and parents refer to children by it. Properties sit beside `component`, and one component has the id `root`.                                                            | Same model.                                                                      | Mechanical to convert                                                               |
| **Text**                             | A plain string among the children.                                                                                                                                                                  | A `Text` component. It accepts simple Markdown, which is how 1.0 writes headings.                                                                                                                   | Headings are a `variant` (`h1`–`h5`).                                            | Convertible, heading text needs parsing                                             |
| **Components offered**               | 71 library types, fine-grained (`CardHeader`, `SelectItem`), plus charts and a data grid.                                                                                                           | Basic catalog of 18: Text, Image, Icon, Video, AudioPlayer, Row, Column, List, Card, Tabs, Divider, Modal, Button, CheckBox, TextField, DateTimeInput, ChoicePicker, Slider. Others may be defined. | Same 18.                                                                         | Partial. No local entry for Image, Icon, Video, AudioPlayer, Modal or DateTimeInput |
| **Data binding**                     | None. Values are literal.                                                                                                                                                                           | Each surface has a data model. A property can be `{ "@path": "/user/name" }`, and a list can repeat a template over an array.                                                                       | Written `{ "path": … }`.                                                         | **Largest gap**                                                                     |
| **Form input**                       | Inputs hold their own state. The host hears each change through `onAction` and collects the values itself.                                                                                          | Inputs write to the data model as the user types. A later action sends the values it points to.                                                                                                     | Same.                                                                            | **Largest gap**                                                                     |
| **Logic and checks**                 | None.                                                                                                                                                                                               | Named functions (14 in the basic catalog, such as `required`, `formatDate`, `openUrl`), and `@checks` that show errors and disable buttons.                                                         | Same idea, `checks` without the prefix, plain true/false results.                | Missing                                                                             |
| **Actions**                          | `on.<event>` → `{ name, payload? }`, several events per node. Chart types add `datapointClick` and `selectionIntent`.                                                                               | An `action` property: `{ event: { name, context } }`, or a local function call. The message back adds `surfaceId`, `sourceComponentId` and `timestamp`.                                             | No `userMessage`.                                                                | Click converts. Local `change` and chart events have no direct equivalent           |
| **Function calls, agent ↔ renderer** | None.                                                                                                                                                                                               | Both directions, with permission rules in the catalog.                                                                                                                                              | Not available.                                                                   | Missing. Partly a runtime concern (D5)                                              |
| **Streaming**                        | The text of the one document grows. Brackets are closed ([`complete-json.ts`](../../packages/ai/src/a2ui/core/complete-json.ts) 14–66), unfinished nodes are hidden, and the last good frame stays. | Whole messages arrive in order and change parts of a live surface. Missing references are expected and get placeholders.                                                                            | Same.                                                                            | Different model. Local cannot update part of a finished surface                     |
| **When invalid**                     | Once finished, all or nothing: an alert and `onError` (`a2ui-surface.tsx` 219–224, 303–310).                                                                                                        | Error messages go back to the agent. Valid parts may still show.                                                                                                                                    | Same idea.                                                                       | Policy difference                                                                   |
| **Catalog negotiation**              | None on the wire. An agent reads the catalog from the command line, the MCP tool or the published schema.                                                                                           | `supportedCatalogIds` and optional inline catalogs travel in transport metadata. 1.0 can mix catalogs in one surface.                                                                               | One catalog per surface, `catalogId` required.                                   | Missing. The local catalog has no public id                                         |
| **Accessibility**                    | Safe ARIA attributes on every library node (`spec.ts` 159–170).                                                                                                                                     | One `@accessibility` object: `label`, `description`, `live`, `hidden`.                                                                                                                              | `accessibility`, without `live` or `hidden`.                                     | Mostly converts                                                                     |
| **Styling**                          | Refused: no class or style.                                                                                                                                                                         | Left to the app. 1.0 removed the `theme` field.                                                                                                                                                     | `theme` allowed.                                                                 | **Agrees with 1.0**                                                                 |
| **Versioning**                       | Exact match with `"1"` (`validate.ts` 470–476).                                                                                                                                                     | `"1.0"` per message, a `protocolVersion` per catalog, and published migration guides.                                                                                                               | `"v0.9"`.                                                                        | Names collide, meanings differ                                                      |

**In short:** both formats hold the same principle, which is data rather than code, a closed catalog, and styling left to the app. The local format is a _snapshot_, good for showing a finished card. Public A2UI is a _live session_ with its own data, form state and logic. Converting a snapshot is modest work. Supporting the session is a new engine.

**A present-day cost.** The name says "A2UI" in the documentation, the command line and the MCP tool. An agent that knows the public format may emit it here. The validator then reports a missing `"a2ui": "1"` and a missing root. That is correct, but it does not explain that this is a different format. The official React package also exports a component called `A2uiSurface` [A7], so an app using both must rename one.

## 2. What an adapter would cost

ADR [0007](../ADR/0007-presentation-layer-scope-boundary.md) already allows this: a second message model is "absorbed by an adapter at the edge". Each option below targets 1.0. None should target 0.9, which the project lists as previous.

| Option                                           | What it gives                                                                                                                                                       | Size       | Files it would touch                                                                                                                                                                                                          |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Say what it is**                            | Documentation states that the local format is not public A2UI. The validator recognises a public message (`version` with `createSurface`, for example) and says so. | **S**      | `docs/DECISIONS.md` (D2), `.claude/rules/decisions.md`, `apps/docs/stories/Generative-UI-A2UI.mdx`, `skills/brand-ui/reference/agent-output.md`, `core/validate.ts` and its test, then `pnpm gen` for the command-line bundle |
| **B. One-way reader**                            | A pure function takes the 1.0 messages received so far and returns a local document for the existing renderer. Re-running it on each message gives visible updates. | **M**      | New module and test in `packages/ai/src/a2ui/core/`, `core/index.ts`, a story, docs and a changeset. Filling the component gaps also touches `catalog.source.json`, `ui-catalog.tsx` and generated files                      |
| **C. Full 1.0 renderer, written here**           | Live data, form state, functions, checks, mixed catalogs.                                                                                                           | **L**      | A new engine in `packages/ai/src/a2ui/`, bindings for 18 basic components, a second catalog format out of `packages/cli/scripts/gen-a2ui-catalog.mjs`, command-line and MCP verbs, a conformance suite                        |
| **D. Library components on the official engine** | The same scope, using `@a2ui/react` and `@a2ui/web_core` (Apache-2.0) for state and logic. This library supplies a catalog of bindings.                             | **M to L** | A new subpath or registry item, bindings, a catalog in the public format, two dependencies                                                                                                                                    |

**Option D's catch:** both packages are still numbered 0.x (`@a2ui/react` 0.17.3, `@a2ui/web_core` 0.19.1), although the protocol is 1.0. A registry item, which an app copies and owns, would keep that dependency out of the published packages.

**What option B cannot carry:**

- **Form values.** Without a data model, a submit action sends the values the agent first supplied, not what the user typed. Forms need C or D. The reader should refuse a bound input with a clear message, because a form that silently submits old values is worse than none.
- **Checks and most functions**, and function calls in either direction.
- **Catalog negotiation and mixed catalogs.** The app must tell the agent which catalog to use.
- **Components with no local entry**, until they are added: Image, Icon, Video, AudioPlayer, Modal, DateTimeInput.

**In the other direction** (local document to public messages), the tree flattens easily and text becomes `Text` components. Chart events, several events on one node and properties that hold nodes need a custom public catalog. Public naming rules also reject hyphens, so `aria-label` must become `@accessibility` and ids such as `order-card` must be renamed.

## 3. Does an MCP Apps frame fit the presentation-only boundary?

**Short answer:** the frame fits, the host does not. A component that is _given_ the page and _reports_ what the page asks for is presentation. A component that fetches the page, calls tools or decides permissions is a runtime, and D5 excludes it.

### What the specification asks of a host

From the stable specification [M1]:

| Obligation                                                                                                     | Kind                               | Who would own it here                                            |
| -------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------- |
| Show the page in a sandboxed frame (required)                                                                  | Rendering                          | Component                                                        |
| Size the frame from the page's size messages (required when the size is flexible)                              | Rendering                          | Component                                                        |
| Border, title, loading, error and text fallback. Make the boundary visible, because a page can imitate the app | Rendering                          | Component                                                        |
| Pass theme, locale and display mode to the page                                                                | Rendering                          | Component, from tokens                                           |
| Opening handshake, and no messages before the page reports ready (required)                                    | Bridge: in the browser, no network | **Judgement call**, below                                        |
| Validate messages and check where they came from                                                               | Bridge                             | Whoever owns the bridge                                          |
| Serve the sandbox page from a **different origin** (web address) than the app (required)                       | Hosting                            | App. A component cannot supply a second origin                   |
| Build and enforce the CSP from the declared domains (required). Undeclared domains must stay blocked           | Hosting and policy                 | App's sandbox page. The component only passes the declaration on |
| Fetch the `ui://` page with `resources/read` (required)                                                        | Transport                          | App                                                              |
| Forward the page's tool calls (optional), and reject tools not marked for app use (required)                   | Runtime and authorization          | App                                                              |
| Open links, post chat messages, update the model's context, ask for consent, log                               | Runtime policy                     | App, through callbacks                                           |
| Announce support to the server                                                                                 | Transport                          | App                                                              |

**The bridge is the grey area.** It makes no network or model call, which favours calling it rendering. It is also a protocol engine, which ADR 0007 names as out of scope, and it is security-sensitive. Two designs are defensible:

- **Bridge inside, every decision outside.** The component answers the handshake and size messages. Everything else becomes a callback, and a request without a callback is refused. This is easiest to use. It makes this library responsible for protocol updates and message security.
- **Bridge supplied by the app.** The component draws the frame and chrome, and the app attaches the official bridge. This is the strictest reading of D5, and leaves the component little to do.

The official SDK's bridge (`@modelcontextprotocol/ext-apps` 2.2.0, MIT) requires zod 4.2 or later and the MCP client package [M5]. `@elabs-ai/components-ai` depends on zod 3.24 or later within version 3, so taking the SDK as a dependency has a version conflict to settle.

**The specification is moving.** The draft [M2] no longer requires two nested frames. It accepts any framing that meets the security rules, and says the frame's document must come from a server the host controls. It also adds saved view state and tools offered by the page. The draft is not final, but a component that fixed the two-frame design into its public properties would age quickly.

### Where it would live

By D3, in **`@elabs-ai/components-ai`**: the page is part of a tool result in a conversation, beside `Tool` and `Artifact`. `viewer` is the other candidate, since it shows files the app did not write, but a viewer file does not call tools or post chat messages.

The existing `WebPreview` is not a shortcut. Its frame loads an address and can add the same-origin permission ([`web-preview.tsx`](../../packages/ai/src/web-preview.tsx) 191, 204–223). It has no CSP handling and no bridge. It also spreads caller properties after `sandbox`, so a caller can replace the sandbox value. That is acceptable for previewing trusted work and wrong for a page from an unknown server.

### What already exists

| Renderer                                                            | The app still supplies                                                     |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `MCPAppRenderer` in `@ai-sdk/react` [R2]                            | A sandbox address, a resource or a loader, and handlers with authorization |
| `McpAppRenderer` in `@assistant-ui/react` [R1]                      | A server route, which its documentation calls "the auth boundary"          |
| `@mcp-ui/client`, which the MCP site suggests to host builders [M6] | Not examined in detail                                                     |

Both renderers examined draw the line where the table above does: the component frames and bridges, and the app fetches and authorizes. D6 stops this library from importing `@ai-sdk/react`. **An app can**, and can place that renderer inside this library's `Tool` part today.

### How the two topics meet

A2UI 1.0 defines its own way to travel over MCP (`a2ui://` resources), drawn by the host without a frame. A tool may offer both forms. A host able to show either must show only one, and should prefer the A2UI form [A8]. A full 1.0 renderer would therefore avoid frames for those servers, but not for the many that offer only HTML. The two features do not replace each other.

## 4. Recommendations

One per topic. The maintainer decides.

### A2UI: clarify now, and build the reader only on demand — size S

Do option A. Keep the local format for snapshots. If a real consumer has an agent that emits public A2UI, choose by need: option B (M) for display-only screens, option D (M to L) for forms. Skip 0.9.

- **Main risk of doing this:** the library stays incompatible with a standard that is now stable and has official React, Angular, Lit, Flutter and SwiftUI renderers. A consumer who needs it must wait, or use the official renderer without this library's components.
- **Main risk of not doing this:** agents and adopters keep assuming that "A2UI" here means the public format, and find out through a validation error.
- **What would change this:** one named consumer with a 1.0 agent. That moves the work to B or D.

### MCP Apps: a documented recipe first, no new component yet — size S

Write a page showing an app mounting an existing renderer inside the `Tool` part, with this library's theme passed in, and a checklist of what the app must own: second origin, CSP, tool permission checks. Build a frame component (**M**, in `ai`) only if a consumer is not on the AI SDK, or the recipe proves too awkward. Do not build a full host (**L**), which is outside D5.

- **Main risk of doing this:** the library has no answer of its own to a feature that at least one other chat component library includes, and the recipe depends on a renderer this project does not control. The recipe must be run once in a real app before it is published.
- **Main risk of not doing this:** each app invents its own frame. Mistakes there are security mistakes, such as serving an unknown page from the app's own origin.
- **Risk of going straight to the component:** the library takes on security-sensitive code for untrusted pages while the draft is changing the framing rules.

**If a component is chosen anyway**, these limits would keep it inside D5: it receives the page and never fetches it, requires a sandbox address and has no same-origin fallback, refuses any request without a callback, and never calls a tool itself.

## 5. Not verified

- No adapter, recipe or renderer was run. Option B's claim that re-running the reader gives smooth updates is reasoning, not measurement.
- Host support for MCP Apps comes from the official matrix, which the community maintains. No host was tested.
- Which AI SDK versions include `MCPAppRenderer` was not established. This library accepts versions 6 and 7. A search summary called the component experimental in version 7, but the two reference pages read do not say so.
- Package versions are those on each repository's main branch on 2027-01-01, not checked against npm.
- No consumer demand for either feature was found or looked for. That is the input this decision most needs.

## 6. Sources

All read on 2027-01-01. Repository files were read at the head of `main`: A2UI at commit `66bb1084`, MCP Apps at `28501ce9`. The A2UI repository has moved from `google/A2UI` to `a2ui-project/a2ui`.

| Ref | Source                                                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | A2UI version status: <https://a2ui.org/specification/versions.json> (read as `specification/versions.json` in the repository)                                                             |
| A2  | A2UI 1.0 protocol, status "Current", updated 15 December 2026: <https://github.com/a2ui-project/a2ui/blob/main/specification/v1_0/docs/a2ui_protocol.md>, with the JSON schemas beside it |
| A3  | Evolution guide, 0.9 to 1.0: <https://github.com/a2ui-project/a2ui/blob/main/specification/v1_0/docs/evolution_guide.md>                                                                  |
| A4  | A2UI 0.9 protocol: <https://github.com/a2ui-project/a2ui/blob/main/specification/v0_9/docs/a2ui_protocol.md>                                                                              |
| A5  | 1.0 announcement, 11 November 2026: <https://developers.googleblog.com/a2ui-10-build-delightful-fast-reliable-agentic-experiences/>                                                       |
| A6  | 0.9 announcement, 17 April 2026: <https://developers.googleblog.com/a2ui-v0-9-generative-ui/>                                                                                             |
| A7  | Official React renderer: <https://github.com/a2ui-project/a2ui/tree/main/typescript/renderers/react>                                                                                      |
| A8  | A2UI over MCP: <https://github.com/a2ui-project/a2ui/blob/main/specification/v1_0/extensions/mcp/docs/a2ui_extension_specification.md>                                                    |
| M1  | MCP Apps, stable 2026-01-26: <https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx>                                                               |
| M2  | MCP Apps, draft: <https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/draft/apps.mdx>                                                                                |
| M3  | MCP blog, 26 January 2026: <https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/>                                                                                              |
| M4  | Extension support matrix: <https://modelcontextprotocol.io/extensions/client-matrix>                                                                                                      |
| M5  | MCP Apps SDK package file: <https://github.com/modelcontextprotocol/ext-apps/blob/main/package.json>                                                                                      |
| M6  | MCP Apps overview, client support: <https://modelcontextprotocol.io/extensions/apps/overview>                                                                                             |
| R1  | assistant-ui documentation: <https://www.assistant-ui.com/docs/tools/mcp-apps>                                                                                                            |
| R2  | AI SDK reference: <https://ai-sdk.dev/docs/reference/ai-sdk-ui/mcp-app-renderer>                                                                                                          |
