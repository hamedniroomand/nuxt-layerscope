---
name: nuxt-layerscope
description: Keeps the boundaries between Nuxt layers with layerscope. Use it in a project with Nuxt layers before you use or add code (component, composable, util, server util), after a change, and when the layer check fails.
---

# Nuxt layer boundaries with layerscope

A Nuxt layer may use only what its `allow` list and the `expose` list of the other layer permit.
Auto-imports and components count too, so a use with no `import` line can break a rule.
A call by URL to a server route of another layer is a dependency too. It is not a way around a
boundary.

Run the commands from the Nuxt project root. The CLI is enough. MCP is optional.

## When to use this

- Before you use or add code in a project with Nuxt layers.
- After a change, before you say that the work is done.

## Steps

1. **Look for what exists.** `npx nuxt-layerscope layers` shows the layers and what each one may
   use. Before you write a new component or composable, run
   `npx nuxt-layerscope symbols --search <words> --from <layer>`. Each word must be in the name or
   in the path, so try short words. You can give a file instead of the layer.
2. **Look at `status`.** When `allowed` is true, use the symbol that exists. `not-allowed` and
   `not-exposed` mean that it exists and that this layer may not use it. Do not use it and do not
   write a copy: see "Fix a finding". With MCP, `can_use(from, to)` also says why.
3. **Write** the code.
4. **Check** with `npx nuxt-layerscope check --prepare --format json`.
5. **Fix** each finding, then check again. The work is done when the finding is gone and no new
   one appeared.

`npx nuxt-layerscope check <files>` checks only those files. It is fast, but it gives no
suggestions and does not replace the full check.

## Which command answers which question

| Question                                   | CLI                                            | MCP tool                |
| ------------------------------------------ | ---------------------------------------------- | ----------------------- |
| What is broken?                            | `npx nuxt-layerscope check --format json`      | `check(files)`          |
| What are the layers and what may they use? | `npx nuxt-layerscope layers`                   | `layers()`              |
| Is there already a symbol for this?        | `npx nuxt-layerscope symbols --search <words>` | `symbols(search, from)` |
| May this file use that symbol or layer?    | `npx nuxt-layerscope symbols --from <file>`    | `can_use(from, to)`     |
| Who uses this symbol, and where is it?     | `npx nuxt-layerscope why <symbol>`             | `why(symbol)`           |
| Which layer depends on which?              | `npx nuxt-layerscope graph --format json`      | `graph(level)`          |
| How do I fix the findings of this file?    | `suggestion` in the report of `check`          | `suggest(file)`         |
| Which files would move?                    | `npx nuxt-layerscope fix --dry-run`            | `suggest(file)`         |
| What breaks if files become a layer?       | `npx nuxt-layerscope plan <layer> <files>`     |                         |
| What must I test after a change?           | `npx nuxt-layerscope affected`                 | `affected(files)`       |
| What does nothing use?                     | `npx nuxt-layerscope unused`                   |                         |
| What does my branch add?                   | `npx nuxt-layerscope drift --base origin/main` |                         |

`npx nuxt-layerscope mcp` starts the MCP server. Its tools only read.

## Fix a finding

Read `rule`, `file`, `symbol`, `fromLayer`, `toLayer` and `suggestion` of each finding.

1. **Move the symbol** to a layer that both sides may use, often `shared`. Do this when
   `suggestion` says `move` or several layers use the symbol. `npx nuxt-layerscope fix --dry-run`
   lists the moves. `npx nuxt-layerscope fix --apply` makes them. Update alias imports, and the
   imports in tests and in `nuxt.config`, by hand.
2. **Ask before you change `allow`.** A new entry is a new dependency between two layers. That is a
   design decision.
3. **Expose it** when `suggestion` says `expose`, and only when the symbol is meant to be public.
   Ask first.
4. **Leave it** when `suggestion` says `leave`: layerscope has no fix. Read `message`. Report a
   cycle instead of moving files around it.

A `shadowed-*` finding: rename the file when the override is an accident. When it is intended, ask
the user about `overrides`.

## Ask the user first

Never do one of these only to get a green check. Each one needs a yes from the user:

- A change to `allow`, `expose`, `overrides`, `overridable`, `rules`, `globals` or `ignore`, in the
  config or in `nuxt.config`.
- A change to the baseline file, also with `npx nuxt-layerscope check --update-baseline`.
- `npx nuxt-layerscope fix --apply --allow-dirty`. It skips the git checks that let you undo a move.
- `npx nuxt-layerscope init --force`. It writes a new `allow` list for every layer.

## Exit codes of `check`

| Code | Meaning                                                                 |
| ---- | ----------------------------------------------------------------------- |
| `0`  | No errors. Warnings do not fail.                                        |
| `1`  | At least one `error` finding that is not in the baseline.               |
| `2`  | Config or input problem. Read stderr: it names the file and what to do. |

With exit `2` for a stale or missing registry or types, run `npx nuxi prepare` and check again, or
run `npx nuxt-layerscope check --prepare`, which does both.

## Details

- [Coding assistants](https://layerscope.kitdev.space/guide/coding-tools)
- [CLI reference](https://layerscope.kitdev.space/reference/cli)
- [Config](https://layerscope.kitdev.space/reference/config) and [rules](https://layerscope.kitdev.space/reference/rules)
- [Troubleshooting](https://layerscope.kitdev.space/guide/troubleshooting)
