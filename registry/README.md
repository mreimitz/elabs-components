# Copy-own registry

The blocks in `blocks/` are served in shadcn's registry format at
`https://elabs-ai.com/r`. `shadcn add` copies a block's source into your project,
where you own and edit it.

## Install through the `@brand-ui` namespace

Add the namespace once, in the `components.json` of your project:

```json
{
  "registries": {
    "@brand-ui": "https://elabs-ai.com/r/{name}.json"
  }
}
```

Then install a block by name:

```sh
npx shadcn@latest add @brand-ui/kanban-board-01
```

`{name}` is replaced with the block name. The index of all names is
<https://elabs-ai.com/r/registry.json>. A project without a `components.json`
gets one from `npx shadcn@latest init`.

A block imports the `@elabs-ai/components-*` packages listed in its
`dependencies`; shadcn installs them. The packages need their tokens set up in
your app (see the root README, "Install into your app").

**Known limit:** a block that builds on another block of this registry (it has a
`registryDependencies` list in `registry.json`) does not install with
`shadcn add` yet. The list names the other block without the namespace, so
shadcn looks for it in its own default registry. Copy such a block and the
blocks it lists from `blocks/` by hand.

## Install by URL

The same item without any configuration:

```sh
npx shadcn@latest add https://elabs-ai.com/r/kanban-board-01.json
```

## Maintaining the items

`registry.items.json` is authored; `registry.json` is generated from it
(`pnpm gen`). Rules: `.claude/rules/registry.md` and
`docs/REGISTRY_GUIDELINES.md`.
