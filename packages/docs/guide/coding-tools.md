---
description: Install the layerscope agent skill, check after each edit, read the JSON report and fix a finding without loosening the allow map.
---

# Coding assistants

layerscope is built to be driven by a script or a coding assistant as well as a person: every command
takes flags only and never prompts, output is stable, and the docs are available as plain text at
[`/llms.txt`](https://layerscope.kitdev.space/llms.txt) and
[`/llms-full.txt`](https://layerscope.kitdev.space/llms-full.txt).

## Install the skill

The npm package ships a skill at `skills/nuxt-layerscope/SKILL.md`. An assistant that reads
[agent skills](https://github.com/vercel-labs/skills) loads it when it needs it. It tells the
assistant when to run layerscope, how to fix a finding, and what needs your yes.

With layerscope installed in the project, install the skill from the package:

```bash
npx skills sync
```

It links the skill of the installed version, so the skill changes when you update layerscope. Run
`npx skills sync` again after a new install of your dependencies.

For a project that runs layerscope with `npx` and does not install it, take the skill from GitHub.
This copy is from the default branch, so it can name things that an older version does not have:

```bash
npx skills add hamedniroomand/nuxt-layerscope
```

For a tool without skills, [copy the block](#add-it-to-your-instructions) into its instructions file.

## Run the check

```bash
npx layerscope check --prepare --format json
```

The report goes to stdout and everything else to stderr, so stdout is always valid JSON. The exit
code says what happened:

| Code | Meaning                                                                 |
| ---- | ----------------------------------------------------------------------- |
| `0`  | No errors. Warnings do not fail.                                        |
| `1`  | At least one `error` finding that is not in the baseline.               |
| `2`  | Config or input problem. Read stderr: it names the file and what to do. |

All commands are listed in the [CLI reference](../reference/cli#exit-codes). Other commands that
help with a finding: `layerscope symbols --search <text>` (what exists), `layerscope why <symbol>`
(every use of a symbol), `layerscope fix --dry-run` (prints the file moves a suggestion needs) and
`layerscope fix --apply` (makes them).

## Read the JSON

The report is versioned (`"version": 1`) and described by a
[JSON Schema](https://layerscope.kitdev.space/schema/report-1.json), shipped in the package as
`nuxt-layerscope/schema/report-1.json`. The fields that matter for a fix are on each entry of
`findings`:

| Field                    | Use it to                                                                    |
| ------------------------ | ---------------------------------------------------------------------------- |
| `rule`, `severity`       | Tell an `error` `layer-boundary` from a warning                              |
| `file`, `line`, `column` | Open the reference                                                           |
| `symbol`, `target`       | Find the symbol and the file it resolves to                                  |
| `fromLayer`, `toLayer`   | See which layer depends on which                                             |
| `allowed`                | See what `fromLayer` may use                                                 |
| `suggestion`             | Get a fix: `action` is `move`, `allow`, `expose` or `leave`, with the impact |

Consumers should ignore fields they do not know: fields may be added without changing `version`.
The full shape is in [Output formats](../reference/output#json).

## Fix a finding

1. **Move the symbol.** When a suggestion says `move`, or the symbol is used by several layers, move
   the file to the layer it names (often `shared`). Auto-imports and components need no other
   change. `layerscope fix --apply` makes the move and updates the relative imports. Use `--dry-run`
   to see the moves and imports first. Update alias imports by hand. Then run `layerscope check --prepare`.
   `check` and `fix` do not check the imports in test files, `nuxt.config.*`, the Nuxt `modules/`
   dir, files outside the layer source dirs, or files that match `ignore`. Update the imports of
   moved files in them by hand.
2. **Ask before changing `allow`.** Adding a layer to `allow` accepts a new dependency between
   layers. A scoped entry (`{ layer: 'web', only: ['useCart'] }`) accepts only the names that it
   lists. Both are design decisions, so make them only when the user has said the dependency is
   intended. Never loosen `allow`, add `globals` or `overrides`, change `rules` or edit the baseline
   just to get a green run.
3. **Expose it** when a suggestion says `expose`: add the entry to `expose` of the layer that owns
   the symbol. Do this only when the symbol is meant to be public.
4. **Leave it** when a suggestion says `leave`: layerscope has no fix. Read the message. For a
   cycle, moving the file is not possible: report it instead. For `root` as a base layer, change
   the code as the message says.
5. Run `layerscope check` again. A fix is done when the finding is gone and no new one appeared.

## Check the config in review

A looser `allow` is the shortest way to a green run. So do not trust the instructions alone:
[`layerscope drift`](../reference/cli#a-looser-config) compares the config with the one on the base
branch, and shows the reviewer what is looser and which errors this hides. Add
`--fail-on-loosening`, or `fail-on-loosening: true` in the
[GitHub Action](../reference/github-action#inputs), to fail the check then.

## MCP server

`layerscope mcp` starts a [Model Context Protocol](https://modelcontextprotocol.io) server over
stdio. An assistant can ask a small question before it writes code ("may layer `admin` use
`useCart`?") and check its own change after, without running the whole check and reading the
report. It analyzes the project once, keeps the result in memory, and reads only the files that
changed on each call, so calls after the first are fast.

Add it to your assistant with one line:

::: code-group

```bash [Claude Code]
claude mcp add layerscope -- npx -y nuxt-layerscope mcp
```

```json [Cursor: .cursor/mcp.json]
{
  "mcpServers": {
    "layerscope": { "command": "npx", "args": ["-y", "nuxt-layerscope", "mcp"] }
  }
}
```

```json [VS Code: .vscode/mcp.json]
{
  "servers": {
    "layerscope": { "type": "stdio", "command": "npx", "args": ["-y", "nuxt-layerscope", "mcp"] }
  }
}
```

:::

Run it from the project root. For another folder, pass it: `layerscope mcp apps/shop`. The server
takes the same `--config`, `--source`, `--baseline` and `--prepare` options as
[`check`](../reference/cli#layerscope-check). Assistants add the server name in front of a tool
name, so `can_use` may show as `layerscope.can_use`.

| Tool       | Use it to                                                                                                                                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `symbols`  | Find a component or composable before you write one, with the `status` that `can_use` gives.                                                                                                                                |
| `check`    | Get the findings, with a suggestion each. Filter by file, layer, rule or severity.                                                                                                                                          |
| `why`      | See every use of a symbol, the layer that owns it, and whether each use is allowed.                                                                                                                                         |
| `layers`   | See the layers in priority order, where each comes from, what it may use (`allow`) and makes public (`expose`), and how many files it overrides.                                                                            |
| `can_use`  | Ask whether a layer or a file may use a layer or a symbol, and why not. The `status` is `same-layer`, `external`, `unrestricted` (no allow list), `allowed`, `partial` (only some symbols), `not-allowed` or `not-exposed`. |
| `suggest`  | Get the suggested fix for the findings in a file, for a move with the imports to update.                                                                                                                                    |
| `graph`    | See which layer depends on which, at layer or file level.                                                                                                                                                                   |
| `affected` | See which layers a change touches, to know what to test and review. Takes `files`, else the changes in the working tree.                                                                                                    |

Every tool only reads. The tools never write a file or edit `allow` or the baseline.

The server checks the generated files each time it runs the analysis. Calls that come less than
300 ms apart share one analysis. After you add or delete a component or an auto-import file, a
tool call can fail with an error that names the file. Run `nuxi prepare` to fix it. Under
`nuxi dev`, the error can show for a short time after you add or delete a component or an
auto-import file. The layerscope module then writes the registry again.

`symbols`, `can_use`, `why` and `graph` do not see a use by URL, such as `useFetch('/api/x')`.
`check` reports one with the [`layer-server-route`](../reference/rules#layer-server-route) and
[`layer-page`](../reference/rules#layer-page) rules.

The server refuses a path outside the project root. There is one exception: `can_use` and
`suggest` also accept the path of a file that belongs to a layer, for example a file in a layer
outside the root or in a `serverDir` outside it. The `files` filter of `check` always refuses a
path outside the root.

The one write is the option `--prepare`, which runs `nuxi prepare` once when the server starts.
That writes the generated files in `.nuxt`. It is off by default. The rules above still hold: an
assistant must not loosen `allow` to get a clean result, and `can_use` says to ask the user.
`check`, `graph` and `symbols` cut a long answer at `limit` (50 by default, 500 at most) and say
so. For an unknown name, `can_use` gives up to 3 names in `similar`, in a second block after the
error message.

## Check after each edit

A hook of your assistant can run `layerscope check <files>` after it edits a file. The assistant
then reads the findings at once. The [skill](#install-the-skill) does not install a hook.

This example is for Claude Code, with layerscope installed in the project. Save the script:

```js [.claude/hooks/layerscope-check.mjs]
// PostToolUse hook: checks the file that the assistant has just written.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const file = JSON.parse(readFileSync(0, 'utf8')).tool_input?.file_path;
if (typeof file === 'string' && /\.(?:vue|[cm]?[jt]sx?)$/.test(file)) {
  const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
  const bin = join(root, 'node_modules/nuxt-layerscope/dist/bin.mjs');
  // The path is one argument and no shell reads it, so a strange file name cannot run a command.
  const check = spawnSync(process.execPath, [bin, 'check', root, file], { encoding: 'utf8' });
  if (check.status !== 0) {
    // Exit 2 of a hook gives stderr to the assistant. `check` exits 1 for findings.
    process.stderr.write(`${check.stdout ?? ''}${check.stderr ?? ''}`);
    process.exitCode = 2;
  }
}
```

And add the hook:

```json [.claude/settings.json]
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          {
            "type": "command",
            "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/layerscope-check.mjs\""
          }
        ]
      }
    ]
  }
}
```

A check of some files reads only those files, and gives no fix suggestions. It does not find a use
in a file that was not edited, so run the full `layerscope check` at the end. After the assistant
adds or deletes a component or an auto-import file, the check can stop because the generated files
are stale. It then says to run `nuxi prepare`. When the Nuxt project is not the folder that the
assistant works in, change `root` in the script.

## Add it to your instructions

For a tool without skills, copy this into `AGENTS.md`, `CLAUDE.md` or the instructions file your
tools read:

```md
## Layer boundaries

This project uses layerscope to keep Nuxt layers apart.

- Run `npx layerscope check --prepare --format json`. Exit `0` is clean, `1` means violations,
  `2` means a config problem (read stderr).
- Fix a `layer-boundary` finding by moving the symbol to a layer both sides may use, as its
  `suggestion` says. `npx layerscope fix --dry-run` lists the moves. `--apply` makes them. It
  refuses to run when a check fails (for example, a git working tree with changes). Do not use
  `--allow-dirty` without asking.
- Before you write a new component or composable, run
  `npx layerscope symbols --search <words> --from <layer or file>`. If one exists, use it. If its
  `status` is `not-allowed` or `not-exposed`, do not write a copy: ask.
- Do not edit `allow`, `rules`, `globals` or the baseline file to silence a finding. Ask
  first: allowing a dependency is a design decision.
- Optional: `npx layerscope mcp` is a read-only MCP server (`symbols`, `can_use`, `check`, `why`,
  `layers`, `suggest`, `graph`, `affected`). Call `symbols` before you write a new component or composable,
  and `can_use` before you use a symbol from another layer.
- Docs for tools: https://layerscope.kitdev.space/llms-full.txt
```
